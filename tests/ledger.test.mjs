// @ts-check
// Local laws of the evidence element: EV1-EV7.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countsOf, currentRev, groupJUnit, mutationScore, readMutationElements, readPitXml, scanProof, verdictOf } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { fixture, tmp } from "./helpers.mjs";

const known = new Set(["C1.a", "C1.b", "C1.c", "C2.a", "K1"]);

test("EV1: zero cases is an error, never a pass", () => {
  assert.equal(verdictOf([]), "error");
});

test("EV2: the worst case decides: error over fail over skipped over pass", () => {
  /** @param {string[]} s */
  const v = (s) => verdictOf(s.map((status) => ({ name: "t", status })));
  assert.equal(v(["pass", "pass"]), "pass");
  assert.equal(v(["pass", "skipped"]), "skipped");
  assert.equal(v(["pass", "skipped", "fail"]), "fail");
  assert.equal(v(["fail", "error", "pass"]), "error");
  assert.deepEqual(countsOf([{ name: "a", status: "pass" }, { name: "b", status: "fail" }, { name: "c", status: "skipped" }]), { total: 3, pass: 1, fail: 1, error: 0, skipped: 1 });
});

test("EV3 (Python): a real pytest + Hypothesis report is grouped by the obligations its test names cite", () => {
  const g = groupJUnit(fixture("pytest-hypothesis.real.xml"), { known });
  assert.equal(g.total, 5);
  assert.deepEqual([...g.byTarget.keys()].sort(), ["C1.a", "C1.b", "C1.c", "C2.a", "K1"]);
  assert.deepEqual(g.unknown, []);
  assert.deepEqual(g.uncited, []);
  for (const cases of g.byTarget.values()) assert.equal(verdictOf(cases), "pass");
});

test("EV3 (Java): a Surefire-layout report: failure, @Disabled skip, uncited helper; CDATA is never read as a test case", () => {
  const g = groupJUnit(fixture("surefire-junit5.handwritten.xml"), { known });
  assert.equal(g.total, 6);
  assert.equal(verdictOf(g.byTarget.get("C1.a") ?? []), "pass");
  assert.equal(verdictOf(g.byTarget.get("C1.c") ?? []), "fail");
  assert.equal(verdictOf(g.byTarget.get("K1") ?? []), "skipped", "a disabled test is not a pass");
  assert.equal(g.uncited.length, 1);
  assert.deepEqual(g.unknown, [], "C9.z appears only inside CDATA");
});

test("EV7: an identifier-style name with an unknown claim is not a citation; a known claim with an unknown suffix is refused", () => {
  const g = groupJUnit(fixture("gradle-junit5.handwritten.xml"), { known });
  assert.deepEqual([...g.byTarget.keys()].sort(), ["C1.a", "C1.b"]);
  assert.deepEqual(g.unknown, [], "SHA256_hash__ is a name, not a citation");
  assert.equal(g.uncited.length, 1);
  const typo = groupJUnit('<testsuite><testcase name="test_C1_zz__typo" classname="t"/></testsuite>', { known });
  assert.deepEqual(typo.unknown, ["C1.zz"]);
  const explicit = groupJUnit('<testsuite><testcase name="[X9.a] deliberate" classname="t"/></testsuite>', { known });
  assert.deepEqual(explicit.unknown, ["X9.a"], "a bracket citation is never silently ignored");
});

test("JU6: pytest record_property('claim', ...) is read as a citation; suite-level properties are not", () => {
  const xml = '<testsuite><properties><property name="claim" value="C2.a"/></properties><testcase name="test_plain" classname="t"><properties><property name="claim" value="C1.a, C1.b"/></properties></testcase></testsuite>';
  const g = groupJUnit(xml, { known });
  assert.deepEqual([...g.byTarget.keys()].sort(), ["C1.a", "C1.b"]);
});

test("EV4: a forced target takes every case in the report", () => {
  const g = groupJUnit(fixture("gradle-junit5.handwritten.xml"), { known, forcedTarget: "C2.a" });
  assert.equal((g.byTarget.get("C2.a") ?? []).length, 3);
});

test("EV5 (Java, PIT): only KILLED is a kill; timeouts and uncovered mutants count against the score", () => {
  const m = readPitXml(fixture("pit-mutations.handwritten.xml"));
  assert.ok(m.ok);
  if (!m.ok) return;
  assert.deepEqual(m.totals, { killed: 2, survived: 1, timeout: 1, no_coverage: 1, invalid: 1, ignored: 0, pending: 0 });
  assert.equal(mutationScore(m.totals), 2 / 5);
  assert.deepEqual(m.kills_by_target, { K1: 1, "C1.a": 1 });
  assert.equal(m.survivors.length, 3);
  assert.equal(m.survivors[0].mutator, "ConditionalsBoundaryMutator");
  assert.equal(readPitXml("<mutations></mutations>").ok, false, "no mutants is not a score");
  assert.equal(readPitXml("<html>report</html>").ok, false);
});

test("EV5 (Stryker family): the same counting rule on mutation-testing-elements JSON", () => {
  const doc = { schemaVersion: "2", thresholds: { high: 80, low: 60 }, testFiles: { "t.js": { tests: [{ id: "1", name: "[C1.a] rejects overlap" }] } }, files: { "s.js": { language: "javascript", source: "", mutants: [
    { id: "1", mutatorName: "EqualityOperator", status: "Killed", killedBy: ["1"], location: { start: { line: 3, column: 1 }, end: { line: 3, column: 2 } } },
    { id: "2", mutatorName: "EqualityOperator", status: "Timeout", location: { start: { line: 4, column: 1 }, end: { line: 4, column: 2 } } },
    { id: "3", mutatorName: "BlockStatement", status: "NoCoverage", location: { start: { line: 5, column: 1 }, end: { line: 5, column: 2 } } },
    { id: "4", mutatorName: "BlockStatement", status: "CompileError", location: { start: { line: 6, column: 1 }, end: { line: 6, column: 2 } } },
  ] } } };
  const m = readMutationElements(doc);
  assert.ok(m.ok);
  if (!m.ok) return;
  assert.equal(mutationScore(m.totals), 1 / 3);
  assert.deepEqual(m.kills_by_target, { "C1.a": 1 });
  assert.equal(readMutationElements({ files: {} }).ok, false);
  assert.equal(mutationScore({ killed: 0, survived: 0, timeout: 0, no_coverage: 0 }), 0, "nothing measured scores zero, not one");
});

test("EV6: a proof source that skips the work is caught, per engine", () => {
  assert.deepEqual(scanProof("lean4", "theorem t : 1 = 1 := by\n  sorry"), ["sorry"]);
  assert.ok(scanProof("lean4", "axiom cheat : False\ntheorem t : 1 = 2 := by exact cheat.elim").includes("axiom"));
  assert.ok(scanProof("verus", "proof fn f() { assume(false); }").length > 0);
  assert.ok(scanProof("verus", "#[verifier::external_body] fn g() {}").length > 0);
  assert.deepEqual(scanProof("lean4", "theorem t : 1 = 1 := rfl"), []);
  assert.deepEqual(scanProof("bend", "proof uses TODO here", ["TODO"]), ["TODO"], "a team can add to the list");
  assert.deepEqual(scanProof("lean4", "by sorry", []), ["sorry"], "and can never shorten it");
});

test("EV8: the revision changes when tracked or untracked content changes, and ignores .harness/", () => {
  const dir = tmp();
  const git = (/** @type {string[]} */ a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
  assert.equal(currentRev(dir), "unversioned");
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "t@example.invalid"]);
  git(["config", "user.name", "t"]);
  writeFileSync(join(dir, "a.txt"), "one\n");
  git(["add", "."]);
  git(["commit", "-q", "-m", "init"]);
  const clean = currentRev(dir);
  assert.match(clean, /^[0-9a-f]{40}$/);
  mkdirSync(join(dir, ".harness"));
  writeFileSync(join(dir, ".harness", "ledger.jsonl"), "{}\n");
  assert.equal(currentRev(dir), clean, "writing evidence does not move the revision");
  writeFileSync(join(dir, "new.py"), "x = 1\n");
  const d1 = currentRev(dir);
  assert.match(d1, /\+dirty\.[0-9a-f]{12}$/);
  writeFileSync(join(dir, "new.py"), "x = 2\n");
  const d2 = currentRev(dir);
  assert.notEqual(d1, d2, "editing a file git does not track yet must change the revision");
  writeFileSync(join(dir, "a.txt"), "two\n");
  assert.notEqual(currentRev(dir), d2);
});
