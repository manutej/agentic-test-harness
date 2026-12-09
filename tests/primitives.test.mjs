// @ts-check
// Laws CAN1-3 (canonical JSON), CH1-5 (hash chains), JU1-4 (JUnit reader). Hand-written property tests use a seeded generator.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canon, hashOf } from "../skills/test-harness/scripts/lib/canon.mjs";
import { appendChain, containsHead, headOf, readChain, verifyChain } from "../skills/test-harness/scripts/lib/chain.mjs";
import { countTestcaseTags, decodeEntities, parseJUnit, reportProblem } from "../skills/test-harness/scripts/lib/junit.mjs";

/** Small seeded generator (mulberry32) so a failing property can be replayed from its seed. @param {number} seed */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {() => number} r @param {number} depth @returns {unknown} */
function anyJson(r, depth) {
  const k = Math.floor(r() * (depth > 0 ? 7 : 4));
  if (k === 0) return null;
  if (k === 1) return r() < 0.5;
  if (k === 2) return Math.round((r() - 0.5) * 1e6) / 100;
  if (k === 3) return String.fromCharCode(...Array.from({ length: Math.floor(r() * 6) }, () => 32 + Math.floor(r() * 90)));
  if (k === 4) return Array.from({ length: Math.floor(r() * 4) }, () => anyJson(r, depth - 1));
  /** @type {Record<string, unknown>} */
  const o = {};
  for (let i = 0, n = Math.floor(r() * 5); i < n; i++) o["k" + Math.floor(r() * 20)] = anyJson(r, depth - 1);
  return o;
}

/** @param {unknown} v @param {() => number} r @returns {unknown} */
function shuffleKeys(v, r) {
  if (Array.isArray(v)) return v.map((x) => shuffleKeys(x, r));
  if (v && typeof v === "object") {
    const o = /** @type {Record<string, unknown>} */ (v);
    const keys = Object.keys(o).sort(() => r() - 0.5);
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const k of keys) out[k] = shuffleKeys(o[k], r);
    return out;
  }
  return v;
}

test("CAN1 key order never changes canonical output (200 generated values, seed 7)", () => {
  const r = rng(7);
  for (let i = 0; i < 200; i++) {
    const v = anyJson(r, 3);
    assert.equal(canon(shuffleKeys(v, r)), canon(v), `seed 7, case ${i}`);
  }
});

test("CAN2 canonical form is a fixed point of parse and re-serialise (200 generated values, seed 11)", () => {
  const r = rng(11);
  for (let i = 0; i < 200; i++) {
    const s = canon(anyJson(r, 3));
    assert.equal(canon(JSON.parse(s)), s, `seed 11, case ${i}`);
  }
});

test("CAN3 non-finite numbers are refused, never recorded as null", () => {
  assert.throws(() => canon({ score: NaN }), /non-finite/);
  assert.throws(() => canon([Infinity]), /non-finite/);
});

test("CAN4 undefined members are dropped and do not change the hash", () => {
  assert.equal(hashOf({ a: 1, b: undefined }), hashOf({ a: 1 }));
});

/** @returns {string} */
function tmpChain() {
  return join(mkdtempSync(join(tmpdir(), "ath-chain-")), "c.jsonl");
}

test("CH1 an appended chain verifies and links", () => {
  const f = tmpChain();
  const a = appendChain(f, { claim: "C1", verdict: "pass" });
  const b = appendChain(f, { claim: "C2", verdict: "fail" });
  const { records, errors } = readChain(f);
  assert.deepEqual(errors, []);
  assert.deepEqual(verifyChain(records), []);
  assert.equal(a.prev, "");
  assert.equal(b.prev, a.id);
  assert.equal(headOf(records), b.id);
});

test("CH2 editing any field of any record breaks verification", () => {
  const f = tmpChain();
  appendChain(f, { claim: "C1", verdict: "fail" });
  appendChain(f, { claim: "C2", verdict: "pass" });
  writeFileSync(f, readFileSync(f, "utf8").replace('"verdict":"fail"', '"verdict":"pass"'));
  const errs = verifyChain(readChain(f).records);
  assert.ok(errs.some((e) => /edited/.test(e)), errs.join("; "));
});

test("CH3 deleting or reordering a record breaks verification", () => {
  const f = tmpChain();
  for (const c of ["C1", "C2", "C3"]) appendChain(f, { claim: c });
  const lines = readFileSync(f, "utf8").trim().split("\n");
  writeFileSync(f, [lines[0], lines[2]].join("\n") + "\n");
  assert.ok(verifyChain(readChain(f).records).some((e) => /removed, reordered or inserted/.test(e)));
  writeFileSync(f, [lines[1], lines[0], lines[2]].join("\n") + "\n");
  assert.ok(verifyChain(readChain(f).records).length > 0);
});

test("CH4 appending to a chain that does not verify is refused", () => {
  const f = tmpChain();
  appendChain(f, { claim: "C1", verdict: "fail" });
  writeFileSync(f, readFileSync(f, "utf8").replace("fail", "pass"));
  assert.throws(() => appendChain(f, { claim: "C2" }), /does not verify/);
});

test("CH5 a chain that lost its anchored head is a rollback", () => {
  const f = tmpChain();
  const a = appendChain(f, { n: 1 });
  const b = appendChain(f, { n: 2 });
  const full = readChain(f).records;
  assert.equal(containsHead(full, b.id), true);
  assert.equal(containsHead(full.slice(0, 1), b.id), false, "truncated chain still verifies on its own, so the anchor must catch it");
  assert.deepEqual(verifyChain(full.slice(0, 1)), []);
  assert.equal(containsHead(full, ""), true);
  assert.equal(containsHead(full, a.id), true);
});

test("CH6 a caller cannot smuggle its own id or prev into a record", () => {
  const f = tmpChain();
  const r = appendChain(f, { id: "forged", prev: "forged", claim: "C1" });
  assert.notEqual(r.id, "forged");
  assert.equal(r.prev, "");
  assert.deepEqual(verifyChain(readChain(f).records), []);
});

const JUNIT = `<?xml version="1.0"?>
<testsuites><testsuite name="s" tests="5">
  <testcase classname="booking" name="[C1] overlap is detected" time="0.012"/>
  <testcase classname="booking" name="[C2] a &lt;past&gt; slot &amp; friends" time="0.5"><failure message="expected 1 got 2">trace</failure></testcase>
  <testcase classname="booking" name="[C3] crashes"><error type="TypeError"/></testcase>
  <testcase classname="booking" name="[C4] not yet"><skipped/></testcase>
  <testcase classname="booking" name="[C5] has output"><system-out><![CDATA[<failure>not a real failure</failure>]]></system-out></testcase>
</testsuite></testsuites>`;

test("JU1 a testcase with no verdict child is a pass; JU2 failure, error and skipped are not", () => {
  const cases = parseJUnit(JUNIT);
  assert.deepEqual(cases.map((c) => c.status), ["pass", "fail", "error", "skipped", "pass"]);
  assert.equal(cases[0].time_ms, 12);
  assert.equal(cases[1].message, "expected 1 got 2");
  assert.equal(cases[2].message, "TypeError");
});

test("JU3 entities in names are decoded", () => {
  assert.equal(parseJUnit(JUNIT)[1].name, "[C2] a <past> slot & friends");
  assert.equal(decodeEntities("&#65;&#x42;&quot;&apos;"), "AB\"'");
});

test("JU4 text that is not a JUnit report yields zero cases", () => {
  assert.deepEqual(parseJUnit("All tests passed!"), []);
  assert.deepEqual(parseJUnit("<html><body>502 Bad Gateway</body></html>"), []);
  assert.deepEqual(parseJUnit(""), []);
});

test("JU5 a failure inside CDATA output is text, not a verdict", () => {
  assert.equal(parseJUnit(JUNIT)[4].status, "pass");
});

test("CAN5 known-answer vectors pin the canonical form and the hash (a change here breaks every existing ledger)", () => {
  assert.equal(canon({ b: [1, "x", null, true], a: { z: 0, y: -0 } }), '{"a":{"y":0,"z":0},"b":[1,"x",null,true]}');
  assert.equal(hashOf({ a: 1 }), "015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862");
});

test("CH7 a missing final newline never glues two records together", () => {
  const f = tmpChain();
  appendChain(f, { n: 1 });
  appendChain(f, { n: 2 });
  writeFileSync(f, readFileSync(f, "utf8").replace(/\n$/, ""));
  appendChain(f, { n: 3 });
  const { records, errors } = readChain(f);
  assert.deepEqual(errors, []);
  assert.equal(records.length, 3);
  assert.deepEqual(verifyChain(records), []);
});

test("JU7 a Surefire test that failed and then passed on a rerun is a failure on record", () => {
  const flaky = parseJUnit('<testsuite><testcase name="C1_a__x" classname="t"><flakyFailure message="expected true" type="AssertionError"/></testcase><testcase name="C1_b__y" classname="t"><flakyError message="NPE"/></testcase><testcase name="ok" classname="t"/></testsuite>');
  assert.deepEqual(flaky.map((c) => c.status), ["fail", "error", "pass"]);
  assert.match(flaky[0].message, /failed before passing on a rerun/);
});

test("JU8 the reader accounts for every testcase element, and comments and CDATA do not count", () => {
  const ok = '<testsuite><!-- <testcase name="old"/> --><testcase name="a"/><testcase name="b"><system-out><![CDATA[<testcase name="x"/>]]></system-out></testcase></testsuite>';
  assert.equal(countTestcaseTags(ok), 2);
  assert.equal(parseJUnit(ok).length, 2);
  const broken = '<testsuite><testcase name="[C1.a] x" classname=t><failure message="boom"/></testcase><testcase name="[C1.b] ok"/></testsuite>';
  assert.notEqual(countTestcaseTags(broken), parseJUnit(broken).length, "an unreadable case shows up as a mismatch");
});

// The shape pytest writes: a declaration, a testsuites root, one suite, a passing case, a failing case, then another passing case.
const PYTEST = '<?xml version="1.0" encoding="utf-8"?><testsuites name="pytest tests"><testsuite name="pytest" errors="0" failures="1" skipped="0" tests="3" time="0.02">'
  + '<testcase classname="test_slots" name="test_C1_b__overlap_is_symmetric" time="0.001" />'
  + '<testcase classname="test_slots" name="test_C1_a__back_to_back_is_allowed" time="0.001"><failure message="assert not True">def test(): assert not overlaps((9, 10), (10, 11))</failure></testcase>'
  + '<testcase classname="test_slots" name="test_C2_a__far_apart_is_free" time="0.001" /></testsuite></testsuites>\n';

test("JU9 a report cut off at any point is refused, so a failure that was cut away never reads as a pass", () => {
  assert.equal(reportProblem(PYTEST), "", "the whole report is accepted");
  assert.equal(reportProblem(`<!-- written by a runner -->\n${PYTEST}\n<!-- end -->\n`), "", "comments and blank lines around the report are fine");
  assert.equal(reportProblem('<testsuite name="empty" tests="0"/>'), "", "a root that closes itself is whole");
  let accepted = 0;
  for (let i = 1; i < PYTEST.trimEnd().length; i++) {
    const cut = PYTEST.slice(0, i);
    if (parseJUnit(cut).length > 0 && reportProblem(cut) === "") accepted += 1;
  }
  assert.equal(accepted, 0, "every cut that still holds test cases is refused");
  assert.match(reportProblem(PYTEST.slice(0, PYTEST.indexOf("<failure"))), /cut off/);
  const pass = '<testcase classname="t" name="C1_b__y"/>';
  const fail = '<testcase classname="t" name="C1_a__x"><failure message="boom"/></testcase>';
  const cuts = {
    "a suite nested in a suite, cut after the first": `<testsuite name="all"><testsuite name="a">${pass}</testsuite><testsuite name="b">${fail}`,
    "an outer element that is not testsuite": `<testrun name="r"><testsuite>${pass}</testsuite><testsuite>${fail}`,
    "an empty suite first, then a cut one": `<testsuite name="empty"/><testsuite name="b">${pass}${fail.slice(0, 50)}`,
    "a '/>' inside the root's attribute": `<testsuite name="in/>out">${pass}`,
    "cut inside output that quotes a closing tag": `<testsuite>${pass}<system-out><![CDATA[log: <testsuite></testsuite>`,
  };
  for (const [what, xml] of Object.entries(cuts)) assert.match(reportProblem(xml), /cut off/, what);
  assert.match(reportProblem(`<testsuite name=a>${pass}`), /could not be read/, "an opening tag the reader cannot read is not silently left out of the count");
  const whole = {
    "Eclipse export": `<?xml version="1.0"?><testrun name="all"><testsuite name="a">${pass}${fail}</testsuite></testrun>`,
    "space before '>' in a closing tag": `<testsuite>${pass}${fail}</testsuite >`,
    "a processing instruction after the root": `<testsuites><testsuite>${pass}</testsuite></testsuites><?done?>`,
    "a self-closing suite inside testsuites": `<testsuites><testsuite name="empty"/><testsuite>${pass}</testsuite></testsuites>`,
    "output that prints '<!--' and, later, '-->'": `<testsuite><testcase classname="t" name="a"><system-out><![CDATA[html: <!--]]></system-out></testcase>${pass}<testcase classname="t" name="b"><system-out><![CDATA[A --> B]]></system-out></testcase></testsuite>`,
    "output that mentions <!ENTITY": `<testsuite><testcase classname="t" name="a"><system-out><![CDATA[parsed <!ENTITY x> ok]]></system-out></testcase></testsuite>`,
  };
  for (const [what, xml] of Object.entries(whole)) assert.equal(reportProblem(xml), "", what);
  const printed = whole["output that prints '<!--' and, later, '-->'"];
  assert.equal(countTestcaseTags(printed), 3, "JU8: a '<!--' printed inside CDATA does not swallow the test cases after it");
  assert.equal(parseJUnit(printed).length, 3);
});

test("JU10 a failure, error or skipped element the reader cannot read, or that sits outside a test case, is refused", () => {
  const suite = (/** @type {string} */ inner) => `<testsuite><testcase classname="t" name="C1_a__x">${inner}</testcase><testcase classname="t" name="C1_b__y"/></testsuite>`;
  assert.equal(reportProblem(suite('<failure message="boom"/>')), "");
  assert.equal(reportProblem(suite('<skipped/><system-out><![CDATA[<failure message="text only"/>]]></system-out>')), "", "JU5: a verdict inside CDATA is text");
  assert.match(reportProblem(suite("<failure message=boom/>")), /could not be read/, "an unquoted attribute hides the failure from the reader");
  assert.match(reportProblem(suite('<j:failure message="boom"/>')), /could not be read/, "a namespaced failure is not guessed at");
  assert.match(reportProblem('<testsuite><error message="setup failed"/><testcase classname="t" name="C1_a__x"/></testsuite>'), /outside any test case/);
  assert.match(reportProblem(suite("<FAILURE message=\"boom\"/>")), /could not be read/, "a verdict in capitals is not guessed at");
});

test("JU11 a report that declares its own entities is refused, because one could hide a failure", () => {
  const xml = '<!DOCTYPE testsuite [<!ENTITY f \'&#60;failure message="x"/>\'>]><testsuite><testcase classname="t" name="C1_a__x">&f;</testcase></testsuite>';
  assert.match(reportProblem(xml), /entities/);
});
