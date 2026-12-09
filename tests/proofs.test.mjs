// @ts-check
// The proof lane: what counts as the statement being proved, and what the scan looks for. Fixtures under
// tests/fixtures/proofs/ (README there says which were run against a real checker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { commandReads, outputProves } from "../skills/test-harness/scripts/harness.mjs";
import { PREFIX, leanAxioms, tieStatement } from "../skills/test-harness/scripts/lib/proof.mjs";
import { ENGINES, checkerOf, reservedBy } from "../skills/test-harness/scripts/lib/taxonomy.mjs";
import { scanListHash, scanProof, statementInSources } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { HERE, REV, baseContract, cli, gateInput, greenLedger, lenient, signed, standIn, tmp, writeContract } from "./helpers.mjs";
import { decide } from "../skills/test-harness/scripts/lib/gate.mjs";
import { statementHash, validateContract } from "../skills/test-harness/scripts/lib/contract.mjs";

const SIGN = { HARNESS_SIGN_NONINTERACTIVE: "1" }; // a person-only act, replayed with the test switch

/** @param {string} name */
const proofFixture = (name) => readFileSync(join(HERE, "fixtures", "proofs", name), "utf8");
/** A source is accepted when its statement ties and its scan is clean. @param {string} engine @param {string} stmt @param {string[]} files */
const accepted = (engine, stmt, files) => statementInSources(stmt, files.map(proofFixture), engine) && files.every((f) => scanProof(engine, proofFixture(f)).length === 0);

const LEAN = "theorem add_zero' (n : Nat) : n + 0 = n";
const VERUS = "proof fn lemma_mul_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0,";

test("PF1: a Lean theorem of a weaker statement, or one Lean never checks, does not tie (each file passes real Lean 4.15)", () => {
  for (const f of ["escape-or-true", "escape-implies", "escape-include", "escape-instance-variable", "escape-variable-next-line", "escape-exit", "escape-exit-in-line", "escape-string", "escape-comment", "escape-quotation", "escape-nested-comment"]) {
    assert.equal(accepted("lean4", LEAN, [`lean/${f}.lean`]), false, f);
  }
});

test("PF1: a real Lean proof still ties: line breaks, an attribute, a doc comment, #exit after it, equations", () => {
  for (const f of ["real-linebreaks", "real-attribute-where", "real-match"]) {
    const stmt = f === "real-match" ? "theorem add_zero' : ∀ n : Nat, n + 0 = n" : LEAN;
    assert.equal(accepted("lean4", stmt, [`lean/${f}.lean`]), true, f);
  }
  assert.equal(statementInSources("theorem t : P", ["theorem t : P := by\n  simp"], "lean4"), true);
  assert.equal(statementInSources("theorem t : P", ["/- not closed\ntheorem t : P := by simp"], "lean4"), false, "an unterminated comment: nothing in the file counts");
});

test("PF1: a Verus item compiled out, outside verus!, or with more after the statement does not tie (from Verus's own source; not run)", () => {
  for (const f of ["escape-cfg-any", "escape-cfg-FALSE", "escape-cfg-false", "escape-cfg-not-all", "escape-cfg-attr-any-verifier-external-body", "escape-or-true", "escape-extra-ensures", "escape-outside-macro"]) {
    assert.equal(accepted("verus", VERUS, [`verus/${f}.rs`]), false, f);
  }
  assert.equal(accepted("verus", "pub fn max_u8(a: u8, b: u8) -> (r: u8) ensures r >= a, r >= b,", ["verus/escape-attribute-mode-unmarked.rs"]), false, "attribute mode: an unmarked item is not verified");
  assert.equal(accepted("verus", VERUS, ["verus/real-macro.rs"]), true);
  assert.equal(accepted("verus", "fn max_u8(a: u8, b: u8) -> (r: u8) ensures r >= a, r >= b,", ["verus/real-attribute-mode.rs"]), true);
});

test("PF1: a Kani function that is not a harness, a bodiless Dafny lemma and a TLA+ definition outside the module or extended do not tie (not run)", () => {
  assert.equal(accepted("kani", "fn check_parse_never_panics()", ["kani/escape-not-a-harness.rs"]), false);
  assert.equal(accepted("kani", "fn check_parse_never_panics()", ["kani/real-harness.rs"]), true, "#[cfg(kani)] is the documented way to hide harnesses from cargo build");
  const dafny = "lemma MaxIsUpper(a: int, b: int) ensures Max(a, b) >= a && Max(a, b) >= b";
  assert.equal(accepted("dafny", dafny, ["dafny/escape-bodyless.dfy"]), false);
  assert.equal(accepted("dafny", dafny, ["dafny/real-lemma.dfy"]), true);
  const tla = 'MutualExclusion == \\A p, q \\in Procs : (pc[p] = "cs" /\\ pc[q] = "cs") => p = q';
  assert.equal(statementInSources(tla, [proofFixture("tla/escape-after-end.tla")], "tla"), false, "SANY stops at ====");
  assert.equal(statementInSources(tla, [proofFixture("tla/escape-conjoined.tla")], "tla"), false, "the definition goes on");
  const tlaFiles = (/** @type {string[]} */ names) => names.map((n) => ({ path: n, text: proofFixture(`tla/${n}`) }));
  assert.equal(tieStatement("tla", tla, tlaFiles(["Mutex.tla", "Mutex.cfg"])).found, true, "a string inside the statement is part of it");
});

/**
 * A project whose contract has one proven obligation C1.p beside the base contract's, signed; optionally a Git repository.
 * Unless `strict`, its settings relax proof.require_run (PF8): these tests check the statement tie, the scan, the
 * files and the output rules, which are what guard a typed-in or unpinned proof; the default is tested on its own.
 * @param {{ engine?: string, statement?: string, git?: boolean, bounds?: string, strict?: boolean }} [o]
 */
function proofProject(o = {}) {
  const c = baseContract();
  const engine = o.engine ?? "lean4";
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine, subject: "code", statement: o.statement ?? LEAN, ...(o.bounds ? { bounds: o.bounds } : {}), ...(engine === "lean4" ? LEAN_NAMES : {}) } });
  const root = tmp();
  if (o.git) {
    for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "t@example.invalid"], ["config", "user.name", "t"]]) execFileSync("git", a, { cwd: root });
    writeFileSync(join(root, ".gitignore"), "build/\n");
  }
  writeContract(root, signed(c));
  if (!o.strict) relax(root);
  return root;
}
/** PF8: the Lean fields of LEAN's obligation. */
const LEAN_NAMES = { theorem: "add_zero'", module: "Proofs.A", context: [] };
/** PF8: a person relaxed proof.require_run (keeping any other proof settings). @param {string} root @param {Record<string, unknown>} [more] */
function relax(root, more = {}) {
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, require_run: false, ...more } }));
}
/** @param {string} root @param {string} name @param {string} text */
function putFile(root, name, text) { const f = join(root, name); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); return f; }
/** @param {string} root @returns {any} the gate's verdict on C1.p */
function gateOn(root) {
  const g = cli(root, ["gate", "--as-of", "2026-12-07"]);
  const report = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8"));
  return { ...report.obligations.find((/** @type {any} */ x) => x.id === "C1.p"), notes: report.notes.join("\n"), code: g.code };
}
const CLEAN = "theorem add_zero' (n : Nat) : n + 0 = n := by simp\n";
/**
 * PF9, PF16: a stand-in for a real checker, named like it, outside the repository and not a script (helpers.mjs,
 * standIn). It runs the given JavaScript with Node. Not a checker: tests of the real ones find them on PATH.
 * @param {string} name @param {string} js
 */
function fakeChecker(name, js) {
  return standIn(name, js);
}

test("PF2: a proof file outside the repository or ignored by Git is refused; one edited after recording fails the gate", () => {
  const root = proofProject({ git: true });
  const outside = putFile(tmp(), "Outside.lean", CLEAN);
  const r = cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", outside]);
  assert.equal(r.code, 3);
  assert.match(r.err, /outside the repository/);
  const ignored = putFile(root, "build/Clean.lean", CLEAN);
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", ignored]).code, 3, "ignored by Git");
  // outside Git the revision cannot move, so the gate reads the file again
  const plain = proofProject();
  const f = putFile(plain, "Proofs/A.lean", CLEAN);
  assert.equal(cli(plain, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", f]).code, 0);
  assert.equal(gateOn(plain).status, "pass");
  writeFileSync(f, "theorem add_zero' (n : Nat) : n + 0 = n := by sorry\n");
  const after = gateOn(plain);
  assert.equal(after.status, "fail");
  assert.match(after.detail, /changed or is gone since it was scanned/);
});

test("PF2: run --engine records a proof only when the command reads each proof file; a typed-in exit code is always listed as such", () => {
  const root = proofProject();
  const f = putFile(root, "Proofs/A.lean", CLEAN);
  const other = putFile(root, "Proofs/B.lean", "theorem b : True := trivial\n");
  const L = fakeChecker("lean", "process.exit(0)");
  const lean = L.path;
  const no = cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", f, "--", lean, other], L.env);
  assert.equal(no.code, 3, "the command reads another file");
  assert.match(no.err, /does not read/);
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", f, "--", "sh", "-c", "exit 0"]).code, 3, "sh -c names nothing");
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", f, "--", lean, "Proofs/A.lean"], L.env).code, 0);
  const ran = gateOn(root);
  assert.equal(ran.status, "pass");
  assert.match(ran.detail, /checker run by the harness/);
  assert.doesNotMatch(ran.notes, /Proof exit code typed in, not observed/);
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", f]).code, 0);
  const typed = gateOn(root);
  assert.match(typed.detail, /TYPED IN/);
  assert.match(typed.notes, /Proof exit code typed in, not observed: C1\.p/);
  // a failing checker run is a failing record, not a refusal
  const failing = fakeChecker("lean", "process.exit(1)");
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", f, "--", failing.path, "Proofs/A.lean"], failing.env).code, 0);
  assert.equal(gateOn(root).status, "fail");
});

test("PF2: a file reached only through the package the command builds counts, and only for lake build, cargo verus and cargo kani", () => {
  const root = proofProject();
  putFile(root, "lakefile.toml", 'name = "p"\n');
  const f = putFile(root, "Proofs/A.lean", CLEAN);
  assert.equal(commandReads(root, ["lake", "build"], "Proofs/A.lean"), "package");
  assert.equal(commandReads(root, ["lake", "env", "lean", "Proofs/A.lean"], "Proofs/A.lean"), "argument");
  assert.equal(commandReads(root, ["lake", "env", "lean", "Check.lean"], "Proofs/A.lean"), "", "lake env runs one file, not the package");
  assert.equal(commandReads(root, ["node", "-e", "0"], "Proofs/A.lean"), "", "any other program builds nothing");
  assert.equal(commandReads(root, ["lean", "--root=Proofs", "x"], "Proofs/A.lean"), "folder");
  putFile(root, "Proofs/inner/lakefile.lean", "");
  putFile(root, "Proofs/inner/C.lean", CLEAN);
  assert.equal(commandReads(root, ["lake", "build"], "Proofs/inner/C.lean"), "", "a nested package is not built by the outer one");
  putFile(root, "crate/Cargo.toml", "[package]\n");
  putFile(root, "crate/src/lib.rs", "");
  assert.equal(commandReads(root, ["cargo", "verus", "build", "--manifest-path", "crate/Cargo.toml"], "crate/src/lib.rs"), "package");
  assert.equal(commandReads(root, ["cargo", "build"], "crate/src/lib.rs"), "", "cargo build does not run the verifier");
  assert.ok(f);
});

test("EV6 (P-3): each engine's documented ways to skip the work are reported, with the next-nearest spellings", () => {
  for (const f of ["escape-ofReduceBool", "escape-trustCompiler", "escape-skipKernelTC", "escape-decide-native-config"]) assert.ok(scanProof("lean4", proofFixture(`lean/${f}.lean`)).length > 0, `${f} (passes real Lean 4.15; #print axioms shows it except skipKernelTC)`);
  for (const f of ["escape-verifier-paren-external", "escape-verus-verify-external", "escape-external-fn-specification", "escape-verifier-spaced-external", "escape-verifier-paren-external-body"]) assert.ok(scanProof("verus", proofFixture(`verus/${f}.rs`)).length > 0, f);
  for (const f of ["escape-any-where", "escape-stub", "escape-should-panic", "escape-stub-verified"]) assert.ok(scanProof("kani", proofFixture(`kani/${f}.rs`)).length > 0, f);
  for (const f of ["escape-only", "escape-only-with-reason", "escape-expect", "escape-bodyless-helper", "escape-axiom-attribute"]) assert.ok(scanProof("dafny", proofFixture(`dafny/${f}.dfy`)).length > 0, f);
  assert.deepEqual(scanProof("dafny", proofFixture("dafny/real-lemma.dfy")), [], "a lemma with a body and a function with a body");
  assert.deepEqual(scanProof("verus", proofFixture("verus/real-macro.rs")), []);
  assert.deepEqual(scanProof("kani", proofFixture("kani/real-harness.rs")), []);
  assert.deepEqual(scanProof("lean4", proofFixture("lean/real-linebreaks.lean")), []);
});

test("PF1 (P-3): a TLA+ invariant TLC is not told to check does not tie: no .cfg, commented out, or listed under another keyword", () => {
  const tla = 'MutualExclusion == \\A p, q \\in Procs : (pc[p] = "cs" /\\ pc[q] = "cs") => p = q';
  const files = (/** @type {string[]} */ names) => names.map((n) => ({ path: n, text: proofFixture(`tla/${n}`) }));
  assert.match(tieStatement("tla", tla, files(["Mutex.tla"])).why, /pass the \.cfg/);
  for (const cfg of ["escape-commented-out.cfg", "escape-block-commented.cfg", "escape-listed-elsewhere.cfg"]) assert.equal(tieStatement("tla", tla, files(["Mutex.tla", cfg])).found, false, cfg);
  assert.equal(tieStatement("tla", tla, files(["Mutex.tla", "Mutex.cfg"])).found, true);
});

test("PF3: where exit 0 does not mean proved (engine other, here z3 4.x for real), a pass needs the output and a whole line, or every line", () => {
  const smt = "(assert (not (>= (* x x) 0)))";
  const root = proofProject({ engine: "other", statement: smt });
  const src = putFile(root, "proofs/good.smt2", proofFixture("smt/good.smt2"));
  /** @param {string} name */
  const out = (name) => putFile(root, `proofs/${name}.out`, proofFixture(`smt/${name}.out`));
  const rec = (/** @type {string[]} */ more) => cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "other", "--exit-code", "0", "--proof-file", src, ...more]);
  const bare = rec([]);
  assert.equal(bare.code, 3, "z3 exits 0 for sat: an exit code alone is refused");
  assert.match(bare.err, /exit 0 does not mean proved/);
  assert.equal(rec(["--output-file", out("good")]).code, 3, "output without the line that says proved");
  assert.equal(rec(["--output-file", out("popped"), "--expect-all", "unsat"]).code, 0);
  assert.equal(gateOn(root).status, "fail", "the contract's assertion was popped: z3 printed sat");
  assert.equal(rec(["--output-file", out("two"), "--expect-all", "unsat"]).code, 0);
  assert.equal(gateOn(root).status, "fail", "unsat then sat: not every check-sat was unsat");
  writeFileSync(join(root, "proofs", "not.out"), "not unsat\n");
  assert.equal(rec(["--output-file", join(root, "proofs", "not.out"), "--expect", "unsat"]).code, 0);
  assert.equal(gateOn(root).status, "fail", "--expect is a whole line, not a piece of one");
  assert.equal(rec(["--output-file", out("good"), "--expect-all", "unsat"]).code, 0);
  assert.equal(gateOn(root).status, "pass");
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "other", "--proof-file", src, "--", process.execPath, "-e", "0", "proofs/good.smt2"]).code, 3, "run refuses before running");
  assert.equal(outputProves("unsat\nsat\n", "unsat", undefined), true, "one whole line: why SMT needs --expect-all");
  assert.equal(outputProves("", undefined, "unsat"), false, "no line at all proves nothing");
});

test("PF3: the gate fails a proof whose engine needs its output read when the record did not read it (an older or hand-made record)", () => {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "other", subject: "code", statement: "(assert false)" } });
  const proof = { engine: "other", via: "run", command: ["cvc5", "a.smt2"], checker_path: "/usr/bin/cvc5", statement_sha256: statementHash("(assert false)"), statement_found: true, scanned: 0, forbidden: [], files: [], scan_list_sha256: scanListHash("other") };
  /** @param {Record<string, unknown>} p */
  const status = (p) => decide(gateInput({ contract: signed(c), config: { ...lenient(), proof: { forbid: {}, other_checkers: ["cvc5"] } }, bodies: [...greenLedger(), { kind: "result", rev: REV, target: "C1.p", verdict: "pass", format: "proof", proof: p }] })).obligations.find((o) => o.id === "C1.p");
  assert.equal(status(proof)?.status, "fail");
  assert.match(status(proof)?.detail ?? "", /exit 0 does not mean proved/);
  assert.equal(status({ ...proof, output_checked: true })?.status, "pass");
});

test("V12 (P-5): a bounded engine (Kani, TLA+, Bend) needs its bound in the contract; an unbounded one does not", () => {
  /** @param {Record<string, unknown>} proof */
  const issues = (proof) => {
    const c = baseContract();
    c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof });
    return validateContract(c).filter((i) => i.law === "V12").map((i) => i.where);
  };
  assert.deepEqual(issues({ engine: "kani", subject: "code", statement: "fn check()" }), ["claims[0].obligations[3].proof.bounds"]);
  assert.equal(issues({ engine: "kani", subject: "code", statement: "fn check()", bounds: "none" }).length, 1, '"none" is not a bound');
  assert.equal(issues({ engine: "tla", subject: "model", statement: "Inv == TRUE", bridge: "C1.b", bounds: " " }).length, 1);
  assert.equal(issues({ engine: "bend", subject: "model", statement: "def check", bridge: "C1.b" }).length, 1);
  assert.deepEqual(issues({ engine: "kani", subject: "code", statement: "fn check()", bounds: "unwind 9" }), []);
  assert.deepEqual(issues({ engine: "lean4", subject: "code", statement: "theorem t : P" }), []);
});

test("CF2, PF4 (P-6): a marker list for an engine that does not exist is refused; a marker added after recording fails the gate until the proof is recorded again", () => {
  const root = proofProject();
  const cfg = (/** @type {any} */ forbid) => relax(root, { forbid });
  cfg({ lean: ["#exit"] });
  const typo = cli(root, ["check"]);
  assert.equal(typo.code, 3);
  assert.match(typo.err, /proof\.forbid\.lean: lean is not an engine/);
  cfg({});
  const f = putFile(root, "Proofs/A.lean", "theorem add_zero' (n : Nat) : n + 0 = n := by simp -- TODO tidy\n");
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", f]).code, 0);
  assert.equal(gateOn(root).status, "pass");
  cfg({ lean4: ["TODO"] });
  const after = gateOn(root);
  assert.equal(after.status, "fail", "scanned before the marker existed");
  assert.match(after.detail, /another marker list/);
  assert.match(after.notes, /extra proof markers lean4: TODO/, "the settings line prints the team's markers (W-5)");
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", f]).code, 0);
  assert.match(gateOn(root).detail, /^/);
  assert.equal(gateOn(root).status, "fail", "recorded again, the new marker is found");
});

test("PF5 (P-7): a word in a comment or inside a name is not a construct; sorry after a string holding -- and an unterminated comment are still caught", () => {
  for (const f of ["real-sorry-in-comment", "real-sorry-in-name", "real-axiom-in-comment", "real-unsafe-in-comment", "real-nested-comment"]) assert.deepEqual(scanProof("lean4", proofFixture(`lean/${f}.lean`)), [], `${f} (a real proof: real Lean 4.15 accepts it)`);
  assert.deepEqual(scanProof("dafny", proofFixture("dafny/real-assume-in-comment.dfy")), []);
  assert.deepEqual(scanProof("verus", proofFixture("verus/real-assume-in-comment.rs")), []);
  assert.deepEqual(scanProof("lean4", proofFixture("lean/escape-sorry-after-string-dashes.lean")), ["sorry"], "the -- inside the string opens no comment");
  assert.ok(scanProof("lean4", proofFixture("lean/escape-unterminated-comment.lean")).includes("sorry"), "an unterminated comment: the whole text is searched");
  assert.deepEqual(scanProof("lean4", "theorem t : P := by exact sorry"), ["sorry"]);
  assert.deepEqual(scanProof("lean4", "theorem t : P := by\n  sorry -- for now"), ["sorry"]);
  assert.deepEqual(scanProof("lean4", "-- fine\ntheorem t : P := by simp", ["fine"]), ["fine"], "the team's own markers are searched everywhere, comments too");
});

test("PF5 (P-7): a person can waive a marker in one exact file; the waiver is refused without a terminal, listed in every report, and ends when the file changes", () => {
  const root = proofProject();
  const f = putFile(root, "Proofs/A.lean", 'def note : String := "sorry, not sorry"\ntheorem add_zero\' (n : Nat) : n + 0 = n := by simp\n');
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", f]).code, 0);
  assert.equal(gateOn(root).status, "fail", "a marker inside a string is still reported");
  const waive = ["record", "--format", "waiver", "--target", "C1.p", "--marker", "sorry", "--proof-file", f, "--reason", "the word is in a string", "--by", "Ana"];
  const agent = cli(root, waive);
  assert.equal(agent.code, 3);
  assert.match(agent.err, /needs a person at a terminal/);
  assert.equal(cli(root, [...waive.slice(0, 5), "--marker", "admit", ...waive.slice(7)], { HARNESS_SIGN_NONINTERACTIVE: "1" }).code, 3, "a marker the scan did not find cannot be waived");
  assert.equal(cli(root, waive, { HARNESS_SIGN_NONINTERACTIVE: "1" }).code, 0);
  assert.equal(cli(root, ["lock"], { HARNESS_SIGN_NONINTERACTIVE: "1" }).code, 0, "AT12: a person locks the waiver in");
  const ok = gateOn(root);
  assert.equal(ok.status, "pass");
  assert.match(ok.detail, /1 marker\(s\) WAIVED/);
  assert.match(ok.notes, /Scan marker waived by Ana \(without a terminal: test switch\): C1\.p, "sorry" in Proofs\/A\.lean/);
  writeFileSync(f, 'def note : String := "sorry, not sorry"\ntheorem add_zero\' (n : Nat) : n + 0 = n := by exact sorry\n');
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", f]).code, 0);
  const changed = gateOn(root);
  assert.equal(changed.status, "fail", "the waiver was for the old content");
  assert.match(changed.notes, /Scan marker waived by Ana/, "and it is still listed");
});

test("PF6 (P-8): Lean's #print axioms output is read; an axiom from a file not passed (real lake build, exit 0) fails the proof", () => {
  assert.deepEqual(leanAxioms(LEAN, proofFixture("lean/imported-axiom.out")), { theorem: "add_zero'", list: ["cheat"], extra: ["cheat"], count: 1 });
  assert.deepEqual(leanAxioms(LEAN, proofFixture("lean/standard-axioms.out"))?.extra, []);
  assert.equal(leanAxioms(LEAN, "info: ././Proofs/Real.lean:2:0: 'Foo.add_zero'' depends on axioms: [sorryAx]", "Foo.add_zero'")?.extra[0], "sorryAx", "behind lake's prefix, in a namespace named by the contract's full name");
  // VP-3: the name matches exactly (no namespaced suffix), and a line the proof could have printed itself is counted
  assert.equal(leanAxioms(LEAN, "'Hack.add_zero'' does not depend on any axioms"), null, "Hack.add_zero' is another theorem");
  assert.equal(leanAxioms(LEAN, "'add_zero'' does not depend on any axioms\n'add_zero'' depends on axioms: [cheat]")?.count, 2);
  assert.equal(leanAxioms(LEAN, "'add_zero' does not depend on any axioms"), null, "another theorem's line");
  const root = proofProject();
  const main = putFile(root, "Proofs/Main.lean", proofFixture("lean/real-looking-main.lean"));
  assert.deepEqual(scanProof("lean4", proofFixture("lean/real-looking-main.lean")), [], "the scan of the file alone is clean: the axiom is elsewhere");
  const out = putFile(root, "main.out", proofFixture("lean/imported-axiom.out"));
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", main, "--axioms-file", out]).code, 0);
  const g = gateOn(root);
  assert.equal(g.status, "fail");
  assert.match(g.detail, /rests on cheat/);
  // run captures the output itself
  const printer = fakeChecker("lean", `process.stdout.write(${JSON.stringify(proofFixture("lean/standard-axioms.out"))})`);
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", main, "--", printer.path, "Proofs/Main.lean"], printer.env).code, 0);
  assert.match(gateOn(root).detail, /axioms propext/);
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", main]).code, 0);
  assert.match(gateOn(root).detail, /axioms NOT checked/, "without the output, the pass says so");
});

test("PF6 (P-8): a folder given as --proof-file stands for the engine's files in it, at any depth, that Git does not ignore", () => {
  const root = proofProject({ git: true });
  writeFileSync(join(root, ".gitignore"), ".lake/\n");
  putFile(root, "Proofs/A.lean", CLEAN);
  putFile(root, "Proofs/sub/B.lean", "theorem b : True := trivial\n");
  putFile(root, "Proofs/notes.txt", "sorry\n");
  putFile(root, "Proofs/.lake/packages/dep/Dep.lean", "theorem d : True := sorry\n");
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", join(root, "Proofs")]).code, 0);
  const rec = readFileSync(join(root, ".harness", "ledger.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).pop();
  assert.deepEqual(rec.proof.files.map((/** @type {any} */ f) => f.path), ["Proofs/A.lean", "Proofs/sub/B.lean"]);
  assert.deepEqual(rec.proof.forbidden, [], "the ignored dependency is not scanned");
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "other", "--exit-code", "1", "--proof-file", join(root, "Proofs")]).code, 3, "an engine with no extensions cannot take a folder");
});

test("PF3, V12 (P-9): a Bend check (real bend run-rs 0.2.38: exit 0 for Result: 1 and for Result: 0) counts only with its bound and its Result line", () => {
  const stmt = "def check(a, b):\n  return (a + b) == (b + a)";
  const noBound = proofProject({ engine: "bend", statement: stmt });
  assert.equal(cli(noBound, ["check"]).code, 3, "a Bend check without bounds is refused (V12)");
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "bend", subject: "model", statement: stmt, bridge: "C1.b", bounds: "a, b in 0..15" } });
  const root = tmp();
  writeContract(root, signed(c));
  relax(root);
  const src = putFile(root, "proofs/commutes.bend", proofFixture("bend/commutes.bend"));
  const rec = (/** @type {string} */ out) => cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "bend", "--exit-code", "0", "--proof-file", src, "--output-file", putFile(root, "bend.out", proofFixture(`bend/${out}.out`)), "--expect", "Result: 1"]);
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "bend", "--exit-code", "0", "--proof-file", src]).code, 3, "exit 0 alone is refused");
  assert.equal(rec("subtraction-commutes").code, 0);
  assert.equal(gateOn(root).status, "fail", "Result: 0, exit 0");
  assert.equal(rec("commutes").code, 0);
  const g = gateOn(root);
  assert.equal(g.status, "fail", "a model proof whose bridge has no evidence here");
  assert.match(g.detail, /bridge/);
});

test("PF3 (V2P-9): a Bend program that prints is flagged (IO): with IO/print it can write the success line itself (real bend run-c 0.2.38 prints only Result: 1 for a property that returns 0)", () => {
  const io = proofFixture("bend/io-prints-result.bend");
  assert.ok(scanProof("bend", io).includes("IO"), "IO/print and with IO");
  assert.deepEqual(scanProof("bend", proofFixture("bend/commutes.bend")), [], "a Bend check that prints nothing has no marker");
  assert.deepEqual(scanProof("bend", "def main():\n  return BIO/x(1)\n"), [], "a name that ends in IO is not IO");
  const stmt = "def check_b(a, b):\n  if (a - b) == (b - a):\n    return 1\n  else:\n    return 0";
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "bend", subject: "model", statement: stmt, bridge: "C1.b", bounds: "a, b in 3..1" } });
  const root = tmp();
  writeContract(root, signed(c));
  relax(root);
  const src = putFile(root, "proofs/io.bend", io);
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "bend", "--exit-code", "0", "--proof-file", src, "--output-file", putFile(root, "bend.out", proofFixture("bend/io-prints-result.out")), "--expect", "Result: 1"]).code, 0);
  const g = gateOn(root);
  assert.equal(g.status, "fail");
  assert.match(g.detail, /rests on IO/);
});

test("X16 (P-10): signing and MAP.md show what the signature locks for a proof: statement (cut and marked past 200 characters), engine, subject, bounds, bridge", () => {
  const long = `theorem long_one : ${"True ∧ ".repeat(40)}True`;
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "kani", subject: "code", statement: "fn check_parse_never_panics()", bounds: "unwind 9" } });
  c.claims[0].obligations.push({ id: "C1.q", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "model", statement: long, bridge: "C1.b", theorem: "Booking.long_one", module: "Proofs.Long", context: ["Proofs.Defs"], axioms: ["Classical.ofNonempty"] } });
  const root = tmp();
  writeContract(root, c);
  const sign = cli(root, ["sign", "--by", "Ana"], { HARNESS_SIGN_NONINTERACTIVE: "1" });
  assert.equal(sign.code, 0, sign.err);
  assert.match(sign.out, /statement: fn check_parse_never_panics\(\)/);
  assert.match(sign.out, /engine kani, about the code, bounds: unwind 9/);
  assert.match(sign.out, /engine lean4, about the model, bounds: \(none stated\), bridge: C1\.b/);
  assert.match(sign.out, /CUT: \d+ more characters/);
  assert.match(sign.out, /theorem Booking\.long_one in module Proofs\.Long, read with Proofs\.Defs; axioms accepted: Classical\.ofNonempty/, "PF8: what Lean is asked about is signed and shown");
  const map = cli(root, ["map"]);
  assert.match(map.out, /## Proofs: what the signature locks/);
  assert.match(map.out, /C1\.p\*\* engine kani, about the code, bounds: unwind 9\. statement: fn check_parse_never_panics\(\)/);
});

const ROCQ = { forbid: ["Admitted", "admit", "Axiom", "Parameter", "Conjecture", "Abort"], exit_means_proved: true, bounded: false, subjects: ["model"], extensions: [".v"], checkers: ["coqc"], expect: "Closed under the global context" };

test("CF3 (P-11): a team declares an engine in the settings, with no code change; it is checked, scanned, printed, and leaving it makes the contract invalid", () => {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "rocq", subject: "model", statement: "Theorem add_zero : forall n : nat, n + 0 = n.", bridge: "C1.b" } });
  const root = tmp();
  writeContract(root, signed(c));
  const cfg = (/** @type {any} */ engines) => writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { engines } }));
  assert.equal(cli(root, ["check"]).code, 3, "without the declaration, rocq is not an engine (V12)");
  cfg({ rocq: ROCQ });
  assert.equal(cli(root, ["check"]).code, 0, cli(root, ["check"]).err);
  const f = putFile(root, "Proofs/A.v", "Theorem add_zero : forall n : nat, n + 0 = n.\nProof. Admitted.\n");
  const out = putFile(root, "coqc.out", "Closed under the global context\n");
  assert.equal(cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "rocq", "--exit-code", "0", "--proof-file", f, "--output-file", out]).code, 0);
  const g = gateOn(root);
  assert.equal(g.status, "fail");
  assert.match(g.detail, /rests on Admitted/);
  assert.match(g.notes, /declared proof engines rocq \(markers Admitted, admit/);
  assert.match(g.notes, /Proof engine rocq: Declared in config\.json/);
  cfg({});
  assert.equal(cli(root, ["gate", "--as-of", "2026-12-07"]).code, 3, "the declaration removed: the signed contract names an unknown engine");
});

test("CF3 (P-11): a declaration cannot redefine a built-in engine, scan nothing, or leave out its success line when exit 0 does not mean proved", () => {
  const root = proofProject();
  /** @param {any} engines */
  const refused = (engines) => { writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { engines } })); const r = cli(root, ["check"]); return r.code === 3 ? r.err : ""; };
  assert.match(refused({ lean4: { ...ROCQ, forbid: [] } }), /built-in engine and cannot be redefined/);
  assert.match(refused({ smt: { ...ROCQ, forbid: ["(push"], exit_means_proved: false, expect_all: "unsat" } }), /built-in engine and cannot be redefined/, "PF11: smt is built in now");
  assert.match(refused({ yices: { ...ROCQ, forbid: [], exit_means_proved: false, expect_all: "unsat" } }), /looks for no marker/);
  assert.match(refused({ yices: { ...ROCQ, forbid: ["(assume"], exit_means_proved: false, expect: undefined } }), /name the line that does/);
  assert.match(refused({ cbmc: { ...ROCQ, patterns: [["bad", "("]] } }), /not a regular expression/);
  assert.match(refused({ isabelle: { forbid: ["sorry"] } }), /exit_means_proved must be true or false/);
  assert.match(refused({ isabelle: { ...ROCQ, trusted: true } }), /trusted is not a field/);
  assert.match(refused({ "Is Abelle": ROCQ }), /lower-case/);
  assert.equal(refused({ isabelle: { ...ROCQ, forbid: ["sorry", "oops", "axiomatization", "quick_and_dirty"] } }), "");
});

test("CF3 (P-11): a declared engine's success line is used by run and record, and a different one on the command line is refused", () => {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "solver", subject: "model", statement: "(assert (not (>= (* x x) 0)))", bridge: "C1.b" } });
  const root = tmp();
  writeContract(root, signed(c));
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { engines: { solver: { forbid: ["(push)"], exit_means_proved: false, expect_all: "unsat", bounded: false, subjects: ["model"], extensions: [".smt2"], checkers: ["solver"] } } } }));
  const src = putFile(root, "proofs/popped.smt2", proofFixture("smt/popped.smt2"));
  const z3 = fakeChecker("solver", `process.stdout.write(${JSON.stringify(proofFixture("smt/good.out"))})`);
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "solver", "--proof-file", src, "--expect-all", "sat", "--", z3.path, "proofs/popped.smt2"], z3.env).code, 3, "the settings fix the success line");
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "solver", "--proof-file", src, "--", z3.path, "proofs/popped.smt2"], z3.env).code, 0);
  assert.match(gateOn(root).detail, /rests on \(push\)/, "the team's marker caught the pushed scope");
});

test("V13 (P-12): a bridge must compare the code with the model (oracle specified, reference or relational); check warns about a Lean proof 'about the code'", () => {
  /** @param {string} oracle */
  const v13 = (oracle) => {
    const c = baseContract();
    c.claims[0].obligations[0].oracle = oracle;
    if (oracle === "recorded" || oracle === "judged") c.claims[0].obligations[0].approved_by = "Ana";
    c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "model", statement: "theorem t : P", bridge: "C1.a", theorem: "t", module: "T", context: [] } });
    return validateContract(c).filter((i) => i.law === "V13").length;
  };
  for (const o of ["implicit", "recorded", "judged"]) assert.equal(v13(o), 1, o);
  for (const o of ["specified", "reference", "relational"]) assert.equal(v13(o), 0, o);
  const root = proofProject();
  assert.match(cli(root, ["check"]).out, /WARNING: C1\.p is a lean4 proof "about the code"/);
});

test("PF7 (P-13): the statement and the source are compared in Unicode NFC (Rust normalizes identifiers to NFC); on a miss record names the nearest line", () => {
  const nfc = "proof fn lemma_café_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0,";
  assert.notEqual(proofFixture("verus/real-nfd-name.rs").includes(nfc), true, "the file is written decomposed (NFD)");
  assert.equal(accepted("verus", nfc, ["verus/real-nfd-name.rs"]), true, "not run: no Verus binary");
  const root = proofProject();
  const f = putFile(root, "Proofs/A.lean", "theorem add_zero' (n : Nat) : n+0 = n := by simp\n");
  const r = cli(root, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", f]);
  assert.match(r.out, /Nearest line: Proofs\/A\.lean:1: theorem add_zero' \(n : Nat\) : n\+0 = n := by simp/);
});

test("PF9 (VP-2): run --engine starts only the engine's own checker, or nothing runs and nothing is recorded; the gate prints the command and checks it again", () => {
  const root = proofProject();
  const f = putFile(root, "Proofs/A.lean", "theorem add_zero' (n : Nat) : n + 0 = n := rfl\n");
  const ledger = join(root, ".harness", "ledger.jsonl");
  const recorded = () => (existsSync(ledger) ? readFileSync(ledger, "utf8") : "").includes('"C1.p"');
  for (const argv of [["true", "Proofs/A.lean"], ["echo", "lean", "Proofs/A.lean"], ["lake", "env", "true", "Proofs/A.lean"], [process.execPath, "-e", "0", "Proofs/A.lean"]]) {
    const r = cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", f, "--", ...argv]);
    assert.equal(r.code, 3, argv.join(" "));
    assert.match(r.err, /does not start a checker of engine lean4/);
    assert.match(r.err, /Nothing was run or recorded/);
  }
  const L = fakeChecker("lean", "process.exit(0)");
  const lean = L.path;
  for (const opt of ["--run", "--plugin=x.so", "--load-dynlib=x.so", "-Ddebug.skipKernelTC=true"]) assert.match(cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", f, "--", lean, opt, "Proofs/A.lean"], L.env).err, /runs or loads something other than the proof/, opt);
  assert.equal(recorded(), false, "nothing was recorded");
  assert.equal(checkerOf(ENGINES.lean4.checkers, ["/usr/local/bin/lean", "A.lean"]), "lean", "the program is compared by its file name");
  assert.equal(checkerOf(ENGINES.lean4.checkers, ["lake", "env", "lean", "A.lean"]), "lake env lean");
  assert.equal(checkerOf(ENGINES.tla.checkers, ["java", "-cp", "tla2tools.jar", "tlc2.TLC", "M"]), "java -cp … tlc2.TLC", "… is one word");
  assert.equal(checkerOf(ENGINES.tla.checkers, ["java", "-cp", "a.jar", "-Dx", "tlc2.TLC"]), "");
  // engine other runs only what the settings name, never a built-in engine's checker
  assert.match(reservedBy("lake"), /lean4/);
  assert.equal(reservedBy("coqc"), "");
  const cfg = (/** @type {any} */ proof) => { writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof })); return cli(root, ["check"]); };
  assert.match(cfg({ forbid: {}, other_checkers: ["lean"] }).err, /checker of the built-in engine lean4/);
  assert.match(cfg({ forbid: {}, other_checkers: [] }).err, /must list the checker programs/);
  assert.match(cfg({ forbid: {}, engines: { rocq: { ...ROCQ, checkers: undefined } } }).err, /rocq\.checkers must list/);
  // the gate prints the command, and fails a run record whose command is not a checker under the settings in force
  cfg({ forbid: {}, require_run: false });
  assert.equal(cli(root, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", f, "--", lean, "Proofs/A.lean"], L.env).code, 0);
  const g = gateOn(root);
  const esc = (/** @type {string} */ x) => x.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  // PF16: the command as typed, then the program it started by its real path, and the version line it printed
  assert.match(g.detail, new RegExp(`checker run by the harness \\(\`${esc(lean)} Proofs/A\\.lean\`; program ${esc(realpathSync(process.execPath))}, "${esc(process.version)}"\\)`));
  const lines = readFileSync(ledger, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const p = lines[lines.length - 1].proof;
  const c = signed(JSON.parse(readFileSync(join(root, ".harness", "contract.json"), "utf8")));
  /** @param {unknown} command */
  const gate = (command) => decide(gateInput({ contract: c, bodies: [...greenLedger(), { kind: "result", rev: REV, target: "C1.p", verdict: "pass", format: "proof", proof: { ...p, files: [], command } }] })).obligations.find((o) => o.id === "C1.p");
  assert.match(gate(["true", "Proofs/A.lean"])?.detail ?? "", /is not a checker of lean4/);
  assert.match(gate(undefined)?.detail ?? "", /does not say which command ran/);
});

test("PF16 (V2P-5, V2P-10): the checker is found by its real path: one inside the repository, a script for a built-in engine, or a built-in checker under another name is refused before it runs", () => {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "smt", subject: "model", statement: "(assert (not (< (* x x) 0)))", bridge: "C1.b" } });
  const root = tmp();
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  writeContract(root, signed(c));
  const src = putFile(root, "proofs/bad.smt2", "(declare-const x Int)\n(assert (not (< (* x x) 0)))\n(check-sat)\n");
  const ledger = join(root, ".harness", "ledger.jsonl");
  const recorded = () => (existsSync(ledger) ? readFileSync(ledger, "utf8") : "").includes('"C1.p"');
  // the second verification's S_allow: a script named z3 in the repository that prints unsat
  for (const f of ["z3", "bin/z3"]) { putFile(root, f, "#!/bin/sh\necho unsat\n"); chmodSync(join(root, f), 0o755); }
  for (const prog of ["./z3", "bin/z3", join(root, "z3")]) {
    const r = cli(root, ["run", "--target", "C1.p", "--engine", "smt", "--proof-file", src, "--", prog, "proofs/bad.smt2"]);
    assert.equal(r.code, 3, prog);
    assert.match(r.err, /inside the repository: a program the project ships could print anything/, prog);
  }
  // the same script outside the repository, found on PATH: a script is never a built-in engine's checker
  const outside = tmp();
  writeFileSync(join(outside, "z3"), "#!/bin/sh\necho unsat\n");
  chmodSync(join(outside, "z3"), 0o755);
  const s = cli(root, ["run", "--target", "C1.p", "--engine", "smt", "--proof-file", src, "--", "z3", "proofs/bad.smt2"], { PATH: `${outside}:${process.env.PATH ?? ""}` });
  assert.equal(s.code, 3);
  assert.match(s.err, /a script: a script is never the checker of the built-in engine smt/);
  assert.equal(recorded(), false, "nothing was run or recorded");
  // engine other: a link named mysolver to the program z3 resolves to (V2P-10)
  const z3 = standIn("z3", "process.stdout.write('unsat\\n')");
  const my = join(z3.bin, "mysolver");
  symlinkSync(z3.path, my);
  const o = baseContract();
  o.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "other", subject: "model", statement: "(assert (not (< (* x x) 0)))", bridge: "C1.b" } });
  writeContract(root, signed(o));
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, other_checkers: ["mysolver"] } }));
  const m = cli(root, ["run", "--target", "C1.p", "--engine", "other", "--proof-file", src, "--expect-all", "unsat", "--", "mysolver", "proofs/bad.smt2"], z3.env);
  assert.equal(m.code, 3, m.out + m.err);
  assert.match(m.err, /which is z3, the checker of the built-in engine smt.*under other its rules would be skipped/);
  assert.equal(recorded(), false);
});

test("PF10 (D4): a proof no checker was asked about passes only as accepted by the checker, NOT PINNED, named in every report with the files a person must read; proof.unpinned refuse fails it", () => {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "verus", subject: "code", statement: "fn f()" } });
  const p = { engine: "verus", via: "run", command: ["verus", "src/lib.rs"], checker_path: "/opt/verus/verus", checker_version: "Verus 0.1", statement_sha256: statementHash("fn f()"), statement_found: true, scanned: 5, forbidden: [], files: [{ path: "src/lib.rs", sha256: "a", found: [] }], scan_list_sha256: scanListHash("verus") };
  /** @param {any} config */
  const gate = (config) => decide(gateInput({ contract: signed(c), config, bodies: [...greenLedger(), { kind: "result", rev: REV, target: "C1.p", verdict: "pass", format: "proof", proof: p }] }));
  const listed = gate(lenient());
  assert.match(listed.obligations.find((o) => o.id === "C1.p")?.detail ?? "", /accepted by the checker, NOT PINNED: it rests on a person reading src\/lib\.rs/);
  assert.ok(listed.notes.some((n) => /^C1\.p \(verus\): NOT PINNED\..*the proof file\(s\) src\/lib\.rs in full/.test(n)));
  assert.ok(listed.notes.some((n) => /proofs not pinned listed \(proof\.unpinned\)/.test(n)));
  const refused = gate({ ...lenient(), proof: { forbid: {}, unpinned: "refuse" } });
  assert.equal(refused.decision, "reject");
  assert.match(refused.obligations.find((o) => o.id === "C1.p")?.detail ?? "", /not pinned.*proof\.unpinned is "refuse"/);
  const root = proofProject();
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, unpinned: "maybe" } }));
  assert.match(cli(root, ["check"]).err, /proof\.unpinned must be "list" or "refuse"/);
});

test("PF12 (VP-8): a declared engine has a minimum strength (a plain marker, a whole success line, its own checker, not a launcher); its definition is printed, and changing it shows against the lock", () => {
  const root = proofProject();
  /** @param {any} engines */
  const refused = (engines) => { writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, engines } })); const r = cli(root, ["check"]); return r.code === 3 ? r.err : ""; };
  // the verification's p/cfg1: a marker that never matches, exit 0 means proved, any program
  assert.match(refused({ rocq: { forbid: ["~~never~~"], patterns: [["x", "(?!)"]], exit_means_proved: true, bounded: false, subjects: ["model"], extensions: [".v"], checkers: ["true"] } }), /name the whole line the checker prints[\s\S]*"true" starts true/);
  assert.match(refused({ rocq: { ...ROCQ, forbid: [], patterns: [["admitted", "Admitted"]] } }), /forbid must hold at least one plain marker/);
  for (const launcher of ["sh -c", "bash", "node", "python3", "env coqc", "echo"]) assert.match(refused({ rocq: { ...ROCQ, checkers: [launcher] } }), /runs or prints whatever it is given/, launcher);
  assert.equal(refused({ rocq: ROCQ }), "");
  // printed whole in every report, and a change after the lock is named
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "rocq", subject: "model", statement: "Theorem t : True.", bridge: "C1.b" } });
  const r2 = tmp();
  writeContract(r2, signed(c));
  writeFileSync(join(r2, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, engines: { rocq: ROCQ } } }));
  assert.equal(cli(r2, ["lock"], SIGN).code, 0);
  cli(r2, ["gate", "--as-of", "2026-12-07"]);
  assert.match(readFileSync(join(r2, ".harness", "GATE.md"), "utf8"), /declared proof engines rocq \(markers Admitted, admit, Axiom, Parameter, Conjecture, Abort; exit 0 means proved: yes; success line "Closed under the global context"; bounded: no; subjects model; files \.v; checkers coqc\)/);
  writeFileSync(join(r2, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, engines: { rocq: { ...ROCQ, forbid: ["Admitted"] } } } }));
  const drift = cli(r2, ["lock", "--check"]);
  assert.notEqual(drift.code, 0);
  assert.match(drift.out + drift.err, /config\.proof\.engines\.rocq\.forbid/);
  cli(r2, ["gate", "--as-of", "2026-12-07"]);
  assert.match(readFileSync(join(r2, ".harness", "GATE.md"), "utf8"), /gate settings \(config\.json\) changed since the last `harness lock`: config\.proof\.engines\.rocq\.forbid/);
});

test("EV6 (VP-7): a Rust alias of assume or admit (use kani::assume as precondition; use builtin::admit as done) is reported for Kani and Verus (not run: no Kani or Verus binary)", () => {
  assert.ok(scanProof("kani", proofFixture("kani/escape-alias-assume.rs")).includes("assume"));
  assert.ok(scanProof("verus", proofFixture("verus/escape-alias-admit.rs")).includes("admit"));
  assert.ok(scanProof("verus", proofFixture("verus/escape-assume-macro.rs")).includes("assume"));
  assert.ok(scanProof("verus", proofFixture("verus/escape-assume-raw-ident.rs")).includes("assume"));
  assert.deepEqual(scanProof("verus", proofFixture("verus/real-macro.rs")), [], "a real proof is still clean");
  assert.deepEqual(scanProof("kani", proofFixture("kani/real-harness.rs")), []);
  assert.deepEqual(scanProof("verus", "proof fn f() ensures true { } // we assume nothing"), [], "a word in a comment is not a construct");
  assert.deepEqual(scanProof("verus", "fn f() { let assumed = admitted(); }"), [], "a longer name is not the word");
});

test("PF1 (VP-10): something other than an attribute or a modifier before the statement on its line does not tie (open ... in, a namespace's other name)", () => {
  assert.equal(statementInSources("theorem f_pos (n : Nat) : f n > 0", ["open Hack in theorem f_pos (n : Nat) : f n > 0 := by decide\n"], "lean4"), false);
  assert.equal(statementInSources("fn check()", ["#[kani::proof] let x = 1; fn check() {}\n"], "kani"), false);
  assert.equal(statementInSources("theorem f_pos (n : Nat) : f n > 0", ["@[simp] private theorem f_pos (n : Nat) : f n > 0 := by decide\n"], "lean4"), true, "attributes and modifiers may stand before it");
});

test("PF1 (VP-13): a Bend statement is the property's function, which main reaches through calls; main itself, or a function main never calls, does not tie (real bend run-rs prints Result: 1 for the file that checks nothing)", () => {
  const files = (/** @type {string} */ f) => [{ path: f, text: proofFixture(`bend/${f}`) }];
  assert.match(tieStatement("bend", "def main():", files("escape-main-checks-nothing.bend")).why, /not main/);
  assert.equal(tieStatement("bend", "def check(a, b):\n  return (a + b) == (b + a)", files("commutes.bend")).found, true, "main -> all_a -> all_b -> check");
  const unreached = [{ path: "u.bend", text: "def check(a, b):\n  return 1\n\ndef main():\n  # check(1, 2) is only a comment\n  return 1\n" }];
  assert.match(tieStatement("bend", "def check(a, b):", unreached).why, /main never calls check/);
});

test("PF1 (VB-9): the declaration prefixes take time linear in the line: 200 attributes before a non-matching word answer within 50 ms", () => {
  for (const [syntax, unit] of /** @type {Array<[string, string]>} */ ([["rust", "#[a] "], ["rust", "#[a]] "], ["lean", "@[a] "], ["dafny", "{:a} "], ["rust", "pub(crate) "]])) {
    const line = unit.repeat(200) + "x";
    const t = process.hrtime.bigint();
    const hit = /** @type {Record<string, RegExp>} */ (PREFIX)[syntax].test(line);
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    assert.equal(hit, false);
    assert.ok(ms < 50, `${syntax} with 200 x ${JSON.stringify(unit)} took ${ms.toFixed(1)} ms`);
  }
  // what a prefix must still accept: several attributes, and one holding a bracketed type
  assert.equal(PREFIX.rust.test("#[kani::proof] #[kani::unwind(3)] "), true);
  assert.equal(PREFIX.rust.test("#[verifier::external_body] pub(crate) "), true);
  assert.equal(PREFIX.rust.test("#[ensures(|r: [u8; 4]| true)] "), true);
});
