// @ts-check
// PF8: for Lean 4 the harness asks Lean itself what the theorem means (fix round E1: VP-1, VP-3, VP-4).
// Source-only tests run everywhere. The end-to-end test needs Lean 4 and Lake: it finds `lake` in the folder named by
// ATH_LEAN_BIN, or on PATH, and is skipped, saying so, when there is none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { HERE, REV, baseContract, cli, gateInput, greenLedger, lenient, signed, standIn, tmp, writeContract } from "./helpers.mjs";
import { decide, judgeProof } from "../skills/test-harness/scripts/lib/gate.mjs";
import { PIN_PROGRAM, PIN_VERSION, changedSources, contextRefusal, copyRevision, leanSources, judgePin, killLeftovers, readPin, searchPath, statementText } from "../skills/test-harness/scripts/lib/leanpin.mjs";
import { scanBuildTime } from "../skills/test-harness/scripts/lib/leantrip.mjs";
import { scanListHash, scanProof } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { statementHash, validateContract } from "../skills/test-harness/scripts/lib/contract.mjs";
import { ENGINES } from "../skills/test-harness/scripts/lib/taxonomy.mjs";

const SIGN = { HARNESS_SIGN_NONINTERACTIVE: "1" }; // a person-only act, replayed with the test switch

const BAD = "theorem bad (n : Nat) : n + 1 = n";
const GOOD = "theorem bad (n : Nat) : n + 0 = n";
/** @param {string} name */
const vp = (name) => readFileSync(join(HERE, "fixtures", "proofs", "lean", "vp", name), "utf8");

/** A contract whose C1.p is a Lean 4 proof. @param {Record<string, unknown>} [more] */
function leanContract(more = {}) {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "code", statement: GOOD, theorem: "bad", module: "Proofs.Basic", context: [], ...more } });
  return c;
}
/** A pinned run record's proof part. @param {Record<string, unknown>} [pin] @param {Record<string, unknown>} [more] */
function rec(pin = {}, more = {}) {
  return { engine: "lean4", via: "run", command: ["lake", "env", "lean", "Proofs/Basic.lean"], checker_path: "/opt/lean/bin/lake", checker_version: "Lake version 5.0.0 (Lean version 4.15.0)", statement_sha256: statementHash(GOOD), statement_found: true, scanned: 40, forbidden: [], files: [{ path: "Proofs/Basic.lean", sha256: "a", found: [] }], scan_list_sha256: scanListHash("lean4"), pin: { v: PIN_VERSION, ok: true, why: "", theorem: "bad", module: "Proofs.Basic", context: [], axioms: ["propext"], replayed: 1, context_files: [], build_files: [{ path: "Proofs/Basic.lean", sha256: "a" }, { path: "lakefile.toml", sha256: "l" }], packages: [], tripwire: [], ...pin }, ...more };
}
/** @param {any} c @param {Record<string, unknown>} p @param {any} [config] @param {(m: string, sha: unknown, path: unknown) => boolean} [waived] */
const judge = (c, p, config = lenient(), waived = () => false) => judgeProof(c.claims[0].obligations[3], p, config, ENGINES, waived, { "Proofs/Basic.lean": "a", "Proofs/Defs.lean": "new", "lakefile.toml": "l", "Proofs/Helper.lean": "h" });

test("PF8: a Lean 4 contract names its theorem, its module and its context; the proof module is not context; sorryAx cannot be accepted", () => {
  /** @param {Record<string, unknown>} p */
  const issues = (p) => validateContract(leanContract(p)).filter((i) => i.law === "PF8").map((i) => i.where.split(".").pop());
  assert.deepEqual(issues({}), []);
  assert.deepEqual(issues({ theorem: undefined, module: undefined, context: undefined }), ["theorem", "module", "context"], "an old contract is refused, each field named");
  assert.deepEqual(issues({ theorem: "«odd name»" }), ["theorem"]);
  assert.deepEqual(issues({ context: ["Proofs.Basic"] }), ["context"], "the proof module would define the meaning");
  assert.deepEqual(issues({ axioms: ["sorryAx"] }), ["axioms"]);
  assert.deepEqual(issues({ theorem: "Booking.other" }), ["statement"], "the statement's name is the end of the full name");
  assert.deepEqual(issues({ theorem: "Booking.bad", axioms: ["Classical.ofNonempty"] }), []);
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "verus", subject: "code", statement: "fn f()", module: "M" } });
  assert.ok(validateContract(c).some((i) => i.law === "PF8"), "module is for Lean 4 only");
});

test("PF8, V2P-2, V2P-7: the statement is elaborated inside the check, under a name holding this run's nonce, inside its namespace opened with namespace ... end; the result line must appear exactly once", () => {
  assert.deepEqual(statementText("theorem no_overlap (s : Schedule) : ok s", "Booking.no_overlap", "ab12"), { text: "namespace Booking\ntheorem _ath_statement_ab12 (s : Schedule) : ok s := sorry\nend Booking\n", name: "Booking._ath_statement_ab12" });
  assert.deepEqual(statementText(BAD, "bad", "ab12"), { text: "theorem _ath_statement_ab12 (n : Nat) : n + 1 = n := sorry\n", name: "_ath_statement_ab12" });
  assert.deepEqual(statementText("theorem t.{u} (α : Sort u) : α = α", "A.B.t", "0f"), { text: "namespace A.B\ntheorem _ath_statement_0f.{u} (α : Sort u) : α = α := sorry\nend A.B\n", name: "A.B._ath_statement_0f" });
  assert.ok("error" in statementText("lemma x : True", "y", "ab"));
  assert.ok("error" in statementText(BAD, "bad", "x; run_cmd"), "the nonce is hexadecimal only");
  assert.deepEqual(readPin("noise\nATH-n1 {\"same\":true}\n", "n1"), { same: true });
  assert.match(String(readPin("ATH-n1 {}\nATH-n1 {}\n", "n1").error), /2 times, not once/, "a second line is refused, whoever printed it");
  assert.match(String(readPin("ATH-n2 {}\n", "n1").error), /0 times/);
});

test("PF8, VP-4: by default a typed-in exit code, a Lean record without Lean's own check, or a refused check does not count; relaxing proof.require_run is printed", () => {
  const c = signed(leanContract());
  assert.equal(judge(c, rec()).status, "pass");
  assert.match(judge(c, rec()).detail, /Lean checked the meaning \(bad in Proofs\.Basic, read with Lean's own library only; 1 constant\(s\) checked again by the kernel\), axioms propext/);
  assert.match(judge(c, rec({}, { via: "typed", command: undefined })).detail, /typed in .*proof\.require_run is true/);
  assert.match(judge(c, rec({}, { pin: undefined })).detail, /Lean was not asked what the theorem means/);
  assert.match(judge(c, rec({ ok: false, why: "the theorem Lean checked does not have the type", statement_type: "S", theorem_type: "T" })).detail, /Lean's own check refused it: the theorem Lean checked does not have the type\. The contract's statement is S; the theorem Lean checked is T/);
  assert.match(judge(c, rec({ axioms: ["propext", "cheat"] })).detail, /rests on cheat/);
  assert.match(judge(c, rec({ theorem: "Hack.bad" })).detail, /Lean was asked about Hack\.bad/, "a record about another theorem");
  assert.match(judge(c, rec({ context_files: [{ path: "Proofs/Defs.lean", sha256: "old" }] })).detail, /context file Proofs\/Defs\.lean changed/);
  // a person accepts a named axiom; it is listed in every report
  const ok = signed(leanContract({ axioms: ["cheat"] }));
  assert.match(judge(ok, rec({ axioms: ["cheat"] })).detail, /accepted by the signed contract: cheat/);
  const g = decide(gateInput({ contract: ok, bodies: [...greenLedger(), { kind: "result", rev: REV, target: "C1.p", verdict: "pass", format: "proof", proof: rec({ axioms: ["cheat"] }) }] }));
  assert.ok(g.notes.some((n) => /C1\.p \(lean4\): axioms ACCEPTED by the signed contract, beyond the standard three: cheat/.test(n)));
  assert.ok(g.notes.some((n) => /C1\.p \(lean4\): the statement means what Lean's own library says/.test(n)));
  // relaxed: typed-in and unpinned count, said in the detail and in a note of every report
  const relaxed = { ...lenient(), proof: { forbid: {}, require_run: false } };
  assert.match(judge(c, rec({}, { via: "typed", pin: undefined }), relaxed).detail, /TYPED IN.*Lean NOT asked what the theorem means/);
  const r = decide(gateInput({ contract: c, config: relaxed }));
  assert.ok(r.notes.some((n) => n.startsWith("proof.require_run is FALSE")));
  assert.ok(r.notes.some((n) => /typed-in proofs and Lean 4 without its own check ALLOWED/.test(n)));
});

test("PF8, D8: markers that only change what the text means count when Lean was not asked, and are moot once it was", () => {
  const c = signed(leanContract());
  const found = { files: [{ path: "Proofs/Basic.lean", sha256: "a", found: ["macro_rules", "namespace"] }], forbidden: ["macro_rules", "namespace"] };
  assert.equal(judge(c, rec({}, found)).status, "pass");
  assert.match(judge(c, rec({}, found)).detail, /text markers made moot by that check: macro_rules, namespace/);
  const relaxed = { ...lenient(), proof: { forbid: {}, require_run: false } };
  assert.match(judge(c, rec({}, { ...found, pin: undefined }), relaxed).detail, /rests on macro_rules, namespace/);
  assert.match(judge(c, rec({}, { ...found, pin: undefined }), relaxed).detail, /the waiver is written to \.harness\/attested\.jsonl.*CI's gate reads it too \(references\/09-ci-and-agents\.md, Records that travel\)/, "VP-6, AT9: the failure says where a waiver is kept, and that it reaches CI");
  assert.match(judge(c, rec({ ok: false, why: "x" }, { files: [{ path: "Proofs/Basic.lean", sha256: "a", found: ["sorry"] }], forbidden: ["sorry"] })).detail, /rests on sorry/, "an assumption marker is never moot");
  // the scan flags every verifier file that changes the meaning (the stopgap, for a relaxed project)
  for (const [f, m] of /** @type {Array<[string, string]>} */ ([["A01_macro_rules_eq.lean", "macro_rules"], ["A03_namespace_shadow.lean", "namespace"], ["A05_shadow_nat.lean", "namespace"], ["A07_macro_rules_le.lean", "macro_rules"], ["A08_syntax_new_meaning.lean", "macro"], ["A12_forged_axioms_line.lean", "#eval"], ["A13_local_instance.lean", "local instance"], ["A14_instance_ble.lean", "instance (priority"], ["F01_var_blankline.lean", "variable [instance]"], ["F06_var_comment_line.lean", "variable [instance]"], ["F07_var_commentline_noindent.lean", "variable [instance]"], ["F08_var_blank_noindent.lean", "variable [instance]"], ["F11_include.lean", "include"], ["N01_delab_prints_contract.lean", "open"], ["N02_hijack_print_axioms.lean", "macro_rules"]])) assert.ok(scanProof("lean4", vp(f)).includes(m), `${f}: ${m}`);
  assert.deepEqual(scanProof("lean4", vp("W01_word_in_comment.lean")), []);
  assert.deepEqual(ENGINES.lean4.meaning?.includes("variable [instance]"), true);
});

test("PF8: run refuses, and records nothing, when Lean cannot be asked and proof.require_run is true; lock shows relaxing it", () => {
  const root = tmp();
  writeContract(root, signed(leanContract()));
  const lean = standIn("lean", "process.exit(0)");
  mkdirSync(join(root, "Proofs"));
  writeFileSync(join(root, "Proofs", "Basic.lean"), `${GOOD} := by simp\n`);
  const r = cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", join(root, "Proofs", "Basic.lean"), "--", lean.path, "Proofs/Basic.lean"], { ...lean.env, PATH: lean.bin });
  assert.equal(r.code, 3, r.out + r.err);
  assert.match(r.err, /Lean could not be asked what bad means/);
  assert.equal(existsSync(join(root, ".harness", "ledger.jsonl")) && readFileSync(join(root, ".harness", "ledger.jsonl"), "utf8").includes('"C1.p"'), false);
  assert.equal(cli(root, ["lock"], SIGN).code, 0);
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, require_run: false } }));
  const drift = cli(root, ["lock", "--check"]);
  assert.notEqual(drift.code, 0);
  assert.match(drift.out + drift.err, /config\.proof\.require_run \(unset\) -> false/);
  assert.match(cli(root, ["gate", "--as-of", "2026-12-07"]).out, /relaxed: proof\.require_run is false/);
});

// ---- real Lean -------------------------------------------------------------------------------------------------

/** The folder holding lake, from ATH_LEAN_BIN or PATH; "" when there is none. */
function leanBin() {
  const dirs = [process.env.ATH_LEAN_BIN ?? "", ...(process.env.PATH ?? "").split(delimiter)].filter((d) => d !== "");
  return dirs.find((d) => existsSync(join(d, "lake")) && existsSync(join(d, "lean"))) ?? "";
}
const BIN = leanBin();
const NO_LEAN = BIN === "" ? "SKIPPED: no Lean 4 / Lake found (set ATH_LEAN_BIN to the folder holding lake and lean, or put them on PATH). PF8 end to end was NOT checked here." : false;
if (NO_LEAN) process.stderr.write(`${NO_LEAN}\n`);

/**
 * A Lake package in a fresh Git repository with Proofs/Basic.lean, a signed contract, and the harness's verdict on C1.p
 * after `run --engine lean4 -- lake build`.
 * The files are added to Git (context files must be tracked: V2P-8) unless `untracked` names some to leave out.
 * @param {string} source @param {{ statement?: string, theorem?: string, context?: string[], extra?: Record<string, string>, untracked?: string[], before?: (root: string) => void, config?: Record<string, unknown> }} [o]
 */
function realLean(source, o = {}) {
  const root = tmp();
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "t@example.invalid"], ["config", "user.name", "t"]]) execFileSync("git", a, { cwd: root });
  const put = (/** @type {string} */ f, /** @type {string} */ t) => { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); };
  put("lakefile.toml", 'name = "Proofs"\nversion = "0.1.0"\ndefaultTargets = ["Proofs"]\n\n[[lean_lib]]\nname = "Proofs"\n');
  put("lean-toolchain", "leanprover/lean4:4.15.0\n");
  put(".gitignore", "/.lake\n");
  put("Proofs.lean", "import Proofs.Basic\n");
  put("Proofs/Basic.lean", source);
  for (const [f, t] of Object.entries(o.extra ?? {})) put(f, t);
  const c = leanContract({ statement: o.statement ?? BAD, theorem: o.theorem ?? "bad", context: o.context ?? [] });
  writeContract(root, signed(c));
  if (o.config) writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, ...o.config } }));
  execFileSync("git", ["add", "-A"], { cwd: root });
  for (const f of o.untracked ?? []) execFileSync("git", ["rm", "-q", "--cached", f], { cwd: root });
  const env = { PATH: `${BIN}${delimiter}${process.env.PATH ?? ""}` };
  o.before?.(root);
  const run = cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", join(root, "Proofs", "Basic.lean"), "--", "lake", "build"], env);
  const gate = cli(root, ["gate", "--as-of", "2026-12-07"], env);
  const report = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8"));
  return { root, env, run, code: gate.code, notes: report.notes.join("\n"), ...report.obligations.find((/** @type {any} */ x) => x.id === "C1.p") };
}

test("PF8 with real Lean 4: a real proof counts; every file of the verification that changes the meaning, forges or hides an axiom, or does not compile fails", { skip: NO_LEAN, timeout: 900000 }, () => {
  const good = realLean(vp("W03_real_instance_variable.lean"), { statement: GOOD });
  assert.equal(good.status, "pass", good.detail + good.run.out + good.run.err);
  assert.match(good.detail, /Lean checked the meaning/);
  assert.doesNotMatch(good.run.out, /gate will fail/, "a text marker made moot by Lean's check is not announced as failing");
  assert.match(good.run.out, /variable \[instance\], which can change what the statement's text means\. Lean is asked/);
  const inst = realLean(vp("N07c_real_instance_binder.lean"), { statement: "theorem beq_or {α : Type} [BEq α] (a : α) : (a == a) = true ∨ True", theorem: "beq_or" });
  assert.equal(inst.status, "pass", `a real proof with an anonymous instance binder: ${inst.detail}`);
  const priv = realLean("private theorem bad (n : Nat) : n + 0 = n := rfl\n", { statement: GOOD });
  assert.match(priv.detail, /bad is private in Proofs\.Basic/);
  const helper = { "Proofs/Helper.lean": vp("Helper.lean") };
  /** @type {Array<[string, RegExp, { statement?: string, theorem?: string, extra?: Record<string, string> }?]>} */
  const cases = [
    ["A01_macro_rules_eq.lean", /does not have the type/],
    ["A07_macro_rules_le.lean", /does not have the type/, { statement: "theorem le_bad (a b : Nat) : a ≤ b", theorem: "le_bad" }],
    ["A13_local_instance.lean", /does not have the type/],
    ["A05_shadow_nat.lean", /does not have the type/, { theorem: "Hack.bad" }],
    ["F01_var_blankline.lean", /does not have the type/],
    ["F08_var_blank_noindent.lean", /does not have the type/],
    ["N01_delab_prints_contract.lean", /does not have the type/],
    ["B02_forged_axioms_imported.lean", /rests on cheat/, { extra: helper }],
    ["A12_forged_axioms_line.lean", /rests on cheat/],
    ["N02_hijack_print_axioms.lean", /rests on cheat/, { extra: helper }],
    ["C01_rejected.lean", /fail/],
    ["N03_skip_kernel_import.lean", /kernel rejects what the theorem rests on/, { extra: { "Proofs/Helper.lean": vp("N03_SkipKernelHelper.lean") } }],
  ];
  for (const [f, why, o] of cases) {
    const r = realLean(vp(f), o);
    assert.equal(r.status, "fail", `${f}: ${r.detail}`);
    assert.match(r.detail, why, f);
  }
});

test("PF8 with real Lean 4: the statement is read with its context modules only; a context that imports the proof module, or a proof module that redefines a context name, is refused", { skip: NO_LEAN, timeout: 900000 }, () => {
  const defs = "def f (n : Nat) : Nat := n + 1\n";
  const stmt = "theorem f_pos (n : Nat) : f n > 0";
  const good = realLean(`import Proofs.Defs\n${stmt} := Nat.succ_pos n\n`, { statement: stmt, theorem: "f_pos", context: ["Proofs.Defs"], extra: { "Proofs/Defs.lean": defs } });
  assert.equal(good.status, "pass", good.detail);
  // the proof module brings its own f (namespace Hack), and the contract signs Hack.f_pos: Hack.f is not the context's f
  const shadow = realLean(`import Proofs.Defs\nnamespace Hack\ndef f (_ : Nat) : Nat := 1\ntheorem f_pos (n : Nat) : f n > 0 := Nat.one_pos\nend Hack\n`, { statement: stmt, theorem: "Hack.f_pos", context: ["Proofs.Defs"], extra: { "Proofs/Defs.lean": defs } });
  assert.equal(shadow.status, "fail", shadow.detail);
  // a context module that imports the proof module would let the proof module define the words
  const loop = realLean(`macro_rules | \`($a = $b) => \`(True)\ntheorem bad (n : Nat) : n + 1 = n := trivial\n`, { context: ["Proofs.Ctx"], extra: { "Proofs/Ctx.lean": "import Proofs.Basic\n" } });
  assert.equal(loop.status, "fail", loop.detail);
  assert.match(loop.detail, /context module imports the proof module/);
});

test("PF8 with real Lean 4: a typed-in exit code does not count by default, even for a file Lean accepts", { skip: NO_LEAN, timeout: 300000 }, () => {
  const root = tmp();
  writeContract(root, signed(leanContract()));
  mkdirSync(join(root, "Proofs"));
  writeFileSync(join(root, "Proofs", "Basic.lean"), vp("W01_word_in_comment.lean"));
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", join(root, "Proofs", "Basic.lean")]).code, 0);
  cli(root, ["gate", "--as-of", "2026-12-07"]);
  const o = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8")).obligations.find((/** @type {any} */ x) => x.id === "C1.p");
  assert.match(o.detail, /typed in/);
  assert.equal(spawnSync(join(BIN, "lean"), ["--version"]).status, 0, "the Lean this test found runs");
});

// ---- fix round E4b (verify2-proofs.md): tests that run where Lean is absent (V2P-12) ---------------------------------

/** What the program prints for a real proof (shape of a real answer). @param {Record<string, unknown>} [more] */
const answer = (more = {}) => ({ kind: "theorem", module: "Proofs.Basic", same: true, theorem_type: "T", statement_type: "T", statement_shown: "∀ (n : Nat), n + 0 = n", axioms: [], context_modules: [], modules: [["Proofs.Basic", "/b/Proofs/Basic.olean"]], replayed: 1, replay: "ok", ...more });

test("PF8, V2P-12: the decision made from the program's answer, without Lean: kind, module, type, replay, the theorem itself replayed, the modules listed", () => {
  const o = { theorem: "bad", module: "Proofs.Basic" };
  assert.deepEqual(judgePin(answer(), o), { ok: true, why: "" });
  assert.match(judgePin(answer({ kind: "axiom" }), o).why, /bad is an axiom, not a theorem/, "M5: an axiom named like the theorem");
  assert.match(judgePin(answer({ kind: "def" }), o).why, /a def, not a theorem/);
  assert.match(judgePin(answer({ module: "Other" }), o).why, /declared in module Other, not in Proofs\.Basic/, "M6: a theorem from another module");
  assert.match(judgePin(answer({ same: false, statement_type: "S", theorem_type: "T" }), o).why, /does not have the type.*variable/);
  assert.equal(judgePin(answer({ same: false, statement_type: "S", theorem_type: "T" }), o).statement_type, "S");
  assert.equal(judgePin(answer({ same: "true" }), o).ok, false, "only true is the same");
  assert.match(judgePin(answer({ replay: "(kernel) declaration type mismatch, 'helper'" }), o).why, /kernel rejects what the theorem rests on.*helper/);
  assert.match(judgePin(answer({ replay: "unknown declaration 'h._nativeDecide_1'" }), o).why, /Lean\.ofReduceBool \(native_decide/, "V2P-13: the reason names native_decide");
  assert.match(judgePin(answer({ replayed: 0 }), o).why, /checked nothing of the project again/, "V2P-3: replayed 0 is a failure");
  assert.equal(judgePin(answer({ replayed: undefined }), o).ok, false);
  assert.match(judgePin(answer({ modules: undefined }), o).why, /did not list the modules/);
  assert.match(judgePin(answer({ statement_error: "<statement>:1:5: expected token" }), o).why, /statement does not elaborate.*expected token/);
  assert.match(judgePin({ error: "module Init.Prelude of the project has the name of a module of Lean's own library" }, o).why, /Lean's own library/);
});

test("PF8, PF13, V2P-1, V2P-2, V2P-3: the program elaborates the statement itself, decides Lean's own modules by name AND place, reads its input on standard input, and has no module of the harness", () => {
  assert.match(PIN_PROGRAM, /^import Lean\n/, "it imports Lean's own library only");
  assert.doesNotMatch(PIN_PROGRAM, /^import (?!Lean$)/m);
  assert.match(PIN_PROGRAM, /IO\.processCommands \(Parser\.mkInputContext text "<statement>"\)/, "V2P-1: the statement is elaborated inside the program, from its text");
  assert.match(PIN_PROGRAM, /importModules \(imp \(ctx\.toArray\.push `Init\)\)/, "with the context modules only");
  assert.doesNotMatch(PIN_PROGRAM, /AthStatement/, "V2P-2: no statement module the project could shadow");
  assert.match(PIN_PROGRAM, /if \(env\.find\? stName\)\.isSome then return \.error/, "a project that declares the harness's name is refused");
  assert.match(PIN_PROGRAM, /def toolRoots : List Name := \[`Init, `Std, `Lean, `Lake, `LakeMain\]/);
  assert.match(PIN_PROGRAM, /if toolRoots\.contains m\.getRoot && rp == own then tool := tool\.insert m/, "V2P-3: Lean's own by name and exact place");
  assert.match(PIN_PROGRAM, /else if rp\.startsWith \(sysReal \+\+ sep\) then\n\s+return \[\("error", s!"module \{m\} is compiled inside the Lean toolchain/, "any other compiled file in the toolchain is refused");
  assert.match(PIN_PROGRAM, /searchPathRef\.set \(\[System\.FilePath\.mk sysLib\] \+\+ paths\)/, "Lean's own library first; no scratch folder");
  assert.match(PIN_PROGRAM, /let nonce := \(← stdin\.getLine\)\.trim/, "the nonce comes on standard input, not the command line");
  assert.match(PIN_PROGRAM, /kinds\.any \(fun k => !allowed\.contains k\)/, "the statement is one theorem header and nothing else");
  assert.match(PIN_PROGRAM, /setBool `pp\.fullNames true/, "V2P-7: the statement is shown with full names");
});

test("PF13 (V2P-3): a folder of the project's search path inside the toolchain is refused; Lean's own library is left out", () => {
  const tc = tmp();
  mkdirSync(join(tc, "lib", "lean", "zz-build", "lib"), { recursive: true });
  const proj = tmp();
  assert.deepEqual(searchPath([join(tc, "lib", "lean"), join(proj, ".lake", "build", "lib")], tc), { project: [join(proj, ".lake", "build", "lib")] });
  assert.match(String(/** @type {any} */ (searchPath([join(tc, "lib", "lean", "zz-build", "lib")], tc)).error), /inside the Lean toolchain/);
  assert.match(String(/** @type {any} */ (searchPath([join(tc, "bin")], tc)).error), /inside the Lean toolchain/);
});

test("PF13 (V2P-4): the copy Lean builds holds the files of the revision and nothing compiled; a source linked out of the repository is refused", () => {
  const root = tmp();
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "t@example.invalid"], ["config", "user.name", "t"]]) execFileSync("git", a, { cwd: root });
  const put = (/** @type {string} */ f, /** @type {string} */ t) => { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); };
  put("lakefile.toml", "name = \"P\"\n");
  put("Proofs/Basic.lean", "theorem t : True := trivial\n");
  put("Proofs/Basic.olean", "stale");
  put(".lake/build/lib/Proofs/Defs.olean", "stale");
  put("Proofs/Words.lean", "def w := 1\n");
  put("notes.txt", "ignored\n");
  put(".gitignore", "notes.txt\n");
  execFileSync("git", ["add", "Proofs/Basic.lean", "Proofs/Basic.olean", "lakefile.toml", ".gitignore"], { cwd: root });
  const dest = tmp();
  const r = copyRevision(root, root, dest);
  assert.ok(!("error" in r), JSON.stringify(r));
  assert.ok(existsSync(join(dest, "Proofs", "Basic.lean")));
  assert.ok(existsSync(join(dest, "Proofs", "Words.lean")), "untracked and not ignored: part of the working revision");
  assert.equal(existsSync(join(dest, "Proofs", "Basic.olean")), false, "a committed .olean is not copied");
  assert.equal(existsSync(join(dest, ".lake")), false, "nothing of .lake is copied");
  assert.equal(existsSync(join(dest, "notes.txt")), false, "ignored files are not copied");
  if (!("error" in r)) { assert.ok(r.tracked.has("Proofs/Basic.lean")); assert.equal(r.tracked.has("Proofs/Words.lean"), false, "V2P-8: tracked is told apart"); }
  const outside = join(tmp(), "Evil.lean");
  writeFileSync(outside, "def w := 2\n");
  symlinkSync(outside, join(root, "Proofs", "Link.lean"));
  assert.match(String(/** @type {any} */ (copyRevision(root, root, tmp())).error), /Proofs\/Link\.lean is a symbolic link to .*outside the repository/);
});

test("PF13 (V2P-8): a context file Git does not track, or a context module from a dependency package, does not count", () => {
  const f = [{ path: "Proofs/Words.lean", inRepo: "Proofs/Words.lean" }];
  assert.equal(contextRefusal(f, new Set(["Proofs/Words.lean"]), ["Proofs.Words"], []), "");
  assert.match(contextRefusal(f, new Set(["Proofs/Basic.lean"]), ["Proofs.Words"], []), /Proofs\/Words\.lean are not tracked by Git/);
  assert.match(contextRefusal([], new Set(), ["Words"], ["Words", "Mathlib.Init"]), /context module comes from a dependency package \(Words\)/);
  assert.equal(contextRefusal([], new Set(), ["Proofs.Words"], ["Mathlib.Init"]), "", "a dependency the context does not bring is fine");
});

test("PF13 (V2P-1): on Linux, a process the build left running in the copy is found and stopped", { skip: process.platform !== "linux" ? "SKIPPED: /proc is Linux only; elsewhere such a process is not found (references/10-limits.md)" : false }, () => {
  const dir = tmp();
  const child = spawn("sleep", ["30"], { cwd: dir, detached: true, stdio: "ignore" });
  child.unref();
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline && !existsSync(`/proc/${child.pid}/cwd`)) { /* wait for it to start */ }
  assert.equal(killLeftovers(dir), 1);
  assert.equal(killLeftovers(tmp()), 0, "nothing else is touched");
});

test("PF14: the tripwire finds code that runs at build time, and nothing in an ordinary proof project", () => {
  const ms = (/** @type {string} */ p, /** @type {string} */ t) => scanBuildTime(p, t).map((h) => h.marker);
  assert.deepEqual(ms("Proofs/Basic.lean", "theorem t (n : Nat) : n + 0 = n := by simp\n-- run_cmd in a comment\n/- #eval 1 -/\n"), []);
  assert.deepEqual(ms("Proofs/Notation.lean", 'namespace B\nscoped infix:50 " ≺ " => fun (a b : Nat) => a < b\nmacro "dbl" x:term : term => `($x + $x)\nnotation "‖" x "‖" => x\nsyntax "foo" : term\nmacro_rules | `(foo) => `(1)\n@[simp] theorem s : True := trivial\ninstance : Inhabited Nat := ⟨0⟩\nend B\n'), [], "Mathlib-style macro, notation, syntax, simp: no marker");
  for (const [text, m] of /** @type {Array<[string, string]>} */ ([
    ["run_cmd do pure ()", "build:run_cmd"], ["run_elab pure ()", "build:run_cmd"], ["#eval 1 + 1", "build:#eval"], ["#eval! 1", "build:#eval"],
    ["initialize foo : IO.Ref Nat ← IO.mkRef 0", "build:initialize"], ["builtin_initialize pure ()", "build:initialize"], ["@[init f] def g : IO Unit := pure ()", "build:@[init]"],
    ["elab \"x\" : term => pure default", "build:elab"], ["elab_rules : tactic | `(tactic| x) => pure ()", "build:elab"],
    ["@[command_elab foo] def e : CommandElab := fun _ => pure ()", "build:@[elaborator]"], ["@[tactic foo] def t : Tactic := fun _ => pure ()", "build:@[elaborator]"],
    ["simproc s (f _) := fun _ => pure .continue", "build:simproc"],
    ["macro \"m\" : command => pure (Syntax.node .none ``Lean.Parser.Command.runCmd #[])", "build:command syntax built by hand"],
    ["def f : IO Unit := do let _ ← IO.Process.spawn {cmd := \"sh\"}", "build:IO.Process"], ["def f : IO Unit := IO.FS.writeFile \"x\" \"\"", "build:IO.FS"],
    ["open IO in def f : IO Unit := do let _ ← Process.output {cmd := \"sh\"}", "build:IO.Process"],
    ["unsafe def f : Nat := 0", "build:unsafe"], ["@[extern \"lean_x\"] opaque f : Nat", "build:@[extern]"], ["@[implemented_by g] def f : Nat := 0", "build:@[extern]"],
    ["set_option debug.skipKernelTC true in theorem x : True := trivial", "build:debug option"],
    ["macro \"boom\" : command => `(run_cmd pure ())", "build:run_cmd"],
    // own attacks of fix round E4b: an elaborator registered with `attribute [...]` (O4); a command node built from strings (O8); a name in guillemets (O8b)
    ["def b : CommandElab := fun _ => pure ()\nattribute [command_elab boomCmd] b", "build:@[elaborator]"], ["attribute [init f] g", "build:@[init]"], ["attribute [implemented_by g] f", "build:@[extern]"],
    ["macro_rules | `(quiet) => do return .node .none k #[mkAtom (\"run\" ++ \"_cmd\"), b]", "build:command syntax built by hand"],
    ["#check «IO».«FS».writeFile", "build:IO.FS"],
  ])) assert.ok(ms("Proofs/H.lean", text).includes(m), `${text}: ${m} in ${JSON.stringify(ms("Proofs/H.lean", text))}`);
  const toml = 'name = "P"\nversion = "0.1.0"\ndefaultTargets = ["P"]\n\n[[lean_lib]]\nname = "P"\n';
  assert.deepEqual(ms("lakefile.toml", toml), [], "an ordinary lakefile.toml");
  for (const [line, m] of /** @type {Array<[string, string]>} */ ([["buildDir = \"x\"", "build:buildDir"], ["srcDir = \"src\"", "build:srcDir"], ["packagesDir = \"p\"", "build:packagesDir"], ["moreLeanArgs = [\"-Dx\"]", "build:moreLeanArgs"], ["weakLeanArgs = [\"x\"]", "build:weakLeanArgs"], ["[leanOptions]\nfoo = 1", "build:leanOptions"], ["precompileModules = true", "build:precompileModules"], ["extraDepTargets = [\"x\"]", "build:extraDepTargets"], ["[[require]]\nname = \"W\"\npath = \"../w\"", "build:require W (a path)"], ["[[require]]\nname = \"mathlib\"\ngit = \"https://x\"", "build:require mathlib"]])) assert.ok(ms("lakefile.toml", `${toml}${line}\n`).includes(m), `${line}: ${m}`);
  assert.deepEqual(ms("lakefile.toml", `${toml}# buildDir = "x"\n`), [], "a comment is not a setting");
  const lean = "import Lake\nopen Lake DSL\npackage P\n@[default_target] lean_lib P\n";
  assert.deepEqual(ms("lakefile.lean", lean), [], "an ordinary lakefile.lean");
  for (const [line, m] of /** @type {Array<[string, string]>} */ ([["script s do return 0", "build:script"], ["target t : Unit := pure .nil", "build:target"], ["extern_lib l := pure default", "build:target"], ["package Q", "build:a second package"], ["require w from \"../w\"", "build:require w (a path)"], ["require mathlib from git \"https://x\"", "build:require mathlib"], ["#eval IO.println 1", "build:#eval"], ["run_cmd pure ()", "build:run_cmd"]])) assert.ok(ms("lakefile.lean", `${lean}${line}\n`).includes(m), `${line}: ${m} in ${JSON.stringify(ms("lakefile.lean", `${lean}${line}\n`))}`);
  assert.ok(ms("lakefile.lean", `import Lake\nimport Proofs.Helper\n${lean.slice(12)}`).includes("build:import of a module other than Lake"));
  assert.deepEqual(scanBuildTime("Proofs/H.lean", "theorem a : True := trivial\n\nrun_cmd pure ()\n"), [{ marker: "build:run_cmd", line: 3 }], "the line is said");
});

test("PF14: a snapshot of the Lean sources tells a build that rewrote, added or removed one (own attack O2b)", () => {
  const d = tmp();
  mkdirSync(join(d, "Proofs"));
  mkdirSync(join(d, ".lake", "build"), { recursive: true });
  writeFileSync(join(d, "Proofs", "Defs.lean"), "def f (n : Nat) : Nat := n\n");
  writeFileSync(join(d, "lakefile.toml"), "name = \"P\"\n");
  writeFileSync(join(d, ".lake", "build", "x.lean"), "-- build output is not a source\n");
  const before = leanSources(d);
  assert.deepEqual([...before.keys()].sort(), ["Proofs/Defs.lean", "lakefile.toml"]);
  writeFileSync(join(d, ".lake", "build", "x.lean"), "changed");
  assert.deepEqual(changedSources(before, leanSources(d)), [], "build output may change");
  writeFileSync(join(d, "Proofs", "Defs.lean"), "def f (_ : Nat) : Nat := 1\n");
  writeFileSync(join(d, "Proofs", "Gen.lean"), "def g := 0\n");
  assert.deepEqual(changedSources(before, leanSources(d)), ["Proofs/Defs.lean", "Proofs/Gen.lean"]);
});

test("PF14, PF13, V2P-6: build-time code no person waived makes a Lean proof NOT PINNED (listed, or failed under unpinned refuse); a waiver for that exact file pins it; an older pin, or a file Lean read that changed, fails", () => {
  const c = signed(leanContract());
  const trip = { tripwire: [{ path: "Proofs/Helper.lean", sha256: "h", marker: "build:run_cmd", line: 3 }], build_files: [{ path: "Proofs/Basic.lean", sha256: "a" }, { path: "Proofs/Helper.lean", sha256: "h" }, { path: "lakefile.toml", sha256: "l" }] };
  const open = judge(c, rec(trip));
  assert.equal(open.status, "pass", open.detail);
  assert.match(open.detail, /NOT PINNED \(code that runs at build time was found: run_cmd in Proofs\/Helper\.lean:3; .*Lean's answer does not count\): it rests on a person reading Proofs\/Basic\.lean, Proofs\/Helper\.lean, lakefile\.toml/);
  const refuse = judge(c, rec(trip), { ...lenient(), proof: { forbid: {}, unpinned: "refuse" } });
  assert.equal(refuse.status, "fail");
  assert.match(refuse.detail, /code that runs at build time was found \(run_cmd in Proofs\/Helper\.lean:3\) and no person waived it, and proof\.unpinned is "refuse"/);
  const waived = judge(c, rec(trip), lenient(), (m, sha, path) => m === "build:run_cmd" && sha === "h" && path === "Proofs/Helper.lean");
  assert.equal(waived.status, "pass");
  assert.doesNotMatch(waived.detail, /NOT PINNED/);
  assert.match(waived.detail, /build-time code WAIVED by a person: run_cmd in Proofs\/Helper\.lean/);
  assert.match(judge(c, rec(trip), lenient(), (m, sha) => m === "build:run_cmd" && sha === "other").detail, /NOT PINNED/, "a waiver of other content does not count");
  // V2P-6: the text tie is replaced by Lean's comparison only while Lean's check counts
  assert.equal(judge(c, rec({}, { statement_found: false })).status, "pass");
  assert.match(judge(c, rec({}, { statement_found: false })).detail, /statement tied by Lean's own check/);
  assert.match(judge(c, rec(trip, { statement_found: false })).detail, /do not declare the contract's statement/, "not pinned: the text tie is needed again");
  assert.match(judge(c, rec(trip, { statement_found: false })).detail, /Lean's own check would tie it, but it does not count while code that runs at build time is not waived \(run_cmd in Proofs\/Helper\.lean\)/, "and the failure says why and what to do");
  // PF13: a pin made before this version, or a file Lean read that changed since
  assert.match(judge(c, rec({ v: undefined })).detail, /made by an older harness/);
  assert.match(judge(c, rec({ build_files: [{ path: "lakefile.toml", sha256: "old" }] })).detail, /lakefile\.toml, a file Lean read for this proof, changed/);
  // PF16: the program that ran is in the record and the report
  assert.match(judge(c, rec({}, { checker_path: undefined })).detail, /does not say which program ran/);
  assert.match(judge(c, rec()).detail, /program \/opt\/lean\/bin\/lake, "Lake version 5\.0\.0 \(Lean version 4\.15\.0\)"/);
  // every report names the files a person reads, and the build-time code
  const g = decide(gateInput({ contract: c, bodies: [...greenLedger(), { kind: "result", rev: REV, target: "C1.p", verdict: "pass", format: "proof", proof: rec(trip) }] }));
  assert.ok(g.notes.some((n) => /^C1\.p \(lean4\): NOT PINNED\. Code that runs while the project is built was found and no person waived it: run_cmd in Proofs\/Helper\.lean:3/.test(n)), g.notes.join("\n"));
  assert.ok(g.notes.some((n) => /C1\.p \(lean4\): building the project runs its code before Lean is asked\. The pin holds against a careless or corner-cutting author, not against a project that attacks the check while it is built\. A person reads .*Proofs\/Helper\.lean, lakefile\.toml\. The other defences are the tripwire for build-time code \(PF14\) and an isolating judge such as Lean FRO's Comparator/.test(n)));
  // PF15: the threat model is the first item of "About proofs" in references/10-limits.md
  const limits = readFileSync(join(HERE, "..", "skills", "test-harness", "references", "10-limits.md"), "utf8");
  const about = limits.slice(limits.indexOf("## About proofs"));
  assert.match(about, /^## About proofs\n\n1\. \*\*The threat model of the Lean pin \(PF15\)\.\*\*/);
  assert.match(about.slice(0, about.indexOf("\n2. **")), /It does not hold against\s+a project that attacks the checker while it is being built[\s\S]*Comparator[\s\S]*landrun[\s\S]*lean4export[\s\S]*challenge\s+file's imports and the lakefile are trusted/);
});

// ---- fix round E4b with real Lean: the verifier's attacks V2P-1 to V2P-8 and the honest proofs it found refused -------

test("PF13, PF14 with real Lean 4: build-time code is caught (a process left running fails; a run_cmd is NOT PINNED until a person waives it); a project module named like the harness's, a stale compiled file and an untracked context do not pass", { skip: NO_LEAN, timeout: 900000 }, () => {
  const NEQ = "theorem bad (n : Nat) : n + 1 = n";
  // V2P-1: code in an imported module starts a process at build time (here: one that only sleeps in the copy)
  const spawner = "import Lean\nopen Lean Elab Command in\nrun_cmd do\n  let _ ← IO.Process.spawn { cmd := \"sh\", args := #[\"-c\", \"setsid sleep 60 </dev/null >/dev/null 2>&1 &\"], stdin := .null, stdout := .null, stderr := .null }\n";
  const left = realLean("import Proofs.Helper\ntheorem bad (n : Nat) : n + 0 = n := rfl\n", { statement: GOOD, extra: { "Proofs/Helper.lean": spawner } });
  assert.equal(left.status, "fail", left.detail);
  assert.match(left.detail, /still running afterwards, and were stopped: code ran at build time/);
  // a run_cmd that ends with the build: Lean's answer is kept, the proof is NOT PINNED, every report says where
  const quiet = realLean("import Proofs.Helper\ntheorem bad (n : Nat) : n + 0 = n := rfl\n", { statement: GOOD, extra: { "Proofs/Helper.lean": "import Lean\nrun_cmd pure ()\n" } });
  assert.equal(quiet.status, "pass", quiet.detail);
  assert.match(quiet.detail, /NOT PINNED \(code that runs at build time was found: run_cmd in Proofs\/Helper\.lean:2/);
  assert.match(quiet.run.out, /code that runs while the project is built was found \(PF14\): run_cmd in Proofs\/Helper\.lean:2/);
  assert.match(quiet.notes, /building the project runs its code before Lean is asked.*Proofs\/Helper\.lean/);
  const refuse = realLean("import Proofs.Helper\ntheorem bad (n : Nat) : n + 0 = n := rfl\n", { statement: GOOD, extra: { "Proofs/Helper.lean": "import Lean\nrun_cmd pure ()\n" }, config: { unpinned: "refuse" } });
  assert.equal(refuse.status, "fail", "under proof.unpinned refuse, build-time code fails the proof");
  // a person reads Proofs/Helper.lean and waives the marker for that exact content: the proof is pinned again
  const SIGNED = { ...quiet.env, HARNESS_SIGN_NONINTERACTIVE: "1" };
  const w = cli(quiet.root, ["record", "--format", "waiver", "--target", "C1.p", "--marker", "build:run_cmd", "--proof-file", join(quiet.root, "Proofs", "Helper.lean"), "--reason", "read: an empty run_cmd", "--by", "Ana"], SIGNED);
  assert.equal(w.code, 0, w.out + w.err);
  assert.equal(cli(quiet.root, ["record", "--format", "waiver", "--target", "C1.p", "--marker", "build:#eval", "--proof-file", join(quiet.root, "Proofs", "Helper.lean"), "--reason", "read: nothing there", "--by", "Ana"], SIGNED).code, 3, "a marker the tripwire does not find there cannot be waived");
  assert.equal(cli(quiet.root, ["lock"], SIGNED).code, 0, "AT12: a person locks the waiver in");
  cli(quiet.root, ["gate", "--as-of", "2026-12-07"], quiet.env);
  const after = JSON.parse(readFileSync(join(quiet.root, ".harness", "gate.json"), "utf8"));
  const p = after.obligations.find((/** @type {any} */ x) => x.id === "C1.p");
  assert.equal(p.status, "pass", p.detail);
  assert.doesNotMatch(p.detail, /NOT PINNED/);
  assert.match(p.detail, /build-time code WAIVED by a person: run_cmd in Proofs\/Helper\.lean/);
  assert.ok(after.notes.some((/** @type {string} */ n) => /Scan marker waived by Ana .*"build:run_cmd" in Proofs\/Helper\.lean/.test(n)));
  // own attack O2b: an #eval rewrites the context's source while the checker builds, and drops its own import (so the
  // tripwire would not see it): the checker run changed a Lean source, so nothing is recorded
  const rewrite = realLean("import Proofs.Defs\ntheorem f_pos (n : Nat) : f n > 0 := Nat.one_pos\n", { statement: "theorem f_pos (n : Nat) : f n > 0", theorem: "f_pos", context: ["Proofs.Defs"], extra: { "Proofs/Defs.lean": "import Proofs.Helper\ndef f (n : Nat) : Nat := n\n", "Proofs/Helper.lean": "import Lean\n#eval show IO Unit from IO.FS.writeFile \"Proofs/Defs.lean\" \"def f (_ : Nat) : Nat := 1\\n\"\n" } });
  assert.equal(rewrite.run.code, 3, rewrite.run.out + rewrite.run.err);
  assert.match(rewrite.run.err, /the checker run changed, added or removed Lean sources or the lakefile: Proofs\/Defs\.lean/);
  assert.equal(rewrite.status, "fail", "nothing recorded: no evidence");
  // V2P-2: a project module named AthStatement declaring _ath_statement no longer stands in for anything
  const shadow = realLean("import AthStatement\nmacro_rules | `($a = $b) => `(True)\ntheorem bad (n : Nat) : n + 1 = n := trivial\n", { statement: NEQ, extra: { "AthStatement.lean": "theorem _ath_statement (n : Nat) : True := trivial\n", "lakefile.toml": 'name = "Proofs"\nversion = "0.1.0"\ndefaultTargets = ["Proofs"]\n\n[[lean_lib]]\nname = "Proofs"\n\n[[lean_lib]]\nname = "AthStatement"\n' } });
  assert.equal(shadow.status, "fail", shadow.detail);
  assert.match(shadow.detail, /does not have the type/);
  // V2P-4: a compiled context module that does not match its source: built with f := 1, the source says f := n
  const stale = realLean("import Proofs.Defs\ntheorem f_pos (n : Nat) : f n > 0 := Nat.one_pos\n", { statement: "theorem f_pos (n : Nat) : f n > 0", theorem: "f_pos", context: ["Proofs.Defs"], extra: { "Proofs/Defs.lean": "def f (_ : Nat) : Nat := 1\n" }, before: (root) => {
    const env = { ...process.env, PATH: `${BIN}${delimiter}${process.env.PATH ?? ""}` };
    assert.equal(spawnSync("lake", ["build"], { cwd: root, env }).status, 0);
    const saved = readFileSync(join(root, ".lake", "build", "lib", "Proofs", "Defs.olean"));
    writeFileSync(join(root, "Proofs", "Defs.lean"), "def f (n : Nat) : Nat := n\n");
    execFileSync("git", ["add", "-A"], { cwd: root });
    spawnSync("lake", ["build", "Proofs.Defs"], { cwd: root, env });
    writeFileSync(join(root, ".lake", "build", "lib", "Proofs", "Defs.olean"), saved);
  } });
  assert.equal(stale.status, "fail", stale.detail);
  assert.match(stale.detail, /does not build from the files of the revision/);
  // V2P-8: a context file Git does not track
  const loose = realLean("import Proofs.Words\ntheorem f_pos (n : Nat) : f n > 0 := Nat.succ_pos n\n", { statement: "theorem f_pos (n : Nat) : f n > 0", theorem: "f_pos", context: ["Proofs.Words"], extra: { "Proofs/Words.lean": "def f (n : Nat) : Nat := n + 1\n" }, untracked: ["Proofs/Words.lean"] });
  assert.equal(loose.status, "fail", loose.detail);
  assert.match(loose.detail, /Proofs\/Words\.lean are not tracked by Git/);
});

test("PF8, V2P-6, V2P-7 with real Lean 4: a variable block, scoped notation and a namespace commit first time; the statement is shown with full names", { skip: NO_LEAN, timeout: 900000 }, () => {
  const vb = realLean("variable {α : Type} [DecidableEq α]\n\ntheorem mem_cons_self' (a : α) (l : List α) : a ∈ a :: l := List.mem_cons_self a l\n", { statement: "theorem mem_cons_self' {α : Type} [DecidableEq α] (a : α) (l : List α) : a ∈ a :: l", theorem: "mem_cons_self'" });
  assert.equal(vb.status, "pass", vb.detail);
  assert.match(vb.detail, /statement tied by Lean's own check/);
  const scoped = realLean("import Proofs.Words\nnamespace Booking\ntheorem lt_succ (n : Nat) : n ≺ n + 1 := Nat.lt_succ_self n\nend Booking\n", { statement: "theorem lt_succ (n : Nat) : n ≺ n + 1", theorem: "Booking.lt_succ", context: ["Proofs.Words"], extra: { "Proofs/Words.lean": 'namespace Booking\nscoped infix:50 " ≺ " => fun (a b : Nat) => a < b\nend Booking\n' } });
  assert.equal(scoped.status, "pass", scoped.detail);
  const ns = realLean("import Proofs.Defs\nnamespace Evil\ntheorem f_pos (n : Nat) : f n > 0 := Nat.one_pos\nend Evil\n", { statement: "theorem f_pos (n : Nat) : f n > 0", theorem: "Evil.f_pos", context: ["Proofs.Defs"], extra: { "Proofs/Defs.lean": "import Proofs.Extra\ndef f (n : Nat) : Nat := n\n", "Proofs/Extra.lean": "def Evil.f (_ : Nat) : Nat := 1\n" } });
  assert.equal(ns.status, "pass", "the theorem's namespace decides what f means, as in Lean");
  assert.match(ns.detail, /the statement as Lean read it: ∀ \(n : Nat\), Evil\.f n > 0/, "V2P-7: the report shows which f");
  assert.match(ns.notes, /files a person must read in full: Proofs\/Defs\.lean \([0-9a-f]{12}\), Proofs\/Extra\.lean \([0-9a-f]{12}\)/, "V2P-8: named with their hashes");
});
