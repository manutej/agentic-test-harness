// @ts-check
// PF8: for Lean 4 the harness asks Lean itself what the theorem means (fix round E1: VP-1, VP-3, VP-4).
// Source-only tests run everywhere. The end-to-end test needs Lean 4 and Lake: it finds `lake` in the folder named by
// ATH_LEAN_BIN, or on PATH, and is skipped, saying so, when there is none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { HERE, REV, baseContract, cli, gateInput, greenLedger, lenient, signed, tmp, writeContract } from "./helpers.mjs";
import { decide, judgeProof } from "../skills/test-harness/scripts/lib/gate.mjs";
import { readPin, statementModule } from "../skills/test-harness/scripts/lib/leanpin.mjs";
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
  return { engine: "lean4", via: "run", command: ["lake", "env", "lean", "Proofs/Basic.lean"], statement_sha256: statementHash(GOOD), statement_found: true, scanned: 40, forbidden: [], files: [{ path: "Proofs/Basic.lean", sha256: "a", found: [] }], scan_list_sha256: scanListHash("lean4"), pin: { ok: true, why: "", theorem: "bad", module: "Proofs.Basic", context: [], axioms: ["propext"], replayed: 1, context_files: [], ...pin }, ...more };
}
/** @param {any} c @param {Record<string, unknown>} p @param {any} [config] */
const judge = (c, p, config = lenient()) => judgeProof(c.claims[0].obligations[3], p, config, ENGINES, () => false, { "Proofs/Basic.lean": "a", "Proofs/Defs.lean": "new" });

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

test("PF8: the statement module imports the context only and declares the statement in the theorem's namespace; the result line must appear exactly once", () => {
  assert.deepEqual(statementModule("theorem no_overlap (s : Schedule) : ok s", "Booking.no_overlap", ["Booking.Defs"]), { text: "import Booking.Defs\ntheorem Booking._ath_statement (s : Schedule) : ok s := sorry\n" });
  assert.deepEqual(statementModule(BAD, "bad", []), { text: "theorem _ath_statement (n : Nat) : n + 1 = n := sorry\n" });
  assert.deepEqual(statementModule("theorem t.{u} (α : Sort u) : α = α", "t", []), { text: "theorem _ath_statement.{u} (α : Sort u) : α = α := sorry\n" });
  assert.ok("error" in statementModule("lemma x : True", "y", []));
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
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "lean"), `#!${process.execPath}\nprocess.exit(0)\n`);
  chmodSync(join(bin, "lean"), 0o755);
  mkdirSync(join(root, "Proofs"));
  writeFileSync(join(root, "Proofs", "Basic.lean"), `${GOOD} := by simp\n`);
  const r = cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", join(root, "Proofs", "Basic.lean"), "--", join(bin, "lean"), "Proofs/Basic.lean"], { PATH: bin });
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
 * @param {string} source @param {{ statement?: string, theorem?: string, context?: string[], extra?: Record<string, string> }} [o]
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
  const env = { PATH: `${BIN}${delimiter}${process.env.PATH ?? ""}` };
  const run = cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", join(root, "Proofs", "Basic.lean"), "--", "lake", "build"], env);
  const gate = cli(root, ["gate", "--as-of", "2026-12-07"], env);
  const report = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8"));
  return { run, code: gate.code, ...report.obligations.find((/** @type {any} */ x) => x.id === "C1.p") };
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
