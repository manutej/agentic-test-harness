// @ts-check
/**
 * Evidence: turning what a tool printed into records the gate can read. Nothing here runs a test.
 * Every adapter is fail-closed: when a report cannot be understood, the result is an error, never a pass.
 * Laws: EV1 zero cases is never a pass · EV2 the worst case decides the verdict · EV3 a skipped case is not a pass ·
 *       EV4 a case that cites an unknown id is refused · EV5 mutation timeouts and uncovered mutants are not kills ·
 *       EV6 a proof that leans on a forbidden construct is not a pass.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "./canon.mjs";
import { citations, citationForms } from "./contract.mjs";
import { decodeEntities, parseJUnit } from "./junit.mjs";
import { ENGINES } from "./taxonomy.mjs";

/** @typedef {import("./types.mjs").CaseRef} CaseRef */

/**
 * EV1-EV3: the verdict of a group of cases.
 * @param {CaseRef[]} cases
 * @returns {"pass" | "fail" | "error" | "skipped"}
 */
export function verdictOf(cases) {
  if (cases.length === 0) return "error";
  if (cases.some((c) => c.status === "error")) return "error";
  if (cases.some((c) => c.status === "fail")) return "fail";
  if (cases.some((c) => c.status === "skipped")) return "skipped";
  return cases.every((c) => c.status === "pass") ? "pass" : "error";
}

/**
 * @param {CaseRef[]} cases
 * @returns {Record<string, number>}
 */
export function countsOf(cases) {
  const n = { total: cases.length, pass: 0, fail: 0, error: 0, skipped: 0 };
  for (const c of cases) {
    if (c.status === "pass") n.pass++;
    else if (c.status === "fail") n.fail++;
    else if (c.status === "skipped") n.skipped++;
    else n.error++;
  }
  return n;
}

/**
 * Group the cases of a JUnit report by the ids their names cite.
 * @param {string} xml
 * @param {{ known: Set<string>, forcedTarget?: string }} opts `known` holds every obligation id and kept key
 * @returns {{ byTarget: Map<string, CaseRef[]>, total: number, uncited: string[], unknown: string[], duration_ms: number }}
 */
export function groupJUnit(xml, opts) {
  const cases = parseJUnit(xml);
  /** @type {Map<string, CaseRef[]>} */
  const byTarget = new Map();
  /** @type {string[]} */
  const uncited = [];
  const unknown = new Set();
  const claimIds = new Set([...opts.known].filter((id) => id.includes(".")).map((id) => id.split(".")[0]));
  let duration = 0;
  for (const c of cases) {
    duration += c.time_ms;
    const label = c.classname ? `${c.classname} › ${c.name}` : c.name;
    const forms = citationForms(label);
    // EV7: an identifier-style name only counts as a citation when its claim exists; a deliberate one is never ignored
    const identifier = forms.identifier.filter((id) => opts.known.has(id) || claimIds.has(id.split(".")[0]));
    const ids = opts.forcedTarget ? [opts.forcedTarget] : [...new Set([...forms.explicit, ...identifier, ...c.claims])];
    if (ids.length === 0) { uncited.push(label); continue; }
    for (const id of ids) {
      if (!opts.known.has(id)) { unknown.add(id); continue; }
      const list = byTarget.get(id) ?? [];
      list.push({ name: label, status: c.status });
      byTarget.set(id, list);
    }
  }
  return { byTarget, total: cases.length, uncited, unknown: [...unknown].sort(), duration_ms: duration };
}

/**
 * Read a mutation report in the mutation-testing-elements JSON schema (StrykerJS, Stryker.NET, Stryker4s and others emit it).
 * EV5: only "Killed" counts as a kill. Timeouts and uncovered mutants count against the score.
 * @param {unknown} doc
 * @returns {{ ok: true, totals: Record<string, number>, survivors: Array<Record<string, unknown>>, kills_by_target: Record<string, number> } | { ok: false, message: string }}
 */
export function readMutationElements(doc) {
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) return { ok: false, message: "not a mutation report: expected a JSON object with a files map" };
  const files = /** @type {Record<string, unknown>} */ (doc).files;
  if (files === null || typeof files !== "object" || Array.isArray(files)) return { ok: false, message: "not a mutation report: no files map" };
  /** @type {Map<string, string>} */
  const testNames = new Map();
  const testFiles = /** @type {Record<string, unknown>} */ (doc).testFiles;
  if (testFiles && typeof testFiles === "object") {
    for (const tf of Object.values(testFiles)) {
      const tests = tf && typeof tf === "object" ? /** @type {Record<string, unknown>} */ (tf).tests : undefined;
      if (!Array.isArray(tests)) continue;
      for (const t of tests) if (t && typeof t.id === "string" && typeof t.name === "string") testNames.set(t.id, t.name);
    }
  }
  const totals = { killed: 0, survived: 0, timeout: 0, no_coverage: 0, invalid: 0, ignored: 0, pending: 0 };
  /** @type {Array<Record<string, unknown>>} */
  const survivors = [];
  /** @type {Record<string, number>} */
  const kills = {};
  let seen = 0;
  for (const [path, f] of Object.entries(files)) {
    const mutants = f && typeof f === "object" ? /** @type {Record<string, unknown>} */ (f).mutants : undefined;
    if (!Array.isArray(mutants)) continue;
    for (const m of mutants) {
      if (!m || typeof m !== "object") continue;
      seen++;
      const status = String(m.status ?? "");
      if (status === "Killed") {
        totals.killed++;
        const by = Array.isArray(m.killedBy) ? m.killedBy : [];
        const cited = new Set(by.flatMap((/** @type {unknown} */ id) => citations(testNames.get(String(id)) ?? "")));
        for (const id of cited) kills[id] = (kills[id] ?? 0) + 1;
      } else if (status === "Survived" || status === "Timeout" || status === "NoCoverage") {
        if (status === "Survived") totals.survived++;
        else if (status === "Timeout") totals.timeout++;
        else totals.no_coverage++;
        const line = m.location && typeof m.location === "object" && m.location.start && typeof m.location.start === "object" ? Number(m.location.start.line) : 0;
        survivors.push({ id: String(m.id ?? ""), file: path, line: Number.isFinite(line) ? line : 0, mutator: String(m.mutatorName ?? ""), status });
      } else if (status === "CompileError" || status === "RuntimeError") totals.invalid++;
      else if (status === "Ignored") totals.ignored++;
      else totals.pending++; // "Pending" and anything unrecognised: not evidence of anything
    }
  }
  if (seen === 0) return { ok: false, message: "the mutation report contains no mutants: refusing to record a score" };
  return { ok: true, totals, survivors, kills_by_target: kills };
}

/**
 * Read a PIT (pitest) XML report: target/pit-reports/mutations.xml, produced with outputFormats XML.
 * EV5: only status KILLED counts. TIMED_OUT, NO_COVERAGE and SURVIVED count against the score;
 * NON_VIABLE, MEMORY_ERROR and RUN_ERROR are not real mutants and are reported as invalid.
 * @param {string} xml
 * @returns {{ ok: true, totals: Record<string, number>, survivors: Array<Record<string, unknown>>, kills_by_target: Record<string, number> } | { ok: false, message: string }}
 */
export function readPitXml(xml) {
  const totals = { killed: 0, survived: 0, timeout: 0, no_coverage: 0, invalid: 0, ignored: 0, pending: 0 };
  /** @type {Array<Record<string, unknown>>} */
  const survivors = [];
  /** @type {Record<string, number>} */
  const kills = {};
  let seen = 0;
  /** @param {string} block @param {string} tag */
  const text = (block, tag) => { const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block); return m ? decodeEntities(m[1].trim()) : ""; };
  for (const m of xml.matchAll(/<mutation\b([^>]*)>([\s\S]*?)<\/mutation>/g)) {
    seen++;
    const status = (/status\s*=\s*["']([A-Z_]+)["']/.exec(m[1]) ?? ["", ""])[1];
    const body = m[2];
    if (status === "KILLED") {
      totals.killed++;
      for (const id of new Set(citations(text(body, "killingTest")))) kills[id] = (kills[id] ?? 0) + 1;
    } else if (status === "SURVIVED" || status === "TIMED_OUT" || status === "NO_COVERAGE") {
      if (status === "SURVIVED") totals.survived++;
      else if (status === "TIMED_OUT") totals.timeout++;
      else totals.no_coverage++;
      const line = Number(text(body, "lineNumber"));
      survivors.push({ id: `${text(body, "mutatedClass")}:${text(body, "lineNumber")}`, file: text(body, "sourceFile"), line: Number.isFinite(line) ? line : 0, mutator: text(body, "mutator").split(".").pop() ?? "", status });
    } else if (status === "NON_VIABLE" || status === "MEMORY_ERROR" || status === "RUN_ERROR") totals.invalid++;
    else totals.pending++; // NOT_STARTED, STARTED and anything unrecognised: not evidence of anything
  }
  if (seen === 0) return { ok: false, message: "not a PIT mutations.xml report, or it contains no mutants: refusing to record a score" };
  return { ok: true, totals, survivors, kills_by_target: kills };
}

/**
 * Mutation score with the conservative denominator: everything that was a real mutant and was not killed counts against it.
 * @param {Record<string, number>} t
 * @returns {number} 0..1, or 0 when nothing was measured
 */
export function mutationScore(t) {
  const denom = (t.killed ?? 0) + (t.survived ?? 0) + (t.timeout ?? 0) + (t.no_coverage ?? 0);
  return denom === 0 ? 0 : (t.killed ?? 0) / denom;
}

/**
 * EV6: look for constructs that let a proof pass without proving its statement.
 * @param {string} engine
 * @param {string} text proof source
 * @param {string[]} [extra] more text to report, from config; it adds to the built-in list and cannot shorten it
 * @returns {string[]} what was found; empty means the scan is clean
 */
export function scanProof(engine, text, extra = []) {
  const policy = ENGINES[engine] ?? ENGINES.other;
  const found = [...new Set([...policy.forbid, ...extra])].filter((tok) => text.includes(tok));
  if (engine === "lean4" && /^\s*(?:private\s+|protected\s+)?axiom\s/m.test(text)) found.push("axiom");
  return found;
}

/**
 * The revision evidence is bound to: the commit, plus a digest of uncommitted changes outside .harness/.
 * Evidence recorded for one revision never counts for another.
 * @param {string} cwd
 * @returns {string}
 */
export function currentRev(cwd) {
  const git = (/** @type {string[]} */ args) => spawnSync("git", args, { cwd, encoding: "utf8" });
  const head = git(["rev-parse", "HEAD"]);
  if (head.status !== 0) return "unversioned";
  const sha = head.stdout.trim();
  const status = git(["status", "--porcelain", "--", ".", ":(exclude).harness"]);
  const dirty = status.status === 0 ? status.stdout : "";
  if (dirty.trim() === "") return sha;
  const diff = git(["diff", "HEAD", "--", ".", ":(exclude).harness"]);
  // a new file git does not track yet has no diff, so its content is hashed directly: editing it must change the revision
  const others = git(["ls-files", "--others", "--exclude-standard", "-z", "--", ".", ":(exclude).harness"]);
  const top = git(["rev-parse", "--show-toplevel"]).stdout.trim();
  const base = git(["rev-parse", "--show-prefix"]).stdout.trim();
  const untracked = (others.stdout ?? "").split("\0").filter(Boolean).sort().map((f) => {
    try { return `${f}:${sha256(readFileSync(join(top, base, f)))}`; } catch { return `${f}:unreadable`; }
  });
  return `${sha}+dirty.${sha256([dirty, diff.stdout ?? "", ...untracked].join("\n")).slice(0, 12)}`;
}
