// @ts-check
/**
 * A small, tolerant reader for JUnit-style XML reports (the common output of test runners in every ecosystem).
 * It reads structure only: testcase elements and their failure / error / skipped children.
 * Laws: JU1 a testcase with no child verdict is a pass · JU2 failure, error and skipped are never a pass ·
 *       JU3 entities in names are decoded · JU4 text that is not a JUnit report yields zero cases, never a pass ·
 *       JU6 a <property name="claim" value="C1.a"/> inside a testcase is read as a citation (pytest record_property) ·
 *       JU9 a suite that holds more distinct cases than its `tests` count wrote cases that are not tests (jest-junit's
 *       test.todo): its passes that took no time cannot be told apart from those and are read as not run ·
 *       JU10 a case written more than once in one report (a rerun plugin) is one case: passed after retry is not a pass ·
 *       JU11 Playwright's <property name="fail"> (test.fail, expected to fail) is read as skipped, like pytest's xfail.
 */

/** @typedef {"pass" | "fail" | "error" | "skipped"} CaseStatus */
/**
 * @typedef {Object} TestCase
 * @property {string} name
 * @property {string} classname
 * @property {CaseStatus} status
 * @property {string} message
 * @property {number} time_ms
 * @property {string[]} claims
 * @property {string[]} suites the names of the enclosing <testsuite> elements, outermost first
 * @property {string} [why] a reading the reader had to make about this case, said to the person who records it
 * @property {number} attempts how many testcase elements of the report this case stands for (more than 1: rerun)
 * @property {true} [passed_after_retry] JU7, JU10: it failed and then passed on a rerun; its status is "fail"
 */

/** @typedef {{ name: string, declared: number | null, cases: Array<{ c: TestCase, zero: boolean }> }} SuiteFrame */

const TAG = /<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTR = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/**
 * @param {string} s
 * @returns {string}
 */
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e) => {
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "amp") return "&";
    if (e === "quot") return '"';
    if (e === "apos") return "'";
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/**
 * @param {string} raw attribute text of one tag
 * @returns {Record<string, string>}
 */
function attrs(raw) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const m of raw.matchAll(ATTR)) out[m[1]] = decodeEntities(m[2] ?? m[3] ?? "");
  return out;
}

/**
 * JU8: how many testcase elements the text holds, counted independently of the reader (comments and CDATA removed).
 * A report where this differs from the number of parsed cases was not read faithfully and must be refused.
 * @param {string} xml
 * @returns {number}
 */
export function countTestcaseTags(xml) {
  const bare = xml.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  return (bare.match(/<testcase[\s/>]/g) ?? []).length;
}

/**
 * @param {string} xml
 * @returns {TestCase[]}
 */
export function parseJUnit(xml) {
  /** @type {TestCase[]} */
  const cases = [];
  /** @type {TestCase | null} */
  let cur = null;
  /** @type {SuiteFrame[]} */
  const suites = [];
  for (const m of xml.matchAll(TAG)) {
    const name = m[2];
    if (!name) continue; // CDATA or comment
    const closing = m[1] === "/";
    const selfClosing = m[4] === "/";
    if (name === "testsuite") {
      if (selfClosing) continue;
      if (!closing) {
        const a = attrs(m[3] ?? "");
        const declared = a.tests !== undefined && /^\d+$/.test(a.tests.trim()) ? Number(a.tests) : null;
        suites.push({ name: a.name ?? "", declared, cases: [] });
        continue;
      }
      if (cur) { cases.push(cur); cur = null; }
      const frame = suites.pop();
      if (frame) notTests(frame);
      continue;
    }
    if (name === "testcase") {
      if (closing) { if (cur) cases.push(cur); cur = null; continue; }
      if (cur) cases.push(cur); // an unclosed testcase before a new one: keep what we saw
      const a = attrs(m[3] ?? "");
      const seconds = Number(a.time);
      cur = { name: a.name ?? "", classname: a.classname ?? "", status: "pass", message: "", time_ms: Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0, claims: [], suites: suites.map((f) => f.name), attempts: 1 };
      suites[suites.length - 1]?.cases.push({ c: cur, zero: a.time !== undefined && seconds === 0 });
      if (selfClosing) { cases.push(cur); cur = null; }
      continue;
    }
    if (!cur || closing) continue;
    if (name === "property") {
      const a = attrs(m[3] ?? "");
      if (a.name === "claim" && a.value) cur.claims.push(...a.value.split(/[\s,]+/).filter(Boolean));
      // JU11: Playwright marks test.fail with this property and writes the expected failure as a pass; like pytest's xfail it is not one
      if (a.name === "fail" && cur.status === "pass") { cur.status = "skipped"; cur.message = "expected to fail (Playwright test.fail): a known failure is not a pass"; }
      continue;
    }
    // JU7: Surefire writes flakyFailure / flakyError for a test that failed and then passed on a rerun. That is a failure on record.
    if (name === "failure" || name === "error" || name === "skipped" || name === "flakyFailure" || name === "flakyError" || name === "rerunFailure" || name === "rerunError") {
      const a = attrs(m[3] ?? "");
      /** @type {CaseStatus} */
      const status = name === "skipped" ? "skipped" : name.endsWith("Error") || name === "error" ? "error" : "fail";
      if (name.startsWith("flaky")) { a.message = `failed before passing on a rerun: ${a.message ?? a.type ?? ""}`; cur.passed_after_retry = true; }
      if (status === "fail" && (name === "failure" || name === "error")) delete cur.passed_after_retry; // it failed on its last attempt too
      // the worst verdict wins: error > fail > skipped > pass
      const rank = { pass: 0, skipped: 1, fail: 2, error: 3 };
      if (rank[status] > rank[cur.status]) { cur.status = status; cur.message = a.message ?? a.type ?? ""; }
    }
  }
  if (cur) cases.push(cur);
  for (const frame of suites.reverse()) notTests(frame); // suites left open at the end of the text
  return mergeAttempts(cases);
}

/**
 * JU10: pytest-rerunfailures writes every attempt of a rerun test as its own testcase with the same name, and the
 * attempts that failed as empty ones (they read as passes). One case written more than once in one report is one case,
 * named as before. When its last attempt failed it is that failure; when every attempt reads as a pass, a rerun hid an
 * earlier failure: it passed after retry, which is not a clean pass (status "fail") and, by itself, not a flake.
 * @param {TestCase[]} cases
 * @returns {TestCase[]}
 */
function mergeAttempts(cases) {
  /** @type {Map<string, TestCase[]>} */
  const byKey = new Map();
  for (const c of cases) {
    const k = [c.classname, c.name, ...c.suites].join("\u0000");
    byKey.set(k, [...(byKey.get(k) ?? []), c]);
  }
  if (byKey.size === cases.length) return cases;
  /** @type {TestCase[]} */
  const out = [];
  for (const group of byKey.values()) {
    if (group.length === 1) { out.push(group[0]); continue; }
    const rank = { pass: 0, skipped: 1, fail: 2, error: 3 };
    const worst = group.reduce((w, c) => (rank[c.status] > rank[w.status] ? c : w), group[0]);
    const merged = { ...group[0], status: worst.status, message: worst.message, attempts: group.length, time_ms: group.reduce((t, c) => t + c.time_ms, 0), claims: [...new Set(group.flatMap((c) => c.claims))] };
    delete merged.passed_after_retry;
    if (worst.status === "pass") {
      merged.status = "fail";
      merged.passed_after_retry = true;
      merged.message = `passed after retry: written ${group.length} times in one report`;
    }
    merged.why = `written more than once in one report: a rerun plugin (pytest-rerunfailures, --reruns) writes each attempt, and the failed ones as passes. Read as one case: ${merged.passed_after_retry ? "passed after retry, which is not a clean pass" : `${merged.status} on an attempt`}. Record a run with retries off (no --reruns).`;
    out.push(merged);
  }
  return out;
}

/**
 * JU9: jest-junit counts a suite's tests as passed + failed + skipped and leaves test.todo out of the count, but still
 * writes each todo as a testcase with no child, which reads as a pass. When a suite holds more distinct cases than it
 * counts, the extra ones are not tests. The reader cannot tell which: every pass in that suite that took no time is
 * read as not run (skipped). A pass that took time ran something and stays a pass.
 * @param {SuiteFrame} frame
 */
function notTests(frame) {
  if (frame.declared === null) return;
  const distinct = new Set(frame.cases.map(({ c }) => `${c.classname}\u0000${c.name}`)).size;
  const extra = distinct - frame.declared;
  if (extra <= 0) return;
  for (const { c, zero } of frame.cases) {
    if (c.status !== "pass" || !zero) continue;
    c.status = "skipped";
    c.message = "read as not run: a todo test, perhaps";
    c.why = `suite "${frame.name}" holds ${extra} case(s) more than its tests count: jest-junit writes each test.todo that way, as a pass. The cases of that suite that took no time cannot be told apart from a todo and were read as not run (skipped). Remove test.todo from the recorded run, or keep todos in files the recorded run does not include.`;
  }
}
