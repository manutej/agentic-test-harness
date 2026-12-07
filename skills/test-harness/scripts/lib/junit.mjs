// @ts-check
/**
 * A small, tolerant reader for JUnit-style XML reports (the common output of test runners in every ecosystem).
 * It reads structure only: testcase elements and their failure / error / skipped children.
 * Laws: JU1 a testcase with no child verdict is a pass · JU2 failure, error and skipped are never a pass ·
 *       JU3 entities in names are decoded · JU4 text that is not a JUnit report yields zero cases, never a pass ·
 *       JU6 a <property name="claim" value="C1.a"/> inside a testcase is read as a citation (pytest record_property).
 */

/** @typedef {"pass" | "fail" | "error" | "skipped"} CaseStatus */
/** @typedef {{ name: string, classname: string, status: CaseStatus, message: string, time_ms: number, claims: string[] }} TestCase */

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
 * @param {string} xml
 * @returns {TestCase[]}
 */
export function parseJUnit(xml) {
  /** @type {TestCase[]} */
  const cases = [];
  /** @type {TestCase | null} */
  let cur = null;
  for (const m of xml.matchAll(TAG)) {
    const name = m[2];
    if (!name) continue; // CDATA or comment
    const closing = m[1] === "/";
    const selfClosing = m[4] === "/";
    if (name === "testcase") {
      if (closing) { if (cur) cases.push(cur); cur = null; continue; }
      if (cur) cases.push(cur); // an unclosed testcase before a new one: keep what we saw
      const a = attrs(m[3] ?? "");
      const seconds = Number(a.time);
      cur = { name: a.name ?? "", classname: a.classname ?? "", status: "pass", message: "", time_ms: Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0, claims: [] };
      if (selfClosing) { cases.push(cur); cur = null; }
      continue;
    }
    if (!cur || closing) continue;
    if (name === "property") {
      const a = attrs(m[3] ?? "");
      if (a.name === "claim" && a.value) cur.claims.push(...a.value.split(/[\s,]+/).filter(Boolean));
      continue;
    }
    if (name === "failure" || name === "error" || name === "skipped") {
      const a = attrs(m[3] ?? "");
      /** @type {CaseStatus} */
      const status = name === "failure" ? "fail" : name === "error" ? "error" : "skipped";
      // the worst verdict wins: error > fail > skipped > pass
      const rank = { pass: 0, skipped: 1, fail: 2, error: 3 };
      if (rank[status] > rank[cur.status]) { cur.status = status; cur.message = a.message ?? a.type ?? ""; }
    }
  }
  if (cur) cases.push(cur);
  return cases;
}
