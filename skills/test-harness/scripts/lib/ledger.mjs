// @ts-check
/**
 * Evidence: turning what a tool printed into records the gate can read. Nothing here runs a test.
 * Every adapter is fail-closed: when a report cannot be understood, the result is an error, never a pass.
 * Laws (the same ids as docs/ONTOLOGY.md): EV1 zero cases is never a pass · EV2 the worst case decides the verdict ·
 *       EV3 a report is grouped by the obligations its test names cite · EV4 a forced target takes every case ·
 *       EV5 only a killed mutant is a kill; everything else that is a real mutant counts against the score ·
 *       EV6 a proof that leans on a forbidden construct is not a pass · EV7 which spellings count as a citation ·
 *       EV8 the revision follows content, not the index · EV9 a proof record is tied to its statement's text.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "./canon.mjs";
import { citations, citationForms } from "./contract.mjs";
import { countTestcaseTags, decodeEntities, parseJUnit } from "./junit.mjs";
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
 * EV7: which spellings count.
 *   "[C1.a] title"  at the start of the test name: always deliberate; an unknown id is reported as unknown
 *   "[C1.a]"        elsewhere, and "C1_a__": a citation only when the claim (or kept key) exists, so pytest's
 *                   parametrize ids ("[HTTP1.1]") and names like SHA256_hash__ are left alone
 * @param {string} xml
 * @param {{ known: Set<string>, forcedTarget?: string, retired?: Set<string> }} opts `known` holds every obligation id and live kept key; `retired` kept keys are dropped silently
 * @returns {{ byTarget: Map<string, CaseRef[]>, total: number, uncited: CaseRef[], unknown: string[], duration_ms: number, dropped: number }}
 */
export function groupJUnit(xml, opts) {
  const cases = parseJUnit(xml);
  /** @type {Map<string, CaseRef[]>} */
  const byTarget = new Map();
  /** @type {CaseRef[]} */
  const uncited = [];
  const unknown = new Set();
  const retired = opts.retired ?? new Set();
  const claimIds = new Set([...opts.known].filter((id) => id.includes(".")).map((id) => id.split(".")[0]));
  /** @param {string} id */
  const plausible = (id) => opts.known.has(id) || retired.has(id) || claimIds.has(id.split(".")[0]);
  let duration = 0;
  for (const c of cases) {
    duration += c.time_ms;
    const label = c.classname ? `${c.classname} › ${c.name}` : c.name;
    const own = citationForms(c.name);
    const whole = citationForms(label);
    const cited = [...own.leading, ...whole.explicit.filter(plausible), ...whole.identifier.filter(plausible), ...c.claims];
    const ids = (opts.forcedTarget ? [opts.forcedTarget] : [...new Set(cited)]).filter((id) => !retired.has(id));
    if (ids.length === 0) { uncited.push({ name: label, status: c.status }); continue; }
    for (const id of ids) {
      if (!opts.known.has(id)) { unknown.add(id); continue; }
      const list = byTarget.get(id) ?? [];
      list.push({ name: label, status: c.status });
      byTarget.set(id, list);
    }
  }
  return { byTarget, total: cases.length, uncited, unknown: [...unknown].sort(), duration_ms: duration, dropped: Math.abs(countTestcaseTags(xml) - cases.length) };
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
      const raw = String(m.status ?? "");
      const status = { killed: "Killed", survived: "Survived", timeout: "Timeout", nocoverage: "NoCoverage", compileerror: "CompileError", runtimeerror: "RuntimeError", ignored: "Ignored" }[raw.toLowerCase()] ?? raw;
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
      else totals.pending++; // "Pending" and anything unrecognised: counted as not killed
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
    const status = (/status\s*=\s*["']([A-Za-z_]+)["']/.exec(m[1]) ?? ["", ""])[1].toUpperCase();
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
    } else if (status === "NON_VIABLE") totals.invalid++;
    else totals.pending++; // MEMORY_ERROR, RUN_ERROR, NOT_STARTED, STARTED and anything unrecognised: counted as not killed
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
  const denom = (t.killed ?? 0) + (t.survived ?? 0) + (t.timeout ?? 0) + (t.no_coverage ?? 0) + (t.pending ?? 0);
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
  for (const [name, source] of policy.patterns) if (!found.includes(name) && new RegExp(source).test(text)) found.push(name);
  return found;
}

/**
 * EV9: a proof record is tied to its statement only if the statement's text is in the proof source.
 * Whitespace is collapsed on both sides; nothing else is forgiven.
 * @param {string} statement
 * @param {string[]} sources
 * @returns {boolean}
 */
export function statementInSources(statement, sources) {
  const flat = (/** @type {string} */ s) => s.replace(/\s+/g, " ").trim();
  const want = flat(statement);
  return want !== "" && sources.some((s) => flat(s).includes(want));
}

/**
 * The revision evidence is bound to: the commit, plus a digest of the content of every path that differs from it
 * (tracked, staged or not, and untracked-but-not-ignored), anywhere in the repository, outside this root's .harness/.
 * EV8: staging a file does not move the revision; editing one does; a git failure is an error, never a clean tree.
 * @param {string} cwd
 * @returns {string}
 */
export function currentRev(cwd) {
  /** @param {string[]} args @param {string} [dir] */
  const git = (args, dir = cwd) => spawnSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 });
  const head = git(["rev-parse", "HEAD"]);
  if (head.error || head.status !== 0) return "unversioned";
  const sha = head.stdout.trim();
  const top = git(["rev-parse", "--show-toplevel"]).stdout.trim();
  const prefix = git(["rev-parse", "--show-prefix"]).stdout.trim();
  const scope = ["--", ".", `:(exclude)${prefix}.harness`];
  const changed = git(["diff", "HEAD", "--name-only", "-z", ...scope], top);
  const others = git(["ls-files", "--others", "--exclude-standard", "-z", ...scope], top);
  for (const r of [changed, others]) if (r.error || r.status !== 0) throw new Error(`could not read the git state of ${top}: ${r.error ? r.error.message : (r.stderr ?? "").trim()}`);
  const paths = [...new Set([...changed.stdout.split("\0"), ...others.stdout.split("\0")].filter(Boolean))].sort();
  if (paths.length === 0) return sha;
  /** @param {string} abs @returns {string} */
  const digest = (abs) => {
    try {
      const st = statSync(abs);
      if (!st.isDirectory()) return sha256(readFileSync(abs));
      // an untracked directory git reports as one entry (a nested repository): hash what is in it, without its .git
      return sha256(readdirSync(abs).filter((n) => n !== ".git").sort().map((n) => `${n}:${digest(join(abs, n))}`).join("\n"));
    } catch { return "absent"; }
  };
  return `${sha}+dirty.${sha256(paths.map((p) => `${p}:${digest(join(top, p))}`).join("\n")).slice(0, 12)}`;
}
