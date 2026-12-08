// @ts-check
/**
 * PF8: the harness asks Lean itself what a Lean 4 proof proved. It runs the project's own Lean, through `lake`, on
 * files it writes outside the checkout:
 *
 *   1. `lake build <module> <context...>` so the compiled modules are the source as it is now;
 *   2. a statement module that imports only the contract's `context` modules and declares the contract's statement
 *      (`theorem <namespace>._ath_statement <statement after its name> := sorry`), compiled with `lean -o`;
 *   3. a small Lean program (PIN_PROGRAM), elaborated with only Lean's own library imported, that loads the proof
 *      module, the context modules and the statement module AS DATA (`importModules`: no macro, delaborator,
 *      instance or `initialize` block of the project runs) and prints one line: whether the theorem's type and the
 *      statement's type are the same expression up to binder names and implicit marks (`Expr.eqv`), the theorem's axioms (Lean's `CollectAxioms`), and
 *      whether every constant the theorem rests on outside Lean's own library passes the kernel again
 *      (`Environment.replay`), so a module built with `debug.skipKernelTC` does not count.
 *
 * Why not `#check` with `pp.all` and `#print axioms` in a scratch file that imports the proof module: the proof
 * module's delaborators change what `#check` prints, and its macros can rewrite `#print axioms` itself. Both were
 * shown on real Lean 4.15 (BUILD-LOG, fix round E1).
 */
import { spawnSync } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative, resolve, sep } from "node:path";

/** A Lean name the harness accepts: dotted plain identifiers, no «» escapes. */
export const LEAN_NAME = /^[\p{L}_][\p{L}\p{N}_'!?]*(?:\.[\p{L}_][\p{L}\p{N}_'!?]*)*$/u;

/** The program the harness runs with `lean --run`. Its only imports are Lean's own. */
export const PIN_PROGRAM = String.raw`import Lean
open Lean

/-- Every constant name an expression mentions, projections' structures included. -/
partial def namesOf (e : Expr) : StateM (Std.HashSet Expr × NameSet) Unit := do
  if (← get).1.contains e then return
  modify fun (v, s) => (v.insert e, s)
  match e with
  | .const n _ => modify fun (v, s) => (v, s.insert n)
  | .proj n _ b => do modify (fun (v, s) => (v, s.insert n)); namesOf b
  | .app f a => do namesOf f; namesOf a
  | .lam _ t b _ => do namesOf t; namesOf b
  | .forallE _ t b _ => do namesOf t; namesOf b
  | .letE _ t v b _ => do namesOf t; namesOf v; namesOf b
  | .mdata _ b => namesOf b
  | _ => pure ()

def names (es : List Expr) : NameSet :=
  ((es.forM namesOf).run ({}, {})).2.2

def run (nonce scratch sysLib thmS proofModS ctxS pathsS : String) : IO (List (String × Json)) := do
  let thm := thmS.toName
  let proofMod := proofModS.toName
  let ctx := ((ctxS.splitOn ",").filter (· ≠ "")).map String.toName
  let paths := ((pathsS.splitOn "\n").filter (· ≠ "")).map System.FilePath.mk
  -- Lean's own library first: a project module named Init, Std, Lean or Lake cannot stand in for it
  searchPathRef.set ([System.FilePath.mk sysLib] ++ paths ++ [System.FilePath.mk scratch])
  let imports := (ctx.toArray ++ #[proofMod, ` + "`" + String.raw`AthStatement]).map fun m => ({ module := m } : Import)
  let env ← importModules imports {} 0
  let sysReal := (← IO.FS.realPath sysLib).toString
  let mut tool : Std.HashSet Name := {}
  for m in env.header.moduleNames do
    let p ← findOLean m
    let rp := (← IO.FS.realPath p).toString
    if rp.startsWith sysReal then tool := tool.insert m
    else if [` + "`" + String.raw`Init, ` + "`" + String.raw`Std, ` + "`" + String.raw`Lean, ` + "`" + String.raw`Lake].contains m.getRoot then
      return [("error", s!"module {m} of the project has the name of a module of Lean's own library")]
  let modOf (n : Name) : Name := match env.getModuleIdxFor? n with
    | some i => env.header.moduleNames[i.toNat]!
    | none => .anonymous
  -- the modules the context brings, and whether it brings the proof module
  let idx (m : Name) : Option Nat := (env.getModuleIdx? m).map (·.toNat)
  let mut seen : Std.HashSet Name := {}
  let mut todo := ctx
  while !todo.isEmpty do
    let m := todo.head!
    todo := todo.tail!
    if seen.contains m then continue
    seen := seen.insert m
    if let some i := idx m then
      for imp in env.header.moduleData[i]!.imports do todo := imp.module :: todo
  if seen.contains proofMod then
    return [("error", s!"a context module imports the proof module {proofMod}: the proof module would then define what the statement means")]
  let ctxMods := (seen.toList.filter (fun m => !tool.contains m)).map (fun m => Json.str m.toString)
  let priv := Name.mkNum (` + "`" + String.raw`_private ++ proofMod) 0 ++ thm
  if (env.find? thm).isNone && (env.find? priv).isSome then
    return [("error", s!"{thm} is private in {proofMod}: a private theorem cannot be named from outside its module; make it public")]
  let some ci := env.find? thm | return [("error", s!"the proof module and its imports declare no {thm}")]
  let kind := match ci with
    | .thmInfo _ => "theorem" | .axiomInfo _ => "axiom" | .defnInfo _ => "def" | .opaqueInfo _ => "opaque" | _ => "other"
  let stName := thm.getPrefix ++ ` + "`" + String.raw`_ath_statement
  let some st := env.find? stName | return [("error", "the statement module did not declare the statement")]
  -- alpha-equivalence: the same expression up to binder names and implicit/explicit marks, which do not change the
  -- proposition (an anonymous instance binder's hygienic name holds its module's name)
  let same := ci.type.eqv st.type && ci.levelParams.length == st.levelParams.length &&
    (ci.levelParams.zip st.levelParams).all (fun (a, b) => a == b)
  let (_, ax) := ((CollectAxioms.collect thm).run env).run {}
  -- every constant the theorem rests on outside Lean's own library goes through the kernel again
  let mut news : Std.HashMap Name ConstantInfo := {}
  let mut work : List Name := [thm]
  while !work.isEmpty do
    let c := work.head!
    work := work.tail!
    if news.contains c || tool.contains (modOf c) then continue
    let some k := env.find? c | return [("error", s!"{c} is used but not declared")]
    news := news.insert c k
    let more : List Name := match k with
      | .inductInfo v => v.all ++ v.ctors
      | .ctorInfo v => [v.induct]
      | .recInfo v => v.all
      | _ => []
    let vals : List Expr := match k with
      | .defnInfo v => [v.value] | .thmInfo v => [v.value] | .opaqueInfo v => [v.value] | _ => []
    work := more ++ (names (k.type :: vals)).toList ++ work
  let replay ← try
      let env0 ← importModules (tool.toArray.map fun m => ({ module := m } : Import)) {} 0
      discard <| env0.replay news
      pure "ok"
    catch e => pure s!"{e}"
  return [("kind", kind), ("module", modOf thm |>.toString), ("same", same),
    ("theorem_type", toString ci.type), ("statement_type", toString st.type),
    ("axioms", Json.arr (ax.axioms.map (fun a => Json.str a.toString))),
    ("context_modules", Json.arr ctxMods.toArray), ("replayed", news.size), ("replay", replay)]

def main (args : List String) : IO UInt32 := do
  let [nonce, scratch, sysLib, thmS, proofModS, ctxS, pathsS] := args | IO.eprintln "usage"; return 2
  let fields ← try run nonce scratch sysLib thmS proofModS ctxS pathsS catch e => pure [("error", Json.str s!"{e}")]
  IO.println s!"ATH-{nonce} {(Json.mkObj fields).compress}"
  return 0
`;

/**
 * The statement module: the context modules, then the contract's statement under a name of the harness, in the
 * theorem's namespace (so a name resolves as it does inside that namespace), proved by `sorry` (only its type is used).
 * @param {string} statement the contract's statement, `theorem <name> <binders> : <type>`
 * @param {string} theorem the full name of the theorem
 * @param {string[]} context
 * @returns {{ text: string } | { error: string }}
 */
export function statementModule(statement, theorem, context) {
  const m = /^\s*(?:theorem|lemma)\s+([^\s(:{[⦃]+(?:\{[^}\s]*\})?)([\s\S]*)$/u.exec(statement.normalize("NFC"));
  if (!m) return { error: "the statement must begin with theorem <name>" };
  const [given, univ] = m[1].includes(".{") ? [m[1].slice(0, m[1].indexOf(".{")), m[1].slice(m[1].indexOf(".{"))] : [m[1], ""];
  if (!(theorem === given || theorem.endsWith(`.${given}`))) return { error: `the statement names ${given}, and the contract's theorem is ${theorem}` };
  const ns = theorem.includes(".") ? theorem.slice(0, theorem.lastIndexOf(".") + 1) : "";
  return { text: `${context.map((c) => `import ${c}\n`).join("")}theorem ${ns}_ath_statement${univ}${m[2]} := sorry\n` };
}

/**
 * Read the program's one line. Exactly one line may carry this run's nonce; anything else (none, two) is refused.
 * @param {string} out
 * @param {string} nonce
 * @returns {Record<string, any>}
 */
export function readPin(out, nonce) {
  const lines = out.split(/\r?\n/).filter((l) => l.startsWith(`ATH-${nonce} `));
  if (lines.length !== 1) return { error: `the check printed its result line ${lines.length} times, not once` };
  try {
    const v = JSON.parse(lines[0].slice(`ATH-${nonce} `.length));
    return v !== null && typeof v === "object" && !Array.isArray(v) ? v : { error: "the result line is not an object" };
  } catch { return { error: "the result line is not JSON" }; }
}

/** @param {string} p */
function real(p) { try { return realpathSync(p); } catch { return resolve(p); } }

/**
 * @typedef {{ ok: boolean, why: string, theorem: string, module: string, context: string[], axioms: string[], replayed: number, context_files: Array<{ path: string, sha256: string }>, statement_type?: string, theorem_type?: string }} Pin
 */

/**
 * PF8: run the check. Returns `{ error }` when Lean could not be asked at all (no lake, no lean, the program did not
 * answer): nothing should be recorded then. Returns a Pin otherwise; `ok` false says why the proof does not count.
 * @param {{ root: string, files: Array<{ path: string }>, theorem: string, module: string, context: string[], statement: string, timeoutMs: number, env?: NodeJS.ProcessEnv }} o
 *   files: the proof files, relative to root; the module's source must be one of them
 * @returns {Pin | { error: string }}
 */
export function pinLean(o) {
  const env = o.env ?? process.env;
  const modPath = `${o.module.split(".").join("/")}.lean`;
  const sources = o.files.map((f) => real(resolve(o.root, f.path)));
  const src = sources.find((f) => f.split(sep).join("/").endsWith(`/${modPath}`));
  /** @param {string} why @returns {Pin} */
  const no = (why) => ({ ok: false, why, theorem: o.theorem, module: o.module, context: o.context, axioms: [], replayed: 0, context_files: [] });
  if (!src) return { error: `no --proof-file is ${modPath}, the source of module ${o.module}: pass it` };
  let pkg = dirname(src);
  while (!existsSync(join(pkg, "lakefile.lean")) && !existsSync(join(pkg, "lakefile.toml"))) {
    if (dirname(pkg) === pkg) return { error: `${relative(o.root, src)} is not inside a Lake package (no lakefile.lean or lakefile.toml above it)` };
    pkg = dirname(pkg);
  }
  const sh = (/** @type {string} */ file, /** @type {string[]} */ args, /** @type {NodeJS.ProcessEnv} */ e = env) => spawnSync(file, args, { cwd: pkg, encoding: "utf8", env: e, timeout: o.timeoutMs, maxBuffer: 256 * 1024 * 1024 });
  // the toolchain and the search path the project's Lake gives
  const probe = sh("lake", ["env", process.execPath, "-e", "process.stdout.write(JSON.stringify({s:process.env.LEAN_SYSROOT,p:process.env.LEAN_PATH,q:process.env.LEAN_SRC_PATH}))"]);
  if (probe.error || probe.status !== 0) return { error: `could not run lake in ${pkg}: ${probe.error ? probe.error.message : (probe.stderr || probe.stdout).trim().split("\n").slice(-3).join(" ")}` };
  /** @type {{ s?: string, p?: string, q?: string }} */
  let lk;
  try { lk = JSON.parse(probe.stdout.trim().split("\n").pop() ?? ""); } catch { return { error: "lake env did not say where Lean is" }; }
  if (!lk.s || !lk.p) return { error: "lake env did not say where Lean is" };
  const sysroot = lk.s;
  const lean = join(sysroot, "bin", process.platform === "win32" ? "lean.exe" : "lean");
  const sysLib = join(sysroot, "lib", "lean");
  const sysReal = real(sysLib);
  const leanPath = lk.p.split(delimiter).filter((x) => x !== "").map((x) => resolve(pkg, x));
  const projectPaths = leanPath.filter((x) => real(x) !== sysReal);
  // the module's source is the file Lake builds it from
  const srcRoots = (lk.q ?? "").split(delimiter).filter((x) => x !== "").map((x) => resolve(pkg, x)).filter((x) => !real(x).startsWith(real(sysroot)));
  if (!srcRoots.some((r) => real(join(r, modPath)) === src)) return { error: `Lake does not build module ${o.module} from ${relative(o.root, src)} (its source folders: ${srcRoots.map((r) => relative(o.root, r) || ".").join(", ")})` };
  // 1. build what is checked, so the compiled modules are the source as it is now
  const built = sh("lake", ["build", o.module, ...o.context]);
  if (built.error) return { error: `lake build did not run: ${built.error.message}` };
  if (built.status !== 0) return no(`the proof module or a context module does not build: ${(built.stdout + built.stderr).trim().split("\n").filter((l) => /error/i.test(l)).slice(0, 4).join(" | ") || "lake build failed"}`);
  const stm = statementModule(o.statement, o.theorem, o.context);
  if ("error" in stm) return no(stm.error);
  const dir = mkdtempSync(join(tmpdir(), "ath-lean-"));
  try {
    writeFileSync(join(dir, "AthStatement.lean"), stm.text);
    const withPath = { ...env, LEAN_PATH: leanPath.join(delimiter) };
    // 2. the statement, elaborated with the context modules only
    const b = sh(lean, [`--root=${dir}`, "-o", join(dir, "AthStatement.olean"), join(dir, "AthStatement.lean")], withPath);
    if (b.error) return { error: `could not run ${lean}: ${b.error.message}` };
    if (b.status !== 0) return no(`the contract's statement does not elaborate with only the context modules imported (${o.context.join(", ") || "none"}): ${(b.stdout + b.stderr).split("\n").filter((l) => /error/.test(l)).slice(0, 3).map((l) => l.replace(dir, "")).join(" | ")}`);
    // 3. the program, elaborated with Lean's own library only
    writeFileSync(join(dir, "Check.lean"), PIN_PROGRAM);
    const nonce = randomBytes(12).toString("hex");
    const r = sh(lean, ["--run", join(dir, "Check.lean"), nonce, dir, sysLib, o.theorem, o.module, o.context.join(","), projectPaths.join("\n")], { ...env, LEAN_PATH: sysLib });
    if (r.error) return { error: `could not run ${lean} --run: ${r.error.message}` };
    const v = readPin(r.stdout ?? "", nonce);
    if (typeof v.error === "string" && !("kind" in v)) return v.error.startsWith("the check printed") ? { error: `${v.error}; ${(r.stderr || "").trim().split("\n").slice(-3).join(" ")}` } : no(v.error);
    const axioms = Array.isArray(v.axioms) ? v.axioms.map(String) : [];
    const files = (Array.isArray(v.context_modules) ? v.context_modules.map(String) : []).map((m) => srcRoots.map((r) => join(r, `${m.split(".").join("/")}.lean`)).find((f) => existsSync(f))).filter((f) => f !== undefined);
    const context_files = /** @type {string[]} */ (files).map((f) => ({ path: relative(real(o.root), real(f)).split(sep).join("/"), sha256: createHash("sha256").update(readFileSync(f)).digest("hex") })).sort((a, b) => (a.path < b.path ? -1 : 1));
    const base = { theorem: o.theorem, module: o.module, context: o.context, axioms, replayed: Number(v.replayed ?? 0), context_files };
    const cut = (/** @type {unknown} */ t) => String(t ?? "").slice(0, 600);
    if (v.kind !== "theorem") return { ...base, ok: false, why: `${o.theorem} is ${v.kind === "axiom" ? "an axiom" : `a ${v.kind}`}, not a theorem` };
    if (v.module !== o.module) return { ...base, ok: false, why: `${o.theorem} is declared in module ${v.module}, not in ${o.module}` };
    if (v.same !== true) return { ...base, ok: false, why: "the theorem Lean checked does not have the type of the contract's statement elaborated with the context modules only: the proof module changes what the text means, or proves something else", statement_type: cut(v.statement_type), theorem_type: cut(v.theorem_type) };
    if (v.replay !== "ok") return { ...base, ok: false, why: `the kernel rejects what the theorem rests on when it checks it again: ${cut(v.replay)}` };
    return { ...base, ok: true, why: "" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
