// @ts-check
/**
 * PF8, PF13, PF14: the harness asks Lean itself what a Lean 4 proof proved. It runs the project's own Lean, through
 * `lake`, on a private copy of the project:
 *
 *   1. PF13: a copy of the files of the revision (tracked, or untracked and not ignored), with no compiled file at all
 *      (no `.lake`, no `.olean`), so every module of the project is built from its source as it is now; a stale
 *      compiled file of the working copy cannot be read (V2P-4). Lake's dependency folder (`.lake/packages`) is
 *      linked: dependencies are what the lakefile and lake-manifest.json pin.
 *   2. `lake build <module> <context...>` in that copy. Afterwards, on Linux, any process the build left running in
 *      the copy is killed and the proof does not count (build-time code ran and did not stop).
 *   3. A small Lean program (PIN_PROGRAM), elaborated with only Lean's own library, written to a new folder after the
 *      build. It reads its input on standard input, elaborates the contract's statement from its text with only the
 *      context modules imported (inside the program: no file of the harness can be swapped, and no module of the
 *      harness exists that a project could shadow; V2P-1, V2P-2), loads the proof module and the context modules AS
 *      DATA (`importModules`: no macro, delaborator, instance or `initialize` block of the project runs), and prints
 *      one line: whether the theorem's type and the statement's type are the same expression up to binder names and
 *      implicit marks (`Expr.eqv`), the theorem's axioms (Lean's `CollectAxioms`), every module it loaded, and whether
 *      every constant the theorem rests on outside Lean's own library passes the kernel again (`Environment.replay`).
 *      A module counts as Lean's own only when its name has a root of Lean's library AND its compiled file is exactly
 *      where the toolchain keeps it; any other compiled file inside the toolchain is refused (V2P-3).
 *   4. PF14: the lakefile and every module of the project Lean loaded are scanned for code that runs at build time
 *      (leantrip.mjs). Every one of those files is recorded with its hash; the gate fails the proof when one changes.
 *
 * Why not `#check` with `pp.all` and `#print axioms` in a scratch file that imports the proof module: the proof
 * module's delaborators change what `#check` prints, and its macros can rewrite `#print axioms` itself. Both were
 * shown on real Lean 4.15 (BUILD-LOG, fix round E1).
 *
 * What this does not do (PF15, references/10-limits.md "About proofs"): building runs the project's code with the
 * rights of the person who builds. Code that attacks the check while it is built can still win; the tripwire (step 4)
 * is how the harness notices, a person reading the files the report lists is the defence, and an isolating judge
 * (Lean FRO's Comparator) is the tool built for that case.
 */
import { spawnSync } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative, resolve, sep } from "node:path";
import { scanBuildTime } from "./leantrip.mjs";

/** A Lean name the harness accepts: dotted plain identifiers, no «» escapes. */
export const LEAN_NAME = /^[\p{L}_][\p{L}\p{N}_'!?]*(?:\.[\p{L}_][\p{L}\p{N}_'!?]*)*$/u;

/** PF13: the version of the pin a record carries; a record with another (or none) was made by an older harness. */
export const PIN_VERSION = 2;

/** The program the harness runs with `lean --run`. Its only imports are Lean's own. */
export const PIN_PROGRAM = String.raw`import Lean
open Lean Elab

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

/-- The roots of the modules Lean ships. A module counts as Lean's own only with one of these roots AND its compiled
file exactly where the toolchain keeps it. -/
def toolRoots : List Name := [${"`"}Init, ${"`"}Std, ${"`"}Lean, ${"`"}Lake, ${"`"}LakeMain]

def imp (ms : Array Name) : Array Import := ms.map fun m => ({ module := m } : Import)

/-- The statement, elaborated from its text in an environment of the context modules only. -/
def elabStatement (ctx : List Name) (text : String) (stName : Name) : IO (Except String (Expr × List Name × String)) := do
  let env ← importModules (imp (ctx.toArray.push ${"`"}Init)) {} 0
  if (env.find? stName).isSome then return .error s!"a module of the project declares {stName}, a name the harness uses"
  let s ← IO.processCommands (Parser.mkInputContext text "<statement>") {} (Command.mkState env {} {})
  let mut errs : Array String := #[]
  for m in s.commandState.messages.toList do
    if m.severity == .error then errs := errs.push (← m.toString).trim
  if !errs.isEmpty then return .error (" | ".intercalate errs.toList)
  let kinds := s.commands.map (·.getKind)
  let allowed := [${"`"}${"`"}Parser.Command.namespace, ${"`"}${"`"}Parser.Command.declaration, ${"`"}${"`"}Parser.Command.end, ${"`"}${"`"}Parser.Command.eoi]
  if kinds.any (fun k => !allowed.contains k) || (kinds.filter (· == ${"`"}${"`"}Parser.Command.declaration)).size != 1 then
    return .error "the statement must be one theorem header and nothing else"
  let some st := s.commandState.env.find? stName | return .error "the statement did not declare a theorem"
  let shown ← try
      let opts : Options := ({} : Options).setBool ${"`"}pp.fullNames true
      let (fmt, _) ← ((PrettyPrinter.ppExpr st.type).run' {} {}).toIO { fileName := "<statement>", fileMap := default, options := opts } { env := s.commandState.env }
      pure (toString fmt)
    catch _ => pure (toString st.type)
  return .ok (st.type, st.levelParams, shown)

def run (sysLib thmS proofModS : String) (ctx : List Name) (paths : List System.FilePath) (stText stNameS : String) : IO (List (String × Json)) := do
  let thm := thmS.toName
  let proofMod := proofModS.toName
  -- Lean's own library first, then the project's build: nothing of the harness is a module the project can shadow
  searchPathRef.set ([System.FilePath.mk sysLib] ++ paths)
  -- 1. the statement, read with the context modules only (no file of the harness is involved)
  let (stType, stLevels, shown) ← match ← elabStatement ctx stText stNameS.toName with
    | .ok v => pure v
    | .error e => return [("statement_error", Json.str e)]
  -- 2. the proof module and the context, as data
  let env ← importModules (imp (ctx.toArray.push proofMod)) {} 0
  let sysReal := (← IO.FS.realPath sysLib).toString
  let sep := System.FilePath.pathSeparator.toString
  let mut tool : Std.HashSet Name := {}
  let mut project : Array Json := #[]
  for m in env.header.moduleNames do
    let p ← findOLean m
    let rp := (← IO.FS.realPath p).toString
    let own := (modToFilePath sysReal m "olean").toString
    if toolRoots.contains m.getRoot && rp == own then tool := tool.insert m
    else if toolRoots.contains m.getRoot then
      return [("error", s!"module {m} of the project has the name of a module of Lean's own library")]
    else if rp.startsWith (sysReal ++ sep) then
      return [("error", s!"module {m} is compiled inside the Lean toolchain ({rp}): only Lean's own modules may be there")]
    else project := project.push (Json.arr #[Json.str m.toString, Json.str rp])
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
      for im in env.header.moduleData[i]!.imports do todo := im.module :: todo
  if seen.contains proofMod then
    return [("error", s!"a context module imports the proof module {proofMod}: the proof module would then define what the statement means")]
  let ctxMods := (seen.toList.filter (fun m => !tool.contains m)).map (fun m => Json.str m.toString)
  let priv := Name.mkNum (${"`"}_private ++ proofMod) 0 ++ thm
  if (env.find? thm).isNone && (env.find? priv).isSome then
    return [("error", s!"{thm} is private in {proofMod}: a private theorem cannot be named from outside its module; make it public")]
  let some ci := env.find? thm | return [("error", s!"the proof module and its imports declare no {thm}")]
  let kind := match ci with
    | .thmInfo _ => "theorem" | .axiomInfo _ => "axiom" | .defnInfo _ => "def" | .opaqueInfo _ => "opaque" | _ => "other"
  -- alpha-equivalence: the same expression up to binder names and implicit/explicit marks, which do not change the
  -- proposition (an anonymous instance binder's hygienic name holds its module's name)
  let same := ci.type.eqv stType && ci.levelParams.length == stLevels.length &&
    (ci.levelParams.zip stLevels).all (fun (a, b) => a == b)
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
      let env0 ← importModules (imp tool.toArray) {} 0
      discard <| env0.replay news
      pure "ok"
    catch e => pure s!"{e}"
  return [("kind", kind), ("module", modOf thm |>.toString), ("same", same),
    ("theorem_type", toString ci.type), ("statement_type", toString stType), ("statement_shown", shown),
    ("axioms", Json.arr (ax.axioms.map (fun a => Json.str a.toString))),
    ("context_modules", Json.arr ctxMods.toArray), ("modules", Json.arr project),
    ("replayed", news.size), ("replay", replay)]

/-- Input on standard input (not on the command line, which other processes can read): the nonce on the first line,
then one JSON object. -/
def main : IO UInt32 := do
  let stdin ← IO.getStdin
  let nonce := (← stdin.getLine).trim
  let line ← stdin.getLine
  let fields ← try
      let j ← IO.ofExcept (Json.parse line)
      let str (k : String) : IO String := IO.ofExcept (j.getObjValAs? String k)
      let arr (k : String) : IO (List String) := do pure (← IO.ofExcept (j.getObjValAs? (Array String) k)).toList
      run (← str "sysLib") (← str "theorem") (← str "module") ((← arr "context").map String.toName)
        ((← arr "paths").map System.FilePath.mk) (← str "statement") (← str "statement_name")
    catch e => pure [("error", Json.str s!"{e}")]
  IO.println s!"ATH-{nonce} {(Json.mkObj fields).compress}"
  return 0
`;

/**
 * PF8, V2P-7: the statement as the program elaborates it: the contract's statement under a name of the harness that
 * holds this run's nonce (no project can declare it in advance), inside the theorem's namespace opened with
 * `namespace ... end` (so names resolve, and scoped notation is active, as inside that namespace), proved by `sorry`
 * (only its type is used).
 * @param {string} statement the contract's statement, `theorem <name> <binders> : <type>`
 * @param {string} theorem the full name of the theorem
 * @param {string} nonce
 * @returns {{ text: string, name: string } | { error: string }}
 */
export function statementText(statement, theorem, nonce) {
  const m = /^\s*(?:theorem|lemma)\s+([^\s(:{[⦃]+(?:\{[^}\s]*\})?)([\s\S]*)$/u.exec(statement.normalize("NFC"));
  if (!m) return { error: "the statement must begin with theorem <name>" };
  const [given, univ] = m[1].includes(".{") ? [m[1].slice(0, m[1].indexOf(".{")), m[1].slice(m[1].indexOf(".{"))] : [m[1], ""];
  if (!(theorem === given || theorem.endsWith(`.${given}`))) return { error: `the statement names ${given}, and the contract's theorem is ${theorem}` };
  if (!/^[0-9a-f]+$/.test(nonce)) return { error: "internal: the nonce must be hexadecimal" };
  const ns = theorem.includes(".") ? theorem.slice(0, theorem.lastIndexOf(".")) : "";
  const local = `_ath_statement_${nonce}`;
  const decl = `theorem ${local}${univ}${m[2]} := sorry\n`;
  return { text: ns ? `namespace ${ns}\n${decl}end ${ns}\n` : decl, name: ns ? `${ns}.${local}` : local };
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

/**
 * PF8, V2P-12: the decision made from the program's answer, without Lean, so CI without Lean still guards it.
 * In order: the program's own refusal, the statement, the kind, the module, the type, the replay (at least the
 * theorem itself must be checked again: a theorem resting on nothing of the project would mean its module was taken
 * for Lean's own), then Lean.ofReduceBool named when the replay or the axioms show `native_decide`.
 * @param {Record<string, any>} v what the program printed (readPin)
 * @param {{ theorem: string, module: string }} o
 * @returns {{ ok: boolean, why: string, statement_type?: string, theorem_type?: string }}
 */
export function judgePin(v, o) {
  const cut = (/** @type {unknown} */ t) => String(t ?? "").slice(0, 600);
  if (typeof v.error === "string") return { ok: false, why: v.error };
  if (typeof v.statement_error === "string") return { ok: false, why: `the contract's statement does not elaborate with only the context modules imported: ${cut(v.statement_error)}` };
  if (v.kind !== "theorem") return { ok: false, why: `${o.theorem} is ${v.kind === "axiom" ? "an axiom" : `a ${String(v.kind)}`}, not a theorem` };
  if (v.module !== o.module) return { ok: false, why: `${o.theorem} is declared in module ${String(v.module)}, not in ${o.module}` };
  if (v.same !== true) return { ok: false, why: "the theorem Lean checked does not have the type of the contract's statement elaborated with the context modules only: the proof module changes what the text means, or proves something else (binders of a `variable` block must be written in the contract's statement)", statement_type: cut(v.statement_type), theorem_type: cut(v.theorem_type) };
  const native = (Array.isArray(v.axioms) && v.axioms.includes("Lean.ofReduceBool")) || /_nativeDecide|ofReduceBool/.test(String(v.replay ?? ""));
  if (v.replay !== "ok") return { ok: false, why: native ? `it rests on Lean.ofReduceBool (native_decide or decide +native, here or in a module it imports): the compiler, not the kernel, decided it. Prove it with decide or another tactic` : `the kernel rejects what the theorem rests on when it checks it again: ${cut(v.replay)}` };
  if (!Number.isInteger(v.replayed) || v.replayed < 1) return { ok: false, why: "the kernel checked nothing of the project again (0 constants): the theorem's module was taken for Lean's own library" };
  if (!Array.isArray(v.modules) || !v.modules.every((/** @type {unknown} */ x) => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === "string"))) return { ok: false, why: "the check did not list the modules it loaded" };
  return { ok: true, why: "" };
}

/** @param {string} p */
function real(p) { try { return realpathSync(p); } catch { return resolve(p); } }
/** @param {string} p @param {string} dir */
const within = (p, dir) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);
/** @param {Buffer | string} b */
const hashOf = (b) => createHash("sha256").update(b).digest("hex");

/** PF13: files a copy never takes: compiled Lean, Lake's own folders. A committed `.olean` is not source. */
const BUILD_OUTPUT = /(^|\/)(?:\.lake|lake-packages|\.git)(\/|$)|\.(?:olean|ilean|olean\.(?:private|server)|trace|hash)$/;

/**
 * PF13: copy the files of the revision (tracked, or untracked and not ignored: what `git ls-files -co
 * --exclude-standard` lists) under `top` into `dest`, without compiled files. A source or lakefile that is a symbolic
 * link out of the repository, or a link to a folder inside the package, is refused: a reviewer of the commit cannot
 * read what it points to.
 * @param {string} top the repository's top folder (real path)
 * @param {string} pkg the Lake package (real path), inside top
 * @param {string} dest
 * @returns {{ ok: true, listed: Set<string>, tracked: Set<string> } | { error: string }}
 */
export function copyRevision(top, pkg, dest) {
  const git = (/** @type {string[]} */ a) => spawnSync("git", a, { cwd: top, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const all = git(["ls-files", "-co", "--exclude-standard", "-z"]);
  if (all.status !== 0) return { error: `git ls-files failed in ${top}: ${(all.stderr || "").trim()}` };
  const trk = git(["ls-files", "-z"]);
  const listed = new Set(all.stdout.split("\0").filter((f) => f !== ""));
  const tracked = new Set(trk.stdout.split("\0").filter((f) => f !== ""));
  for (const f of listed) {
    if (BUILD_OUTPUT.test(f)) continue;
    const from = join(top, f);
    let st;
    try { st = lstatSync(from); } catch { continue; } // deleted in the working copy
    const inPkg = within(from, pkg);
    const leanish = /\.lean$|(^|\/)lakefile\.(?:toml|lean)$|(^|\/)lake-manifest\.json$|(^|\/)lean-toolchain$/.test(f);
    if (st.isSymbolicLink()) {
      const target = real(from);
      if (inPkg && leanish && !within(target, top)) return { error: `${f} is a symbolic link to ${target}, outside the repository: a reviewer of the commit cannot read it` };
      let tst;
      try { tst = statSync(from); } catch { continue; }
      if (tst.isDirectory()) { if (inPkg) return { error: `${f} is a symbolic link to a folder inside the Lake package: name the files themselves` }; continue; }
    } else if (!st.isFile()) continue;
    mkdirSync(dirname(join(dest, f)), { recursive: true });
    copyFileSync(from, join(dest, f));
  }
  return { ok: true, listed, tracked };
}

/**
 * PF14: the Lean sources and lakefiles under `dir` (any depth, outside hidden folders such as `.lake` and `.git`,
 * `lake-packages` and `node_modules`), each with its hash. Taken
 * before and after a build: a difference means code that ran while building rewrote or added what Lean checks.
 * @param {string} dir
 * @returns {Map<string, string>}
 */
export function leanSources(dir) {
  /** @type {Map<string, string>} */
  const out = new Map();
  const walk = (/** @type {string} */ d) => {
    let es;
    try { es = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (!e.name.startsWith(".") && e.name !== "lake-packages" && e.name !== "node_modules") walk(p); }
      else if (/\.lean$|^lakefile\.toml$/.test(e.name)) { try { out.set(relative(dir, p).split(sep).join("/"), hashOf(readFileSync(p))); } catch { /* unreadable: left out */ } }
    }
  };
  walk(dir);
  return out;
}

/**
 * PF14: what differs between two leanSources snapshots: files changed, added or removed.
 * @param {Map<string, string>} before @param {Map<string, string>} after
 * @returns {string[]}
 */
export function changedSources(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].filter((f) => before.get(f) !== after.get(f)).sort();
}

/**
 * PF13: on Linux, the processes whose working folder or environment names `dir`: started by the build and still
 * running. They are killed. Elsewhere: none can be found (said in references/10-limits.md).
 * @param {string} dir
 * @returns {number}
 */
export function killLeftovers(dir) {
  if (process.platform !== "linux" || !existsSync("/proc")) return 0;
  let n = 0;
  for (const e of readdirSync("/proc")) {
    if (!/^\d+$/.test(e) || Number(e) === process.pid) continue;
    let hit = false;
    try { hit = within(readlinkSync(`/proc/${e}/cwd`), dir); } catch { /* gone or not ours */ }
    if (!hit) try { hit = readFileSync(`/proc/${e}/environ`, "latin1").includes(dir) || readFileSync(`/proc/${e}/cmdline`, "latin1").includes(dir); } catch { /* gone or not ours */ }
    if (hit) { try { process.kill(Number(e), "SIGKILL"); n++; } catch { /* already gone */ } }
  }
  return n;
}

/**
 * PF13 (V2P-3): the project's part of the search path Lake gives. Lean's own library is left out (the program puts it
 * first itself); any other folder inside the toolchain is refused: a buildDir there would make the project's modules
 * look like Lean's own.
 * @param {string[]} leanPath absolute folders, in Lake's order
 * @param {string} sysroot the toolchain's folder
 * @returns {{ project: string[] } | { error: string }}
 */
export function searchPath(leanPath, sysroot) {
  const sysReal = real(join(sysroot, "lib", "lean"));
  const rootTc = real(sysroot);
  const inTc = leanPath.filter((x) => real(x) !== sysReal && within(real(x), rootTc));
  if (inTc.length) return { error: `a folder of the project's search path is inside the Lean toolchain (${inTc.map(real).join(", ")}): a buildDir there would make project modules look like Lean's own` };
  return { project: leanPath.filter((x) => real(x) !== sysReal) };
}

/**
 * PF13 (V2P-8): why the context does not count, or "": every context file must be tracked by Git (a reviewer of the
 * commit reads it), and no context module may come from a dependency package (outside the revision).
 * @param {Array<{ path: string, inRepo: string }>} files the context files: as reported, and relative to the repository's top
 * @param {Set<string>} tracked what `git ls-files` lists
 * @param {string[]} ctxMods the modules the context brings
 * @param {string[]} packages the modules read from dependency packages
 * @returns {string}
 */
export function contextRefusal(files, tracked, ctxMods, packages) {
  const untracked = files.filter((f) => !tracked.has(f.inRepo));
  if (untracked.length) return `the context file(s) ${untracked.map((f) => f.path).join(", ")} are not tracked by Git: a reviewer of the commit cannot read what the statement means. Add them to Git`;
  const fromPkg = ctxMods.filter((m) => packages.includes(m));
  if (fromPkg.length) return `a context module comes from a dependency package (${fromPkg.join(", ")}), outside the revision: the words of the statement must be defined in the repository`;
  return "";
}

/**
 * @typedef {{ path: string, sha256: string }} FileHash
 * @typedef {{ path: string, sha256: string, marker: string, line: number }} TripHit
 * @typedef {{ v: number, ok: boolean, why: string, theorem: string, module: string, context: string[], axioms: string[], replayed: number, context_files: FileHash[], build_files: FileHash[], packages: string[], tripwire: TripHit[], statement_shown?: string, statement_type?: string, theorem_type?: string }} Pin
 */

/**
 * PF8, PF13, PF14: run the check. Returns `{ error }` when Lean could not be asked at all (no lake, no lean, the
 * program did not answer): nothing should be recorded then. Returns a Pin otherwise; `ok` false says why the proof
 * does not count; `tripwire` lists build-time code found (the gate then treats the proof as not pinned).
 * @param {{ root: string, files: Array<{ path: string }>, theorem: string, module: string, context: string[], statement: string, timeoutMs: number, env?: NodeJS.ProcessEnv }} o
 *   files: the proof files, relative to root; the module's source must be one of them
 * @returns {Pin | { error: string }}
 */
export function pinLean(o) {
  const env = o.env ?? process.env;
  const modPath = `${o.module.split(".").join("/")}.lean`;
  const sources = o.files.map((f) => real(resolve(o.root, f.path)));
  const src = sources.find((f) => f.split(sep).join("/").endsWith(`/${modPath}`));
  /** @param {string} why @param {Partial<Pin>} [more] @returns {Pin} */
  const no = (why, more = {}) => ({ v: PIN_VERSION, ok: false, why, theorem: o.theorem, module: o.module, context: o.context, axioms: [], replayed: 0, context_files: [], build_files: [], packages: [], tripwire: [], ...more });
  if (!src) return { error: `no --proof-file is ${modPath}, the source of module ${o.module}: pass it` };
  let pkg = dirname(src);
  while (!existsSync(join(pkg, "lakefile.lean")) && !existsSync(join(pkg, "lakefile.toml"))) {
    if (dirname(pkg) === pkg) return { error: `${relative(o.root, src)} is not inside a Lake package (no lakefile.lean or lakefile.toml above it)` };
    pkg = dirname(pkg);
  }
  const topR = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: pkg, encoding: "utf8" });
  if (topR.status !== 0) return { error: `${relative(o.root, pkg) || "."} is not in a Git repository: Lean's own check builds a copy of the files of the revision` };
  const top = real(topR.stdout.trim());
  const rootReal = real(o.root);
  const work = mkdtempSync(join(tmpdir(), "ath-lean-"));
  const prog = { dir: "" };
  try {
    // 1. a copy of the revision, with nothing compiled in it
    const copyTop = join(work, "src");
    const copied = copyRevision(top, pkg, copyTop);
    if ("error" in copied) return no(copied.error);
    const pkgRel = relative(top, pkg);
    const pkgC = join(copyTop, pkgRel);
    if (!existsSync(join(pkgC, "lakefile.lean")) && !existsSync(join(pkgC, "lakefile.toml"))) return no(`the lakefile of ${pkgRel || "."} is not a file of the revision (ignored by Git?)`);
    const deps = join(pkg, ".lake", "packages");
    if (existsSync(deps)) { mkdirSync(join(pkgC, ".lake"), { recursive: true }); symlinkSync(deps, join(pkgC, ".lake", "packages"), "dir"); }
    const sh = (/** @type {string} */ file, /** @type {string[]} */ args, /** @type {NodeJS.ProcessEnv} */ e = env, /** @type {string} */ input = "") => spawnSync(file, args, { cwd: pkgC, encoding: "utf8", env: e, timeout: o.timeoutMs, maxBuffer: 256 * 1024 * 1024, input });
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
    const rootTc = real(sysroot);
    const leanPath = lk.p.split(delimiter).filter((x) => x !== "").map((x) => resolve(pkgC, x));
    const sp = searchPath(leanPath, sysroot);
    if ("error" in sp) return no(sp.error);
    const projectPaths = sp.project;
    const srcRoots = (lk.q ?? "").split(delimiter).filter((x) => x !== "").map((x) => resolve(pkgC, x)).filter((x) => !within(real(x), rootTc));
    const srcC = join(copyTop, relative(top, src));
    if (!srcRoots.some((r) => real(join(r, modPath)) === real(srcC))) return { error: `Lake does not build module ${o.module} from ${relative(o.root, src)} (its source folders: ${srcRoots.map((r) => relative(pkgC, r) || ".").join(", ")})` };
    // 2. build what is checked, from source
    const sourcesBefore = leanSources(copyTop);
    const built = sh("lake", ["build", o.module, ...o.context]);
    const left = killLeftovers(work);
    const rewritten = changedSources(sourcesBefore, leanSources(copyTop));
    if (built.error) return { error: `lake build did not run: ${built.error.message}` };
    if (built.status !== 0) return no(`the proof module or a context module does not build from the files of the revision: ${(built.stdout + built.stderr).trim().split("\n").filter((l) => /error/i.test(l)).slice(0, 4).map((l) => l.split(copyTop + sep).join("")).join(" | ") || "lake build failed"}`);
    if (rewritten.length) return no(`building the copy changed, added or removed Lean sources (${rewritten.join(", ")}): code that runs at build time rewrote what Lean checks (PF14). Lean's answer is not used`);
    if (left > 0) return no(`${left} process(es) started while the project was built were still running afterwards, and were stopped: code ran at build time and did not end with the build (PF14). Lean's answer is not used`);
    // 3. the program, in a folder made after the build, its input on standard input
    const nonce = randomBytes(12).toString("hex");
    const stm = statementText(o.statement, o.theorem, nonce);
    if ("error" in stm) return no(stm.error);
    prog.dir = mkdtempSync(join(tmpdir(), "ath-lean-"));
    const file = join(prog.dir, `Check${nonce}.lean`);
    writeFileSync(file, PIN_PROGRAM);
    const input = `${nonce}\n${JSON.stringify({ sysLib, theorem: o.theorem, module: o.module, context: o.context, paths: projectPaths, statement: stm.text, statement_name: stm.name })}\n`;
    const r = sh(lean, ["--run", file], { ...env, LEAN_PATH: sysLib }, input);
    if (r.error) return { error: `could not run ${lean} --run: ${r.error.message}` };
    const v = readPin(r.stdout ?? "", nonce);
    if (typeof v.error === "string" && !("kind" in v) && v.error.startsWith("the check printed")) return { error: `${v.error}; ${(r.stderr || "").trim().split("\n").slice(-3).join(" ")}` };
    const verdict = judgePin(v, o);
    // 4. the files of the revision Lean read: every project module it loaded, the lakefile and the manifest
    const pkgsReal = existsSync(deps) ? real(deps) : "";
    const repoPath = (/** @type {string} */ c) => relative(rootReal, join(top, relative(copyTop, c))).split(sep).join("/");
    /** @type {Map<string, string>} module -> path in the copy */
    const modFile = new Map();
    /** @type {string[]} */
    const packages = [];
    for (const [m, olean] of Array.isArray(v.modules) ? v.modules : []) {
      if (pkgsReal && within(olean, pkgsReal)) { packages.push(m); continue; }
      if (!within(olean, real(copyTop))) return no(`module ${m} was read from ${olean}, outside the build of the revision's files`);
      const f = srcRoots.map((s) => join(s, `${String(m).split(".").join("/")}.lean`)).find((p) => existsSync(p));
      if (!f) return no(`module ${m} was compiled, and no source of it is in the revision's files (a generated or redirected module)`);
      modFile.set(String(m), f);
    }
    const hashed = (/** @type {string} */ c) => ({ path: repoPath(c), sha256: hashOf(readFileSync(c)) });
    const lakefiles = ["lakefile.lean", "lakefile.toml", "lake-manifest.json"].map((n) => join(pkgC, n)).filter((p) => existsSync(p));
    const build_files = [...lakefiles, ...modFile.values()].map(hashed).sort((a, b) => (a.path < b.path ? -1 : 1));
    const ctxMods = new Set((Array.isArray(v.context_modules) ? v.context_modules : []).map(String));
    const context_files = [...modFile.entries()].filter(([m]) => ctxMods.has(m)).map(([, f]) => hashed(f)).sort((a, b) => (a.path < b.path ? -1 : 1));
    /** @type {TripHit[]} */
    const tripwire = [];
    for (const c of [...lakefiles.filter((p) => !p.endsWith(".json")), ...modFile.values()]) {
      const h = hashed(c);
      for (const hit of scanBuildTime(c, readFileSync(c, "utf8"))) tripwire.push({ path: h.path, sha256: h.sha256, marker: hit.marker, line: hit.line });
    }
    const base = { v: PIN_VERSION, theorem: o.theorem, module: o.module, context: o.context, axioms: Array.isArray(v.axioms) ? v.axioms.map(String) : [], replayed: Number(v.replayed ?? 0), context_files, build_files, packages: packages.sort(), tripwire, ...(typeof v.statement_shown === "string" ? { statement_shown: v.statement_shown.slice(0, 600) } : {}) };
    const ctxWhy = contextRefusal(context_files.map((f) => ({ path: f.path, inRepo: relative(top, join(rootReal, f.path)).split(sep).join("/") })), copied.tracked, [...ctxMods], packages);
    if (verdict.ok && ctxWhy) return { ...base, ok: false, why: ctxWhy };
    return { ...base, ...verdict };
  } finally {
    killLeftovers(work);
    rmSync(work, { recursive: true, force: true });
    if (prog.dir) rmSync(prog.dir, { recursive: true, force: true });
  }
}
