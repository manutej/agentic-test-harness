// @ts-check
// The proof lane: what counts as the statement being proved, and what the scan looks for. Fixtures under
// tests/fixtures/proofs/ (README there says which were run against a real checker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanProof, statementInSources } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { HERE } from "./helpers.mjs";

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
  assert.equal(statementInSources(tla, [proofFixture("tla/Mutex.tla")], "tla"), true, "a string inside the statement is part of it");
});
