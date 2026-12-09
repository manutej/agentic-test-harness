// @ts-check
/**
 * Evidence: turning what a tool printed into records the gate can read. Nothing here runs a test.
 * Every adapter is fail-closed: when a report cannot be understood, the result is an error, never a pass.
 * Laws (the same ids as docs/ONTOLOGY.md): EV1 zero cases is never a pass · EV2 the worst case decides the verdict ·
 *       EV3 a report is grouped by the obligations its test names cite · EV4 a forced target takes every case ·
 *       EV5 only a killed mutant is a kill; everything else that is a real mutant counts against the score ·
 *       EV6 a proof that leans on a forbidden construct is not a pass · EV7 which spellings count as a citation ·
 *       EV8 the revision follows content, not the index · EV9 a proof record is tied to its statement's text ·
 *       EV10 a leading citation on a suite reaches the cases inside it that cite nothing themselves.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256 } from "./canon.mjs";
import { citations, citationForms } from "./contract.mjs";
import { countTestcaseTags, decodeEntities, parseJUnit, reportProducer } from "./junit.mjs";
import { ENGINES } from "./taxonomy.mjs";
import { COMMENT, SYNTAX_OF, blanked, classify, tieStatement } from "./proof.mjs";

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
 * @returns {{ byTarget: Map<string, CaseRef[]>, total: number, uncited: CaseRef[], unknown: string[], duration_ms: number, dropped: number, notes: string[] }}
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
  const jest = reportProducer(xml) === "jest";
  /** VA-8: the suite paths in which some case is named after the innermost suite (a file-level grouping, as jest and mocha write) */
  const fileLevel = new Set(cases.filter((c) => { const s = c.suites[c.suites.length - 1]; return s !== undefined && s.trim() !== "" && (c.name.trim().startsWith(s.trim()) || c.classname.trim().startsWith(s.trim())); }).map((c) => c.suites.join("\u0000")));
  let duration = 0;
  /** @type {Map<string, string[]>} what the reader had to decide about some cases (JU9), with the cases it applies to */
  const why = new Map();
  for (const c of cases) {
    duration += c.time_ms;
    let label = c.classname ? `${c.classname} › ${c.name}` : c.name;
    const own = citationForms(c.name);
    // EV7 (C5): a parameter id in brackets right after the name (pytest's test_x[K1], JUnit's x(int)[1]) cites nothing
    const bare = c.name.replace(/(?<=[^\s\[\]\/>›])\[.*\]$/s, "");
    const whole = citationForms(c.classname ? `${c.classname} › ${bare}` : bare);
    let cited = [...own.leading, ...whole.explicit.filter(plausible), ...whole.identifier.filter(plausible), ...c.claims];
    // EV10: node:test writes a describe block or a parent test as a <testsuite>; its leading citation covers the cases inside
    // that cite nothing themselves. The innermost citing suite counts, and the label names the suites from it inward.
    // VA-8: a suite that is a file-level grouping is not a describe: jest-junit writes one suite per file, named after the
    // file's first describe (its cases carry the describe titles in their own names), and any report in which a case of
    // the suite is named after the suite shows the same grouping. Such a suite's citation reaches nothing.
    if (cited.length === 0 && !jest) {
      const at = c.suites.map((s, k) => citationForms(s).leading.length > 0 && !fileLevel.has(c.suites.slice(0, k + 1).join("\u0000"))).lastIndexOf(true);
      if (at >= 0) {
        cited = citationForms(c.suites[at]).leading;
        label = [c.classname, ...c.suites.slice(at), c.name].filter((x) => x !== "").join(" › ");
      }
    }
    if (c.why) why.set(c.why, [...(why.get(c.why) ?? []), label]);
    const ids = (opts.forcedTarget ? [opts.forcedTarget] : [...new Set(cited)]).filter((id) => !retired.has(id));
    if (ids.length === 0) { uncited.push({ name: label, status: c.status }); continue; }
    for (const id of ids) {
      if (!opts.known.has(id)) { unknown.add(id); continue; }
      const list = byTarget.get(id) ?? [];
      list.push(c.passed_after_retry ? { name: label, status: c.status, passed_after_retry: true } : { name: label, status: c.status });
      byTarget.set(id, list);
    }
  }
  return { byTarget, total: cases.length, uncited, unknown: [...unknown].sort(), duration_ms: duration, dropped: Math.abs(countTestcaseTags(xml) - cases.reduce((n, c) => n + c.attempts, 0)), notes: [...why.entries()].map(([w, names]) => `${w} Case(s): ${names.slice(0, 5).join("; ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`) };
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
 * EV6, PF5: look for constructs that let a proof pass without proving its statement.
 * The built-in markers are looked for in code and strings, not in comments, read with the engine's comment rules
 * (PF5: a word in a comment is not a construct). When the file's comments cannot be told apart (an unterminated
 * comment or string), or the engine has no known syntax, the whole text is searched. The team's own markers
 * (proof.forbid) are plain text searched everywhere, comments included: they may be meant for comments.
 * @param {string} engine
 * @param {string} text proof source
 * @param {string[]} [extra] more text to report, from config; it adds to the built-in list and cannot shorten it
 * @param {string} [path] the file's name: a TLA+ .cfg is read with the configuration's rules
 * @param {Record<string, import("./taxonomy.mjs").EngineDef>} [table] the engines, built-in and declared (CF3)
 * @returns {string[]} what was found; empty means the scan is clean
 */
export function scanProof(engine, text, extra = [], path = "", table = ENGINES) {
  const policy = table[engine] ?? ENGINES.other;
  const syntax = SYNTAX_OF[engine] ?? "";
  const r = classify(syntax === "tla" && /\.cfg$/i.test(path) ? "tlacfg" : syntax, text);
  const code = r.ok ? blanked(text, r.kinds, [COMMENT]) : text;
  const found = policy.forbid.filter((tok) => code.includes(tok));
  for (const tok of new Set(extra)) if (!found.includes(tok) && text.includes(tok)) found.push(tok);
  for (const [name, source] of policy.patterns) if (!found.includes(name) && new RegExp(source, "u").test(code)) found.push(name);
  return found;
}

/** PF4: the version of the scanning rules; it changes whenever the way the scan reads a source changes. */
export const SCAN_RULES = "scan/3";

/**
 * PF4: a fingerprint of everything the scan looked for: the rules' version, the built-in markers and the team's
 * own. A record made with another list was not scanned for what is forbidden now.
 * @param {string} engine
 * @param {string[]} [extra]
 * @param {Record<string, import("./taxonomy.mjs").EngineDef>} [table] the engines, built-in and declared (CF3)
 * @returns {string}
 */
export function scanListHash(engine, extra = [], table = ENGINES) {
  const policy = table[engine] ?? ENGINES.other;
  return sha256(JSON.stringify([SCAN_RULES, engine, [...policy.forbid].sort(), policy.patterns, [...new Set(extra)].sort()]));
}

/**
 * EV9, PF1: a proof record is tied to its statement only if the statement is a declaration the checker elaborates
 * in one of the proof files (see tieStatement in proof.mjs). White space is free; nothing else is forgiven.
 * @param {string} statement
 * @param {string[]} sources
 * @param {string} [engine] the engine's syntax decides what counts as code; without one only token boundaries are checked
 * @returns {boolean}
 */
export function statementInSources(statement, sources, engine = "other") {
  return tieStatement(engine, statement, sources.map((text, i) => ({ path: `source ${i + 1}`, text }))).found;
}

/**
 * The revision evidence is bound to: a fingerprint of the CONTENT of every file git tracks or would track
 * (tracked, staged or not, and untracked-but-not-ignored), anywhere in the repository, outside this root's .harness/
 * and outside the harness files of any other .harness/ folder (another package's `init --here`).
 * EV8: it follows content, not history. Committing, staging, or committing only .harness/ does not move it; editing,
 * adding or deleting a file does; a clean checkout of the same content has the same revision; files git was told to
 * stop watching (skip-worktree, assume-unchanged) are hashed anyway; a git failure is an error, never a clean tree.
 * Outside git the answer is "unversioned".
 * @param {string} cwd
 * @returns {string}
 */
export function currentRev(cwd) {
  return revisionOf(cwd).rev;
}

/**
 * The revision, and a short digest per top-level entry of the repository (W-8): when evidence goes stale, comparing
 * two of these names what changed ("reports/", "gate.json") instead of only saying that something did.
 * @param {string} cwd
 * @returns {{ rev: string, tops: Record<string, string> | null }}
 */
export function revisionOf(cwd) {
  /** @param {string[]} args @param {string} [dir] @param {string} [input] */
  const git = (args, dir = cwd, input) => spawnSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, input });
  const inside = git(["rev-parse", "--is-inside-work-tree"]);
  if (inside.error || inside.status !== 0 || inside.stdout.trim() !== "true") return { rev: "unversioned", tops: null };
  const top = git(["rev-parse", "--show-toplevel"]).stdout.trim();
  const prefix = git(["rev-parse", "--show-prefix"]).stdout.trim();
  // X-9: this harness's own folder is outside the revision (nothing else may live there: the gate refuses strays).
  // Another package's harness (init --here) is outside it too, but only its own files: anything else hidden there is code.
  const scope = revisionScope(prefix);
  /** @param {string[]} args @param {string} [input] @returns {string} */
  const run = (args, input) => {
    const r = git(args, top, input);
    if (r.error || r.status !== 0) throw new Error(`could not read the git state of ${top}: ${r.error ? r.error.message : (r.stderr ?? "").trim()}`);
    return r.stdout;
  };
  /** path -> content id (git's blob id for ordinary files) */
  /** @type {Map<string, string>} */
  const state = new Map();
  /** @type {string[]} */
  const links = [];
  /** @type {string[]} */
  const submodules = [];
  for (const e of run(["ls-files", "-s", "-z", ...scope]).split("\0")) {
    const tab = e.indexOf("\t");
    if (tab < 0) continue;
    const [mode, id] = e.slice(0, tab).split(" ");
    state.set(e.slice(tab + 1), id);
    if (mode === "120000") links.push(e.slice(tab + 1));
    if (mode === "160000") submodules.push(e.slice(tab + 1));
  }
  // X-13: a checked-out submodule counts by its own content, read the way this function reads the top level:
  // its ignored files stay out, its untracked sources count (git's own diff does not report those)
  for (const p of submodules) {
    const abs = join(top, p);
    const own = git(["rev-parse", "--show-toplevel"], abs);
    if (own.status !== 0 || own.stdout.trim() === "" || realpathSync(own.stdout.trim()) !== realpathSync(abs)) continue; // not checked out: its commit id stands
    state.set(p, `sub:${revisionOf(abs).rev}`);
  }
  const changed = run(["diff-files", "--name-only", "-z", ...scope]).split("\0");
  const others = run(["ls-files", "--others", "--exclude-standard", "-z", ...scope]).split("\0");
  const hidden = run(["ls-files", "-v", "-z", ...scope]).split("\0").filter((l) => l.length > 2 && (l[0] === "S" || (l[0] >= "a" && l[0] <= "z"))).map((l) => l.slice(2));
  /** @param {string} abs @returns {string} */
  const digestDir = (abs) => sha256(readdirSync(abs).filter((n) => n !== ".git").sort().map((n) => {
    const child = join(abs, n);
    try { return `${n}:${statSync(child).isDirectory() ? digestDir(child) : sha256(readFileSync(child))}`; } catch { return `${n}:absent`; }
  }).join("\n"));
  /** @type {string[]} */
  const plain = [];
  const subs = new Set(submodules);
  for (const p of new Set([...changed, ...others, ...hidden, ...links].filter((x) => x && !subs.has(x)))) {
    const abs = join(top, p);
    /** @type {import("node:fs").Stats} */
    let st;
    try { st = lstatSync(abs); } catch { state.delete(p); continue; } // deleted in the working tree
    if (st.isSymbolicLink()) state.set(p, `link:${sha256(readlinkSync(abs))}`);
    else if (st.isDirectory()) state.set(p, `dir:${digestDir(abs)}`); // an untracked nested repository shows up as one entry
    else if (p.includes("\n")) {
      // X-12: git hash-object cannot take this name on stdin; its blob id is computed the way git does, so staging changes nothing
      const bytes = readFileSync(abs);
      const format = git(["rev-parse", "--show-object-format"], top).stdout.trim() === "sha256" ? "sha256" : "sha1";
      state.set(p, createHash(format).update(`blob ${bytes.length}\0`).update(bytes).digest("hex"));
    }
    else plain.push(p);
  }
  if (plain.length) {
    // git computes the id exactly as it would store the file (line-ending rules included), so staging or committing later changes nothing
    const ids = run(["hash-object", "--stdin-paths"], plain.join("\n") + "\n").split("\n").filter(Boolean);
    if (ids.length !== plain.length) throw new Error(`could not read the git state of ${top}: hash-object answered ${ids.length} of ${plain.length} paths`);
    plain.forEach((p, i) => state.set(p, ids[i]));
  }
  return revOfState(state);
}

/** X-9: the paths a revision covers: everything but this harness's own folder and other harnesses' own files. @param {string} prefix @returns {string[]} */
function revisionScope(prefix) {
  const harnessFiles = ["contract.json", "config.json", "ledger.jsonl", "kept.jsonl", "quarantine.json", "lock.json", "GATE.md", "gate.json", "MAP.md", "INDEX.md", ".gitignore", ".gitattributes", "attested.jsonl", "*.lock", "packs/**", "tnh/**"];
  return ["--", ".", `:(exclude)${prefix}.harness`, ...harnessFiles.map((f) => `:(exclude,glob)**/.harness/${f}`)];
}

/** The revision and its per-top digests from the content id of each path. @param {Map<string, string>} state @returns {{ rev: string, tops: Record<string, string> }} */
function revOfState(state) {
  const sorted = [...state.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
  const text = sorted.map(([p, id]) => `${p}\0${id}`).join("\n");
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const [p, id] of sorted) {
    const cut = p.indexOf("/");
    const top = cut === -1 ? p : p.slice(0, cut + 1);
    groups.set(top, [...(groups.get(top) ?? []), `${p}\0${id}`]);
  }
  const tops = Object.fromEntries([...groups.entries()].map(([t, lines]) => [t, sha256(lines.join("\n")).slice(0, 12)]));
  return { rev: `tree.${sha256(text).slice(0, 24)}`, tops };
}

/**
 * FF1 (V4L-2): the revision the gate would read from a clean checkout of a commit, computed from Git without checking
 * it out: the commit's tree read into a scratch index and listed with the same scope as revisionOf; a symbolic link
 * by its target, a submodule by its commit id (as revisionOf does for one not checked out). Null when `given` does
 * not name a commit (a planted bug described in words, say).
 * @param {string} cwd
 * @param {string} given
 * @returns {{ rev: string, commit: string } | null}
 */
export function revisionOfCommit(cwd, given) {
  /** @param {string[]} args @param {Record<string, string>} [env] @param {string} [dir] */
  const git = (args, env = {}, dir = cwd) => spawnSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, ...env } });
  if (given.trim() === "" || given.startsWith("-")) return null;
  const c = git(["rev-parse", "--verify", "--quiet", `${given}^{commit}`]);
  if (c.error || c.status !== 0) return null;
  const commit = c.stdout.trim();
  const top = git(["rev-parse", "--show-toplevel"]).stdout.trim();
  const prefix = git(["rev-parse", "--show-prefix"]).stdout.trim();
  const dir = mkdtempSync(join(tmpdir(), "ath-rev-"));
  try {
    const env = { GIT_INDEX_FILE: join(dir, "index") };
    const must = (/** @type {ReturnType<typeof git>} */ r) => { if (r.error || r.status !== 0) throw new Error(`could not read commit ${commit} of ${top}: ${r.error ? r.error.message : (r.stderr ?? "").trim()}`); return r.stdout; };
    must(git(["read-tree", commit], env, top));
    /** @type {Map<string, string>} */
    const state = new Map();
    for (const e of must(git(["ls-files", "-s", "-z", ...revisionScope(prefix)], env, top)).split("\0")) {
      const tab = e.indexOf("\t");
      if (tab < 0) continue;
      const [mode, id] = e.slice(0, tab).split(" ");
      const path = e.slice(tab + 1);
      if (mode === "120000") {
        const t = spawnSync("git", ["cat-file", "blob", id], { cwd: top, maxBuffer: 1024 * 1024 * 1024 });
        if (t.error || t.status !== 0) throw new Error(`could not read the link ${path} of commit ${commit}`);
        state.set(path, `link:${sha256(t.stdout)}`);
      } else state.set(path, id);
    }
    return { rev: revOfState(state).rev, commit };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
