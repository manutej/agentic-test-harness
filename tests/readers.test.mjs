// @ts-check
// Local laws of the report readers on real output from other runners (JavaScript, retry plugins, Go, PHP).
// The fixtures are real tool output unless their name says "handwritten"; tests/fixtures/README.md says which tool made each.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { citationHint } from "../skills/test-harness/scripts/lib/contract.mjs";
import { parseJUnit } from "../skills/test-harness/scripts/lib/junit.mjs";
import { groupJUnit, verdictOf } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { decide, flakyCases } from "../skills/test-harness/scripts/lib/gate.mjs";
import { DETECT, JUNIT_RECIPES } from "../skills/test-harness/scripts/harness.mjs";
import { chainOf, cli, fixture, gateInput, greenLedger, result, signed, tmp, writeContract } from "./helpers.mjs";

const SIGN = { HARNESS_SIGN_NONINTERACTIVE: "1" };
/** The ids the reviewer's scratch projects used when the fixtures were made. */
const known = new Set(["C1.a", "C1.b", "C2.a", "C3.a"]);

/** A signed contract with the four obligations the fixtures cite. Not a git repository. */
function project() {
  const root = tmp();
  writeContract(root, signed({
    format: "ath-contract/v1",
    story: { id: "S-1", title: "Calculator", as: "a user", want: "to add, subtract and divide", so: "sums are right", acceptance: ["Given 1 and 2, when added, then 3."] },
    claims: [
      { id: "C1", statement: "Adding is right.", obligations: [
        { id: "C1.a", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" },
        { id: "C1.b", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" }] },
      { id: "C2", statement: "Subtracting is right.", obligations: [{ id: "C2.a", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" }] },
      { id: "C3", statement: "Dividing is right.", obligations: [{ id: "C3.a", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" }] },
    ],
  }));
  return root;
}

/** @param {string} root @param {string} name */
function recordFixture(root, name) {
  const f = join(root, name);
  writeFileSync(f, fixture(name));
  return cli(root, ["record", "--format", "junit", "--file", f, "--seed", "1"]);
}

test("JU9 a jest-junit test.todo is not a pass: a suite holding more cases than it counts as tests reads its zero-time passes as not run", () => {
  const cases = parseJUnit(fixture("jest-junit-todo.real.xml"));
  const todo = cases.find((c) => c.name.includes("[C2.a]"));
  assert.ok(todo);
  assert.equal(todo.status, "skipped", "the todo test ran nothing");
  assert.match(todo.message, /todo/);
  assert.equal(cases.find((c) => c.name.includes("[C1.a]"))?.status, "pass", "a case that took time is a real pass");
  const g = groupJUnit(fixture("jest-junit-todo.real.xml"), { known });
  assert.notEqual(verdictOf(g.byTarget.get("C2.a") ?? []), "pass");
  assert.ok(g.notes.some((n) => /jest-junit/.test(n) && /test\.todo/.test(n)), "the record says why");
  const mixed = parseJUnit(fixture("jest-junit.real.xml"));
  assert.equal(mixed.find((c) => c.name.endsWith("todo one"))?.status, "skipped");
  assert.equal(mixed.find((c) => c.name.endsWith("adds two numbers"))?.status, "pass");
  // a suite whose count matches what it holds is read as before
  assert.equal(parseJUnit('<testsuite tests="1"><testcase name="[C1.a] x" time="0"/></testsuite>')[0].status, "pass");
  assert.equal(parseJUnit('<testsuite><testcase name="[C1.a] x" time="0"/></testsuite>')[0].status, "pass");
});

test("JU9 end to end: a jest report whose only C2.a test is a todo does not commit", () => {
  const root = project();
  const r = recordFixture(root, "jest-junit-todo.real.xml");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /C2\.a\s+SKIPPED/);
  assert.match(r.out, /test\.todo/);
  assert.equal(cli(root, ["gate", "--as-of", "2026-12-08"]).code, 2);
});

test("EV10 a leading citation on a suite (node:test describe or parent test) reaches the cases inside it that cite nothing themselves", () => {
  const g = groupJUnit(fixture("node-test-describe.real.xml"), { known });
  const c2 = g.byTarget.get("C2.a") ?? [];
  assert.equal(c2.length, 2, "the flat test and the one inside the cited describe");
  assert.equal(verdictOf(c2), "fail");
  assert.ok(c2.some((c) => c.name === "test › [C2.a] subtraction edge cases › 1 - 3 is -2"), "the label names the citing suite");
  assert.deepEqual(g.uncited, []);
  const sub = groupJUnit(fixture("node-test-subtest.real.xml"), { known });
  assert.equal((sub.byTarget.get("C2.a") ?? []).length, 2);
  assert.equal(verdictOf(sub.byTarget.get("C2.a") ?? []), "fail");
  // a case's own citation wins over its suite's, and a suite name that only mentions an id is not a citation
  const own = groupJUnit('<testsuite name="[C2.a] outer"><testcase name="[C1.a] inner" classname="t"/></testsuite><testsuite name="mentions [C2.a] late"><testcase name="plain" classname="t"/></testsuite>', { known });
  assert.deepEqual([...own.byTarget.keys()], ["C1.a"]);
  assert.equal(own.uncited.length, 1);
  // nested node:test suites: the innermost citing suite counts
  const nested = groupJUnit(fixture("node-test.real.xml"), { known });
  assert.ok((nested.byTarget.get("C2.a") ?? []).some((c) => c.name.endsWith("sub wrong")));
});

test("EV10 (VA-8): jest-junit names a file's suite after its first describe; its citation does not reach the file's other cases", () => {
  const g = groupJUnit(fixture("jest-junit-first-describe.real.xml"), { known });
  assert.deepEqual((g.byTarget.get("C1.a") ?? []).map((c) => c.status), ["pass"], "only the test in the cited describe");
  assert.equal(verdictOf(g.byTarget.get("C1.a") ?? []), "pass");
  assert.equal(g.uncited.length, 1, "the skipped helper is uncited, not C1.a's");
  // next-nearest: an unrelated top-level test that fails is not C1.a's failure either
  const f = groupJUnit(fixture("jest-junit-first-describe-helper-fails.real.xml"), { known });
  assert.equal(verdictOf(f.byTarget.get("C1.a") ?? []), "pass");
  assert.deepEqual(f.uncited.map((c) => c.status).sort(), ["fail", "skipped"]);
  // a nested describe inside a cited one still cites through the case's own name, and its failure counts
  const n = groupJUnit(fixture("jest-junit-nested-describe.real.xml"), { known });
  assert.equal((n.byTarget.get("C2.a") ?? []).length, 2);
  assert.equal(verdictOf(n.byTarget.get("C2.a") ?? []), "fail");
  // a hand-made report of an unknown tool in the same shape: a case named after the suite shows a file-level grouping
  const other = groupJUnit('<testsuites><testsuite name="[C1.a] adding" tests="2"><testcase classname="[C1.a] adding adds" name="[C1.a] adding adds" time="0.01"/><testcase classname="x" name="helper" time="0.01"><failure/></testcase></testsuite></testsuites>', { known });
  assert.equal(verdictOf(other.byTarget.get("C1.a") ?? []), "pass");
});

test("EV10 end to end: a failure inside a cited describe rejects its obligation", () => {
  const root = project();
  const r = recordFixture(root, "node-test-describe.real.xml");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /C2\.a\s+FAIL\s+\(2 case/);
  assert.equal(cli(root, ["gate", "--as-of", "2026-12-08"]).code, 2);
});

test("JU10 one case written more than once in one report (pytest-rerunfailures) is one case: passed after retry is not a clean pass", () => {
  const flaky = parseJUnit(fixture("pytest-rerun.real.xml"));
  assert.equal(flaky.length, 3, "the two attempts of test_C2_a__flaky_first_time are one case");
  const c = flaky.find((x) => x.name === "test_C2_a__flaky_first_time");
  assert.equal(c?.status, "fail");
  assert.equal(c?.passed_after_retry, true);
  assert.match(c?.why ?? "", /--reruns/);
  const always = parseJUnit(fixture("pytest-rerun-always-fails.real.xml"));
  assert.equal(always.length, 4);
  const a = always.find((x) => x.name === "test_C2_a__always_fails");
  assert.equal(a?.status, "fail");
  assert.equal(a?.passed_after_retry, undefined, "it failed on its last attempt: a real failure");
  // JU7 marks a Surefire / nextest flaky pass the same way; a failure that was rerun stays a plain failure
  const surefire = parseJUnit('<testsuite><testcase name="C1_a__x" classname="t"><flakyFailure message="m"/></testcase><testcase name="C1_b__y" classname="t"><failure message="m"/><rerunFailure message="m"/></testcase></testsuite>');
  assert.equal(surefire[0].passed_after_retry, true);
  assert.equal(surefire[1].passed_after_retry, undefined);
  const g = groupJUnit(fixture("pytest-rerun.real.xml"), { known });
  assert.deepEqual((g.byTarget.get("C2.a") ?? []).map((x) => x.passed_after_retry), [true]);
  assert.ok(g.notes.some((n) => /rerun/.test(n)));
});

test("JU9 (VA-1): a jest test.todo is not a pass when its suite also holds two tests with one title (real jest 30 + jest-junit 17)", () => {
  // jest counts both "module loads" tests and leaves the todo out: the suite holds one element more than it counts
  const g = groupJUnit(fixture("jest-junit-todo-duplicates.real.xml"), { known });
  assert.equal(verdictOf(g.byTarget.get("C2.a") ?? []), "skipped", "the todo ran nothing");
  assert.ok(g.notes.some((n) => /test\.todo/.test(n)));
  assert.equal(g.uncited.filter((c) => c.status === "fail").length, 0, "two passing tests with one title are not a failure");
  // next-nearest spelling: two todos, two pairs of same-title tests, one of them cited
  const two = groupJUnit(fixture("jest-junit-two-todos-duplicates.real.xml"), { known: new Set([...known, "C2.b"]) });
  assert.equal(verdictOf(two.byTarget.get("C2.a") ?? []), "skipped");
  assert.equal(verdictOf(two.byTarget.get("C2.b") ?? []), "skipped");
  for (const [, list] of two.byTarget) assert.ok(list.every((c) => c.passed_after_retry !== true), "jest writes no reruns");
  // jest's root renamed (JEST_SUITE_NAME): the reader no longer knows the tool, so it reads both ways and fails closed
  const renamed = groupJUnit(fixture("jest-junit-root-renamed.real.xml"), { known });
  assert.equal(verdictOf(renamed.byTarget.get("C2.a") ?? []), "skipped");
});

test("JU9 end to end (VA-1): the jest report with a todo and two same-title tests does not commit", () => {
  const root = project();
  const r = recordFixture(root, "jest-junit-todo-duplicates.real.xml");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /C2\.a\s+SKIPPED/);
  assert.equal(cli(root, ["gate", "--as-of", "2026-12-08"]).code, 2);
});

test("JU10 (VA-2): same-title tests that the suite counts are separate tests, not a retry: a failure anywhere fails, passes are passes", () => {
  for (const [file, n] of /** @type {Array<[string, number]>} */ ([["jest-junit-each-same-title.real.xml", 3], ["vitest-each-same-title.real.xml", 2], ["mocha-loop.real.xml", 2]])) {
    const g = groupJUnit(fixture(file), { known });
    const c1 = g.byTarget.get("C1.a") ?? [];
    assert.equal(c1.length, n, `${file}: each row is its own case`);
    assert.equal(verdictOf(c1), "pass", file);
    assert.ok(c1.every((c) => c.passed_after_retry !== true), file);
    assert.equal(g.notes.some((x) => /rerun/.test(x)), false, `${file}: no word of a rerun`);
  }
  for (const file of ["jest-junit-same-title-one-fails.real.xml", "vitest-same-title-one-fails.real.xml", "mocha-loop-one-fails.real.xml"]) {
    const c1 = groupJUnit(fixture(file), { known }).byTarget.get("C1.a") ?? [];
    assert.deepEqual(c1.map((c) => c.status).sort(), ["fail", "pass"], `${file}: the failing row fails, the passing row passes`);
    assert.equal(verdictOf(c1), "fail", file);
  }
  // the rerun shape is still read as one: pytest-rerunfailures (real, timed, with a class, a renamed suite)
  for (const file of ["pytest-rerun.real.xml", "pytest-rerun-timed.real.xml", "pytest-rerun-renamed-suite.real.xml"]) {
    const g = groupJUnit(fixture(file), { known: new Set([...known, "C2.b"]) });
    assert.deepEqual((g.byTarget.get("C2.a") ?? []).map((c) => c.passed_after_retry), [true], file);
    assert.equal(verdictOf(g.byTarget.get("C1.a") ?? []), "pass", `${file}: a test that took no rerun passes`);
  }
  assert.deepEqual((groupJUnit(fixture("pytest-rerun-timed.real.xml"), { known: new Set([...known, "C2.b"]) }).byTarget.get("C2.b") ?? []).map((c) => c.passed_after_retry), [true], "passed on its third attempt");
  // mocha --retries and vitest retry leave no trace (X-4): read as the clean passes the reports show
  assert.equal(verdictOf(groupJUnit(fixture("mocha-retries.real.xml"), { known }).byTarget.get("C2.a") ?? []), "pass");
});

test("JU10 (V2A-2): node:test writes a top-level test outside any suite; same-title top-level tests are separate tests, not a retry (real node 22.23)", () => {
  // all three rows pass: three passes, no word of a rerun
  const g = groupJUnit(fixture("node-test-top-same-title.real.xml"), { known });
  const c1 = g.byTarget.get("C1.a") ?? [];
  assert.deepEqual(c1.map((c) => c.status), ["pass", "pass", "pass"], "each top-level test is its own case");
  assert.ok(c1.every((c) => c.passed_after_retry !== true));
  assert.ok(parseJUnit(fixture("node-test-top-same-title.real.xml")).every((c) => c.attempts === 1), "no case stands for more than one element");
  assert.equal(verdictOf(c1), "pass");
  assert.equal(g.notes.some((x) => /rerun|retry/.test(x)), false, "no word of a rerun");
  // one row fails: that row fails, the others pass, and nothing is called a retry
  for (const file of ["node-test-top-same-title-one-fails.real.xml", "node-test-describe-same-title-one-fails.real.xml"]) {
    const rows = groupJUnit(fixture(file), { known }).byTarget.get("C1.a") ?? [];
    assert.deepEqual(rows.map((c) => c.status).sort(), ["fail", "pass", "pass"], file);
    assert.ok(rows.every((c) => c.passed_after_retry !== true), file);
    assert.equal(verdictOf(rows), "fail", file);
  }
  // a hand-made suite with no count: its repeated passes are passes, a failing one still fails (no known rerun plugin writes this shape)
  const nocount = '<testsuites><testsuite name="s"><testcase name="[C1.a] x" classname="t"/><testcase name="[C1.a] x" classname="t"/></testsuite></testsuites>';
  assert.deepEqual((groupJUnit(nocount, { known }).byTarget.get("C1.a") ?? []).map((c) => c.status), ["pass", "pass"]);
  const nocountFail = nocount.replace('classname="t"/></testsuite>', 'classname="t"><failure message="no"/></testcase></testsuite>');
  assert.equal(verdictOf(groupJUnit(nocountFail, { known }).byTarget.get("C1.a") ?? []), "fail", "a failure anywhere is a failure");
  // the known rerun shapes are still read as reruns: pytest-rerunfailures with xdist (real), Surefire's flakyFailure
  const px = groupJUnit(fixture("pytest-xdist-rerun.real.xml"), { known });
  assert.deepEqual((px.byTarget.get("C1.a") ?? []).map((c) => c.passed_after_retry), [true], "pytest-xdist + rerunfailures: flaky is passed after retry");
  assert.equal(verdictOf(px.byTarget.get("C2.a") ?? []), "fail", "always failing stays a failure");
  // retries that jest, vitest and mocha leave no trace of: read as the reports show them (documented, X-4); one that always fails fails
  for (const file of ["jest-junit-retry-times-flaky.real.xml", "vitest-retry-flaky.real.xml"]) assert.equal(verdictOf(groupJUnit(fixture(file), { known }).byTarget.get("C1.a") ?? []), "pass", file);
  assert.equal(verdictOf(groupJUnit(fixture("mocha-retries-always-fails.real.xml"), { known }).byTarget.get("C1.a") ?? []), "fail");
});

test("X17 (V2A-9): a run that crashed before any test ran (real pytest collection error) is refused as a crash, with the error, not as \"no case cites an obligation\"", () => {
  const root = project();
  const r = recordFixture(root, "pytest-collection-error.real.xml");
  assert.equal(r.code, 3);
  assert.match(r.err, /the test run crashed before any test ran: every case in .* is an error/);
  assert.match(r.err, /tests\.test_cart: collection failure/);
  assert.match(r.err, /ModuleNotFoundError: No module named 'cart'/, "the error itself, from the report");
  assert.doesNotMatch(r.err, /cites an obligation/);
  // a report of uncited tests that ran (passing or failing) still gets the naming advice
  const root2 = project();
  const named = cli(root2, ["record", "--format", "junit", "--file", (writeFileSync(join(root2, "u.xml"), '<testsuite tests="1"><testcase classname="t" name="test_misnamed"><failure message="no"/></testcase></testsuite>'), join(root2, "u.xml")), "--seed", "1"]);
  assert.match(named.err, /none of the 1 case\(s\) .* cites an obligation/);
});

test("JU9 (verify2 d.2): one unrelated test.todo beside passing jest tests: still not counted, and the note says exactly why and what to do (real jest 30 + jest-junit 17)", () => {
  const g = groupJUnit(fixture("jest-junit-unrelated-todo.real.xml"), { known: new Set(["C2.a"]) });
  // the rule holds: the 0 ms pass cannot be told from the todo (the report writes both as time="0", no child, counted out by one)
  assert.deepEqual((g.byTarget.get("C2.a") ?? []).map((c) => c.status), ["pass", "pass", "pass", "skipped"]);
  const note = g.notes.join("\n");
  assert.match(note, /jest-junit writes each test\.todo as a passing case of 0 ms and leaves it out of the suite's count/);
  assert.match(note, /nothing else in the report marks it/);
  assert.match(note, /1 pass\(es\) of 0 ms in this suite were read as not run/);
  assert.match(note, /even though jest said they passed/);
  assert.match(note, /Delete the test\.todo, or move it to a file the recorded run does not include, then run jest again and record the new report/);
  const root = project();
  const r = recordFixture(root, "jest-junit-unrelated-todo.real.xml");
  assert.match(r.out, /C2\.a\s+SKIPPED/);
  assert.match(r.out, /Delete the test\.todo/);
});

test("JU9, JU10, EV10 (V2A-10, mutants M2, M3, M5, M6): the jest branches are held where jest and other tools are read differently", () => {
  // M2, M5: a jest todo beside two timed same-title passes. jest never merges (a todo explains the surplus); read as an
  // unknown tool, or with jest's reruns merged, the pair would be one case "passed after retry"
  const pair = groupJUnit(fixture("jest-junit-todo-timed-pair.real.xml"), { known });
  assert.deepEqual((pair.byTarget.get("C1.a") ?? []).map((c) => c.status), ["pass", "pass"], "two timed passes stay two passes");
  assert.deepEqual((pair.byTarget.get("C2.a") ?? []).map((c) => c.status), ["skipped"], "the todo is not run");
  assert.equal(verdictOf(pair.byTarget.get("C1.a") ?? []), "pass");
  // the same report under another root name is read both ways (fail closed): that is what M5 would do to a jest report
  const other = groupJUnit(fixture("jest-junit-todo-timed-pair.real.xml").replace('name="jest tests"', 'name="some tool"'), { known });
  assert.equal(verdictOf(other.byTarget.get("C1.a") ?? []), "fail", "an unknown tool's surplus with repeated names reads as a rerun");
  // M6: jest-junit with titleTemplate and classNameTemplate "{title}": no case is named after the suite, which is
  // the first describe. In jest its citation reaches nothing, so the failing top-level helper is not C1.a's
  const titled = groupJUnit(fixture("jest-junit-title-template.real.xml"), { known });
  assert.equal(titled.byTarget.has("C1.a"), false, "a jest suite's citation reaches no case");
  assert.deepEqual(titled.uncited.map((c) => c.status).sort(), ["fail", "pass"]);
  // M3: a pytest report whose surplus the repeated names do not explain: JU9 still reads its 0 ms passes as not run
  const py = '<testsuites name="pytest tests"><testsuite name="pytest" tests="1"><testcase classname="t" name="test_C1_a__one" time="0.000"/><testcase classname="t" name="test_C1_b__two" time="0.000"/></testsuite></testsuites>';
  const pg = groupJUnit(py, { known });
  assert.deepEqual([...(pg.byTarget.get("C1.a") ?? []), ...(pg.byTarget.get("C1.b") ?? [])].map((c) => c.status), ["skipped", "skipped"], "handwritten: a surplus with no repeated name is not a rerun");
});

test("JU10 (V2A-2) end to end: an all-green node --test run of same-title top-level tests commits", () => {
  const root = project();
  const ok = recordFixture(root, "node-test-top-same-title.real.xml");
  assert.equal(ok.code, 0, ok.err);
  assert.match(ok.out, /C1\.a\s+PASS\s+\(3 case/);
  assert.doesNotMatch(ok.out + ok.err, /retry|rerun/);
});

test("JU10 (VA-2) end to end: a mocha loop of passing tests commits; one failing row rejects", () => {
  const root = project();
  const ok = recordFixture(root, "mocha-loop.real.xml");
  assert.equal(ok.code, 0, ok.err);
  assert.match(ok.out, /C1\.a\s+PASS\s+\(2 case/);
  assert.doesNotMatch(ok.out, /retry/);
  const root2 = project();
  const bad = recordFixture(root2, "mocha-loop-one-fails.real.xml");
  assert.match(bad.out, /C1\.a\s+FAIL\s+\(2 case/);
  assert.equal(cli(root2, ["gate", "--as-of", "2026-12-08"]).code, 2);
});

test("Q3 (VA-13): two passing attempts of one case inside one record (the old layout) are not flake evidence against a failing record", () => {
  const name = "tests.test_ok › test_C2_a__x";
  const bodies = [result("C2.a", "pass", { cases: [{ name, status: "pass" }, { name, status: "pass" }] }), result("C2.a", "fail", { cases: [{ name, status: "fail" }] })];
  assert.deepEqual(flakyCases(chainOf(bodies), "C2.a"), [], "a rerun hid a failure; it is not a real pass");
});

test("JU10 (VA-14): a retry does not hide a real failure in the same obligation: the detail names the failure first", () => {
  const name = (/** @type {string} */ n) => `tests.test_r › ${n}`;
  const rec = result("C1.a", "fail", { cases: [{ name: name("test_C1_a__flaky"), status: "fail", passed_after_retry: true }, { name: name("test_C1_a__real"), status: "fail" }] });
  const g = decide(gateInput({ bodies: [...greenLedger().slice(1), rec] }));
  const d = g.obligations.find((o) => o.id === "C1.a")?.detail ?? "";
  assert.match(d, /^failed: tests\.test_r › test_C1_a__real/, d);
  assert.match(d, /passed only after a retry/);
});

test("Q3 flake evidence is the same case passing in one record and failing in another; a retry inside one report is never evidence", () => {
  const name = "tests.test_ok › test_C2_a__always_fails";
  // the layout of a ledger written before JU10: three attempts of one case inside one record
  const oneRecord = [...greenLedger().slice(0, 2), result("C2.a", "fail", { cases: [{ name, status: "pass" }, { name, status: "pass" }, { name, status: "fail" }] })];
  assert.deepEqual(flakyCases(chainOf(oneRecord), "C2.a"), [], "disagreement inside one report is a rerun, not a flake");
  const retried = [result("C2.a", "fail", { cases: [{ name, status: "fail", passed_after_retry: true }] }), result("C2.a", "pass", { cases: [{ name, status: "pass" }] })];
  assert.deepEqual(flakyCases(chainOf(retried), "C2.a"), [], "passed after retry is not a real failure");
  const real = [result("C2.a", "fail", { cases: [{ name, status: "fail" }] }), result("C2.a", "pass", { cases: [{ name, status: "pass" }] })];
  assert.deepEqual(flakyCases(chainOf(real), "C2.a"), [name], "a real pass and a real fail are flake evidence");
  const g = decide(gateInput({ bodies: [...greenLedger().slice(0, 2), ...retried] }));
  assert.equal(g.decision, "reject");
  assert.match(g.failures.join("\n"), /retry/);
});

test("JU10 end to end: a rerun that always fails cannot be quarantined, and a flaky pass on rerun does not commit", () => {
  const root = project();
  const r = recordFixture(root, "pytest-rerun-always-fails.real.xml");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /C2\.a\s+FAIL\s+\(1 case/);
  assert.equal(cli(root, ["gate", "--as-of", "2026-12-08"]).code, 2);
  const q = cli(root, ["quarantine", "add", "--target", "C2.a", "--reason", "flaky", "--owner", "ana", "--expires", "2027-01-15", "--as-of", "2026-12-08"], SIGN);
  assert.equal(q.code, 3, q.out);
  assert.match(q.err, /never shows C2\.a both passing and failing/);
  const root2 = project();
  const r2 = recordFixture(root2, "pytest-rerun.real.xml");
  assert.match(r2.out, /C2\.a\s+FAIL/);
  assert.match(r2.out, /passed after retry/);
  assert.equal(cli(root2, ["gate", "--as-of", "2026-12-08"]).code, 2);
});

test("EV7 a parameter id in brackets right after the test name cites nothing, even when it is a live id (C5)", () => {
  const k = new Set(["C1.a", "C2.a", "K1"]);
  const g = groupJUnit('<testsuite><testcase classname="t" name="test_C1_a__books_room[K1]"/><testcase classname="t" name="test_C1_a__books_room[C2.a]"/><testcase classname="t" name="C1_a__x(int)[C2.a]"/></testsuite>', { known: k });
  assert.deepEqual([...g.byTarget.keys()], ["C1.a"]);
  assert.equal((g.byTarget.get("C1.a") ?? []).length, 3);
  // a citation written in free text, after a space, still counts; so does a leading one
  const free = groupJUnit('<testsuite><testcase classname="t" name="adds [C2.a]"/><testcase classname="t" name="[K1]"/></testsuite>', { known: k });
  assert.deepEqual([...free.byTarget.keys()].sort(), ["C2.a", "K1"]);
});

test("CT4 Go's TestC1_a__ and PHPUnit's testC1_a__ cite C1.a; the hint for a near miss is right (X-7)", () => {
  const go = groupJUnit(fixture("go-junit-report.handwritten.xml"), { known });
  assert.deepEqual((go.byTarget.get("C1.a") ?? []).map((c) => c.name).sort(), ["example.com/calc › TestC1_a__adds", "example.com/calc › Test_C1_a__adds_underscore"]);
  assert.equal(verdictOf(go.byTarget.get("C3.a") ?? []), "skipped");
  const php = groupJUnit(fixture("phpunit.handwritten.xml"), { known });
  assert.ok((php.byTarget.get("C1.a") ?? []).some((c) => c.name === "CalcTest › testC1_a__adds"));
  assert.deepEqual(php.uncited, []);
  assert.deepEqual(groupJUnit('<testsuite><testcase classname="t" name="contestC1_a__x"/></testsuite>', { known }).uncited.length, 1, "only Test or test right before the id");
  assert.equal(citationHint("TestC9_z__adds", known), "C9.z is not in the contract");
  assert.equal(citationHint("Testc1_a__adds", known), "the id must be in capitals: TestC1_a__");
  assert.equal(citationHint("testc1_a__adds", known), "the id must be in capitals: testC1_a__");
  assert.equal(citationHint("test_c1_a__adds", known), "the id must be in capitals: C1_a__");
  assert.equal(citationHint("TestC1_a_adds", known), "two underscores after the id: TestC1_a__");
  assert.equal(citationHint("TestSub", known), "");
  // VA-11: a camel-case prefix other than Test or test is not part of the id: the hint says where the id starts, and
  // the name it suggests really cites C1.a
  for (const [name, want] of [["UnitTestC1_a__x", "UnitTest_C1_a__"], ["shouldC1_a__x", "should_C1_a__"], ["myTestC1_a__x", "myTest_C1_a__"]]) {
    const hint = citationHint(name, known);
    assert.ok(hint.includes(want) && !/UNITTEST|SHOULDC|MYTEST/.test(hint), `${name}: ${hint}`);
    const cited = groupJUnit(`<testsuite><testcase classname="t" name="${want}x"/></testsuite>`, { known }).byTarget.get("C1.a") ?? [];
    assert.equal(cited.length, 1, `the suggested ${want}x cites C1.a`);
  }
});

test("JU11 Playwright's test.fail (expected to fail) is not a pass, as pytest's xfail is not", () => {
  const cases = parseJUnit(fixture("playwright-junit.real.xml"));
  const expected = cases.find((c) => c.name === "[C1.a] expected to fail");
  assert.equal(expected?.status, "skipped");
  assert.match(expected?.message ?? "", /expected to fail/);
  assert.equal(cases.find((c) => c.name === "[C1.a] adds")?.status, "pass");
  assert.equal(cases.find((c) => c.name === "[C3.a] fixme")?.status, "skipped");
});

test("X10: init says how the detected ecosystem writes JUnit XML and how to cite in it", () => {
  const root = tmp();
  writeFileSync(join(root, "package.json"), "{}");
  const r = cli(root, ["init", "--as-of", "2026-12-08"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /\[C1\.a\] rejects overlap/);
  assert.match(r.out, /--test-reporter=junit/);
  assert.match(r.out, /12-javascript\.md/);
  for (const [file, label] of DETECT) assert.ok(JUNIT_RECIPES[label], `${file}: ${label} has a JUnit recipe`);
});
