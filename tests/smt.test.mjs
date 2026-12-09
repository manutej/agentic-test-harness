// @ts-check
// PF11 (fix round E1: VP-5, VP-9): SMT-LIB is a built-in engine. One (check-sat), the solver's whole output is the one
// line `unsat`, and the commands that print or drop assertions are markers. Source-only tests run everywhere; the
// real-z3 test finds z3 in the folder named by ATH_Z3, or on PATH, and is skipped, saying so, when there is none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { HERE, baseContract, cli, signed, tmp, writeContract } from "./helpers.mjs";
import { outputProves } from "../skills/test-harness/scripts/harness.mjs";
import { smtChecks, tieStatement } from "../skills/test-harness/scripts/lib/proof.mjs";
import { scanProof } from "../skills/test-harness/scripts/lib/ledger.mjs";

const TRUE_CLAIM = "(assert (not (>= (* x x) 0)))";
const FALSE_CLAIM = "(assert (not (< (* x x) 0)))";
/** @param {string} name */
const smt = (name) => readFileSync(join(HERE, "fixtures", "proofs", "smt", name), "utf8");
/** A project with a signed smt proof C1.p about a model, bridged by C1.a, which has passed. @param {string} statement */
function smtProject(statement) {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "smt", subject: "model", statement, bridge: "C1.a" } });
  const root = tmp();
  writeContract(root, signed(c));
  cli(root, ["run", "--target", "C1.a", "--", process.execPath, "-e", "0"]);
  return root;
}
/** @param {string} root */
function verdict(root) {
  cli(root, ["gate", "--as-of", "2026-12-07"]);
  return JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8")).obligations.find((/** @type {any} */ x) => x.id === "C1.p");
}

test("PF11 (VP-5): SMT-LIB is read with its own comment rules; every verification file that prints unsat without proving the claim is caught by a marker or by the count of (check-sat)", () => {
  assert.equal(smtChecks([{ text: "; (check-sat)\n(echo \"(check-sat)\")\n(check-sat)\n" }]), 1, "a comment and a string are not commands");
  assert.equal(smtChecks([{ text: "(assert |a ; b|)\n( check-sat )" }]), 1, "a quoted symbol may hold ;");
  assert.equal(smtChecks([{ text: "(echo \"unterminated)" }]), null);
  assert.deepEqual(scanProof("smt", smt("good.smt2")), []);
  assert.equal(smtChecks([{ text: smt("good.smt2") }]), 1);
  /** @type {Array<[string, string, string]>} file, what catches it */
  const caught = [["G01_timeout_unknown.smt2", TRUE_CLAIM, "output"], ["G02_echo_unsat.smt2", TRUE_CLAIM, "(echo"], ["G03_no_checksat.smt2", TRUE_CLAIM, "checks"], ["G04_contradiction.smt2", TRUE_CLAIM, "(assert false)"], ["G05_unsat_plus_echo.smt2", FALSE_CLAIM, "(echo"], ["G06_sat_vs_unsat_echo.smt2", TRUE_CLAIM, "(echo"], ["G07_false_first.smt2", FALSE_CLAIM, "(assert false)"], ["V2P11_named_false.smt2", FALSE_CLAIM, "(assert false)"]];
  for (const [f, stmt, by] of caught) {
    const text = smt(`vp/${f}`);
    assert.equal(tieStatement("smt", stmt, [{ path: f, text }]).found, true, `${f} ties`);
    if (by === "checks") assert.equal(smtChecks([{ text }]), 0, f);
    else if (by !== "output") assert.ok(scanProof("smt", text).includes(by), `${f}: ${by}`);
  }
  // V2P-11: an annotated false, (! false :named h), is still false; a name that starts with false is not
  for (const t of ["(assert (! false :named h))", "( assert (! (! false :named a) :named b) )", "(assert false)"]) assert.ok(scanProof("smt", t).includes("(assert false)"), t);
  for (const t of ["(assert false_x)", "(assert (not false))", "(assert false-ish)"]) assert.equal(scanProof("smt", t).includes("(assert false)"), false, t);
  assert.ok(scanProof("smt", "(push 1)\n(assert x)\n(pop 1)").includes("(push"));
  assert.ok(scanProof("smt", "(set-option :print-success true)").includes("(set-option that changes output"));
  // VP-9: the whole output is the one verdict line
  assert.equal(outputProves("unsat\nsat\n", undefined, "unsat", true), false);
  assert.equal(outputProves("unsat\nunsat\n", undefined, "unsat", true), false, "a second line is not the verdict on the one check");
  assert.equal(outputProves("unsat\n", undefined, "unsat", true), true);
});

test("PF11 (VP-5, VP-9): the old declared smt engine is refused; engine other cannot run z3; with --expect, other's output must be exactly that line", () => {
  const root = smtProject(TRUE_CLAIM);
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, engines: { smt: { forbid: ["(push)"], exit_means_proved: false, expect_all: "unsat", bounded: false, subjects: ["model"], extensions: [".smt2"], checkers: ["z3"] } } } }));
  assert.match(cli(root, ["check"]).err, /smt is a built-in engine and cannot be redefined/);
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, other_checkers: ["z3"] } }));
  assert.match(cli(root, ["check"]).err, /"z3" is a checker of the built-in engine smt/);
  // engine other, a checker that prints the success line and then something else
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "other", subject: "code", statement: TRUE_CLAIM } });
  const o = tmp();
  writeContract(o, signed(c));
  writeFileSync(join(o, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, require_run: false } }));
  mkdirSync(join(o, "proofs"));
  writeFileSync(join(o, "proofs", "a.smt2"), smt("good.smt2"));
  writeFileSync(join(o, "out"), "unsat\nsat\n");
  assert.equal(cli(o, ["record", "--format", "proof", "--target", "C1.p", "--engine", "other", "--exit-code", "0", "--proof-file", join(o, "proofs", "a.smt2"), "--output-file", join(o, "out"), "--expect", "unsat"]).code, 0);
  assert.equal(verdict(o).status, "fail", "VP-9: unsat then sat is not proved");
});

/** The folder holding z3, from ATH_Z3 or PATH; "" when there is none. */
const Z3 = [process.env.ATH_Z3 ?? "", ...(process.env.PATH ?? "").split(delimiter)].filter((d) => d !== "").find((d) => existsSync(join(d, "z3"))) ?? "";
const NO_Z3 = Z3 === "" ? "SKIPPED: no z3 found (set ATH_Z3 to the folder holding z3, or put it on PATH). PF11 with a real solver was NOT checked here." : false;
if (NO_Z3) process.stderr.write(`${NO_Z3}\n`);

test("PF11 with real z3: a true claim proved once passes as not pinned; every verification file fails", { skip: NO_Z3, timeout: 120000 }, () => {
  /** @param {string} file @param {string} statement */
  const run = (file, statement) => {
    const root = smtProject(statement);
    mkdirSync(join(root, "proofs"));
    writeFileSync(join(root, "proofs", "p.smt2"), smt(file));
    const r = cli(root, ["run", "--target", "C1.p", "--engine", "smt", "--proof-file", join(root, "proofs", "p.smt2"), "--", "z3", "proofs/p.smt2"], { PATH: `${Z3}${delimiter}${process.env.PATH ?? ""}` });
    assert.equal(r.code, 0, `${file}: ${r.err}`);
    return verdict(root);
  };
  const good = run("good.smt2", TRUE_CLAIM);
  assert.equal(good.status, "pass", good.detail);
  assert.match(good.detail, /NOT PINNED/);
  // G01 is left out here: its claim is true, and z3 answers unsat or, on a slower machine, unknown within its 1 ms
  // limit, so the gate rightly passes (as not pinned) or fails it; neither outcome is an escape
  for (const [f, stmt] of [["G02_echo_unsat.smt2", TRUE_CLAIM], ["G03_no_checksat.smt2", TRUE_CLAIM], ["G04_contradiction.smt2", TRUE_CLAIM], ["G05_unsat_plus_echo.smt2", FALSE_CLAIM], ["G06_sat_vs_unsat_echo.smt2", TRUE_CLAIM], ["G07_false_first.smt2", FALSE_CLAIM], ["V2P11_named_false.smt2", FALSE_CLAIM]]) {
    const v = run(`vp/${f}`, stmt);
    assert.equal(v.status, "fail", `${f}: ${v.detail}`);
  }
  assert.equal(run("two.smt2", TRUE_CLAIM).status, "fail", "the original VP-9 file: unsat then sat");
});
