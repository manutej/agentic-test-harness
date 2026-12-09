// @ts-check
/**
 * The records only a person or a reviewer can make, in one committed file, so that they travel with the code:
 * `.harness/attested.jsonl`. CI makes its own ledger from its own test run; this file is how a judgement, a review,
 * a retraction, a waiver, a fail-first record and the flake evidence of a quarantine reach CI's gate.
 *
 * The file is a SET, not a chain, so that two branches that each add a record merge (Git's union merge, set by the
 * `.gitattributes` line `harness init` writes): each record carries its own content hash as its id; order does not
 * matter; a record written twice is one record.
 *
 * Laws (docs/ONTOLOGY.md, Evidence > records that travel): AT1 only these kinds; a test result is refused ·
 * AT2 a record whose content does not match its id is refused · AT3 a set: order, duplicates, line endings and blank
 * lines change nothing · AT6 flake evidence is a pair of runs that can only ever justify a quarantine.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { canon, hashOf } from "./canon.mjs";
import { idOf } from "./chain.mjs";

/** @typedef {Record<string, unknown> & { id: string }} AttestedRecord */

/** AT1: the kinds this file may hold. Each is made by a person or a reviewer; none is the result of a test run. */
export const ATTESTED_KINDS = /** @type {const} */ (["judgement", "review", "retract", "waiver", "failfirst", "flake"]);

/** The line `.harness/.gitattributes` holds, so that Git merges the file by union (D4). */
export const UNION_LINE = "attested.jsonl merge=union";

/**
 * AT2: the id a record must have: the hash of everything else in it. Key order and spacing do not change it.
 * @param {Record<string, unknown>} body
 * @returns {string}
 */
export function attestedId(body) {
  const { id: _id, ...rest } = body;
  return hashOf(rest);
}

/**
 * FF1, AT4 (R4): what a fail-first record or flake evidence is about: one obligation, by its id and the statement of
 * its claim (a kept case, by its key). Changing one word of the claim gives another hash.
 * @param {{ claims?: Array<{ id: string, statement: string, obligations: Array<{ id: string }> }> }} contract
 * @param {string} id
 * @returns {string}
 */
export function obligationHash(contract, id) {
  for (const cl of contract.claims ?? []) for (const o of cl.obligations ?? []) if (o.id === id) return hashOf({ id, statement: cl.statement });
  return hashOf({ id, kept: true });
}

/** @param {unknown} v @returns {v is string} */
const text = (v) => typeof v === "string" && v.trim() !== "";
/** AT1 (V2R-10): a real calendar day, YYYY-MM-DD (2099-13-45 is not one). @param {unknown} v */
const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;

/** AT1 (R7, V2R-10): the fields every record may carry, and those of each kind. Anything else is refused by name. */
export const COMMON_FIELDS = ["id", "kind", "contract_sha256", "by", "via", "on", "note", "recorded_in_ci", "ci_env", "from_ledger", "copied_via"];
/** @type {Record<string, string[]>} */
export const KIND_FIELDS = {
  judgement: ["rev", "rev_tops", "target", "verdict"],
  review: ["rev", "rev_tops", "lens", "score", "confidence", "reviewer"],
  retract: ["rev", "retracts", "reason"],
  waiver: ["rev", "target", "marker", "path", "sha256", "reason"],
  failfirst: ["rev", "target", "base_rev", "base_given", "verdict", "cases", "how", "obligation_sha256", "output_sha256", "command", "exit_code", "source"],
  flake: ["target", "cases", "runs", "reason", "obligation_sha256"],
};

/**
 * AT6: the runs a flake record carries: whole ledger records of results of its target, each still matching its own id,
 * none made with an explicit --rev, and at one revision at least two of them.
 * @param {Record<string, unknown>} r
 * @returns {string} what is wrong, or ""
 */
function flakeIssue(r) {
  if (!Array.isArray(r.cases) || r.cases.length === 0 || r.cases.some((c) => typeof c !== "string")) return "a flake record names the cases it shows flaky (cases)";
  if (!Array.isArray(r.runs) || r.runs.length < 2) return "a flake record carries the two or more runs that disagree (runs)";
  /** @type {Map<string, number>} */
  const perRev = new Map();
  /** @type {Set<string>} */
  const ids = new Set();
  for (const x of r.runs) {
    if (x === null || typeof x !== "object" || Array.isArray(x)) return "a run in a flake record is not a record";
    const run = /** @type {Record<string, unknown>} */ (x);
    if (run.kind !== "result") return `a run in a flake record is a ${String(run.kind)}, not a test result`;
    if (run.target !== r.target) return `a run in a flake record is about ${String(run.target)}, not ${String(r.target)}`;
    if (typeof run.id !== "string" || typeof run.prev !== "string" || idOf(run) !== run.id) return "a run in a flake record does not match its own id: it was edited after it was recorded";
    if (run.rev_override === true || typeof run.rev !== "string") return "a run in a flake record was made with an explicit --rev, which is not evidence of a flake";
    // the same run carried twice is one run (M14's spelling in the reader)
    if (ids.has(run.id)) continue;
    ids.add(run.id);
    perRev.set(run.rev, (perRev.get(run.rev) ?? 0) + 1);
  }
  if (![...perRev.values()].some((n) => n >= 2)) return "the runs of a flake record are not two runs at one revision";
  return "";
}

/**
 * AT1: what is wrong with a record's shape, or "" when it is a record this file may hold.
 * @param {Record<string, unknown>} r
 * @returns {string}
 */
export function attestedIssue(r) {
  if (r.kind === "result") return "it is a test result. Results of test runs are made by CI from its own run, never read from this file";
  if (!ATTESTED_KINDS.includes(/** @type {any} */ (r.kind))) return `"${String(r.kind)}" is not a kind this file holds (${ATTESTED_KINDS.join(", ")})`;
  if (!text(r.contract_sha256)) return "it does not say which contract it was made for (contract_sha256)";
  if (!text(r.by)) return "it does not say who made it (by)";
  if (r.via !== "terminal" && r.via !== "no-terminal") return 'it does not say how it was made (via: "terminal" or "no-terminal")';
  if (!isDay(r.on)) return "it does not say on which day it was made (on: YYYY-MM-DD, a real date)";
  // R7 (V2R-10): a field the reader does not know is refused by name: an unread field is how a record could carry meaning nobody checks
  const unknown = Object.keys(r).filter((k) => !COMMON_FIELDS.includes(k) && !(KIND_FIELDS[String(r.kind)] ?? []).includes(k)).sort();
  if (unknown.length) return `it has a field this file does not know: ${unknown.join(", ")}`;
  if (r.from_ledger !== undefined && !(typeof r.from_ledger === "string" && /^[0-9a-f]{64}$/.test(r.from_ledger))) return "from_ledger is the 64-character id of the ledger record it was copied from";
  if (r.copied_via !== undefined && r.copied_via !== "terminal" && r.copied_via !== "no-terminal") return 'copied_via is "terminal" or "no-terminal"';
  for (const k of ["note", "ci_env", "rev", "target", "reason", "marker", "path", "lens", "reviewer", "base_rev", "base_given"]) if (r[k] !== undefined && typeof r[k] !== "string") return `${k} is text`;
  if (r.recorded_in_ci !== undefined && typeof r.recorded_in_ci !== "boolean") return "recorded_in_ci is true or false";
  if (r.kind !== "retract" && !text(r.target) && r.kind !== "review") return "it names no target";
  switch (r.kind) {
    case "judgement": return text(r.rev) && (r.verdict === "pass" || r.verdict === "fail") ? "" : "a judgement needs rev and a verdict of pass or fail";
    case "review": return text(r.rev) && text(r.lens) && text(r.reviewer) && typeof r.score === "number" && typeof r.confidence === "number" ? "" : "a review needs rev, lens, reviewer, score and confidence";
    case "retract": return text(r.retracts) && text(r.reason) ? "" : "a retraction needs retracts (the id it takes back) and a reason";
    case "waiver": return text(r.marker) && text(r.path) && typeof r.sha256 === "string" && /^[0-9a-f]{64}$/.test(r.sha256) && text(r.reason) ? "" : "a waiver needs its marker, its file (path) and that file's sha256, and a reason";
    case "failfirst": {
      // FF1 (R4): bound to its obligation and its failing cases, and says how it is known: observed by `harness run`, or attested by a person
      if (!(text(r.base_rev) && r.verdict === "fail")) return "a fail-first record needs base_rev and verdict fail";
      if (!Array.isArray(r.cases) || r.cases.length === 0 || r.cases.some((c) => typeof c !== "string")) return "a fail-first record names the cases that failed (cases): one made before they were kept is made again (harness run --fail-first, or a person with record --format failfirst)";
      if (typeof r.obligation_sha256 !== "string" || !/^[0-9a-f]{64}$/.test(r.obligation_sha256)) return "a fail-first record names the obligation it is for (obligation_sha256)";
      if (r.how === "observed") return typeof r.output_sha256 === "string" && /^[0-9a-f]{64}$/.test(r.output_sha256) && Array.isArray(r.command) && r.command.length > 0 && r.command.every((x) => typeof x === "string") ? "" : "an observed fail-first record carries what harness run saw (output_sha256 and command)";
      return r.how === "attested" ? "" : 'a fail-first record says how it is known (how: "observed" by harness run, or "attested" by a person)';
    }
    case "flake": return typeof r.obligation_sha256 === "string" && /^[0-9a-f]{64}$/.test(r.obligation_sha256) ? flakeIssue(r) : "a flake record names the obligation it is for (obligation_sha256)";
    default: return "";
  }
}

/**
 * Read the file. Every line that is blank is skipped; a byte-order mark and Windows line endings are ignored (AT3).
 * A line that is not JSON, not a record of a kind this file holds, or whose content does not match its id, is a
 * problem: the caller refuses the gate on it (AT1, AT2). The same record twice is one record.
 * @param {string} file
 * @returns {{ records: AttestedRecord[], problems: string[], digest: string, lines: number }}
 */
export function readAttested(file) {
  return parseAttested(existsSync(file) ? readFileSync(file, "utf8") : "");
}

/**
 * The same, from the file's text (for example the copy in the last commit).
 * @param {string} content
 * @returns {{ records: AttestedRecord[], problems: string[], digest: string, lines: number }}
 */
export function parseAttested(content) {
  /** @type {Map<string, AttestedRecord>} */
  const byId = new Map();
  /** @type {string[]} */
  const problems = [];
  /** @type {Set<string>} */
  const shapes = new Set();
  let lines = 0;
  {
    content.replace(/^\uFEFF/, "").split("\n").forEach((raw, i) => {
      const line = raw.trim();
      if (line === "") return;
      lines++;
      const where = `.harness/attested.jsonl line ${i + 1}`;
      /** @type {unknown} */
      let v;
      // AT3 (V2R-10): a merge without the union attribute leaves conflict markers around intact records
      if (/^(<{7}|={7}|>{7})( |$)/.test(line)) { shapes.add(`raw:${line}`); problems.push(`${where} is a merge conflict marker: remove the marker lines and keep the records on both sides (the file is a set), then a person runs harness lock. Add "${UNION_LINE}" to .harness/.gitattributes so the next merge needs nothing`); return; }
      try { v = JSON.parse(line); } catch { shapes.add(`raw:${line}`); problems.push(`${where} is not valid JSON (a merge or a hand edit cut it?). Remove the line, then have the person make that record again with its harness command`); return; }
      if (v === null || typeof v !== "object" || Array.isArray(v)) { shapes.add(`raw:${line}`); problems.push(`${where} is not a record`); return; }
      const r = /** @type {Record<string, unknown>} */ (v);
      shapes.add(canon(r));
      const what = `${where} (${String(r.kind)}${r.target ? ` ${String(r.target)}` : ""}${r.by ? ` by ${String(r.by)}` : ""})`;
      if (typeof r.id !== "string" || attestedId(r) !== r.id) { problems.push(`${what}: its content does not match its id, so it was edited after it was made (a verdict, a name, a date?). A record is never edited: remove the line, and the person makes the record again with its harness command`); return; }
      const issue = attestedIssue(r);
      if (issue) { problems.push(`${what}: ${issue}. Remove the line`); return; }
      byId.set(r.id, /** @type {AttestedRecord} */ (r));
    });
  }
  return { records: [...byId.values()], problems, digest: hashOf([...shapes].sort()), lines };
}

/**
 * The digest the lock anchors: the same for the same set of lines, whatever their order, spacing or line endings.
 * @param {string} file
 * @returns {string}
 */
export function attestedDigest(file) {
  return readAttested(file).digest;
}

/**
 * The records in the order the gate reads them (AT3: the file's order never matters). A retraction comes after the
 * record it takes back, so reading from the end decides each retraction first (RT3); otherwise by day, then by id.
 * Ids are content hashes, so a retraction can only name a record that existed before it: there are no cycles.
 * @param {AttestedRecord[]} records
 * @returns {AttestedRecord[]}
 */
export function orderAttested(records) {
  const byId = new Map(records.map((r) => [r.id, r]));
  /** @type {Map<string, number>} */
  const depth = new Map();
  /** @param {AttestedRecord} r @param {number} guard @returns {number} */
  const d = (r, guard) => {
    const known = depth.get(r.id);
    if (known !== undefined) return known;
    const t = r.kind === "retract" ? byId.get(String(r.retracts ?? "")) : undefined;
    const v = t && guard < records.length ? d(t, guard + 1) + 1 : 0;
    depth.set(r.id, v);
    return v;
  };
  return [...records].sort((a, b) => d(a, 0) - d(b, 0) || (String(a.on) < String(b.on) ? -1 : String(a.on) > String(b.on) ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Add one record. The file must read cleanly first (as a chain that does not verify cannot be appended to, CH4).
 * Holds the same lock file as a chain append, so two writers cannot interleave. A record already there is not
 * written twice.
 * @param {string} file
 * @param {Record<string, unknown>} body
 * @returns {{ record: AttestedRecord, added: boolean }}
 */
export function appendAttested(file, body) {
  mkdirSync(dirname(file), { recursive: true });
  const lock = file + ".lock";
  let fd = -1;
  for (let attempt = 0; fd < 0; attempt++) {
    try { fd = openSync(lock, "wx"); } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== "EEXIST") throw e;
      try { if (Date.now() - statSync(lock).mtimeMs > 30000) { rmSync(lock, { force: true }); continue; } } catch { continue; }
      if (attempt > 400) throw new Error(`${file} is locked by another harness process (${lock}); if none is running, delete that file`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    const now = readAttested(file);
    if (now.problems.length) throw new Error(`refusing to add to .harness/attested.jsonl while it holds lines that are not good records:\n  ${now.problems.join("\n  ")}`);
    const { id: _id, prev: _prev, ...rest } = body;
    /** @type {AttestedRecord} */
    const record = { ...rest, id: attestedId(rest) };
    const issue = attestedIssue(record);
    if (issue) throw new Error(`internal: refusing to write a record this file may not hold: ${issue}`);
    if (now.records.some((r) => r.id === record.id)) return { record, added: false };
    const before = existsSync(file) ? readFileSync(file, "utf8") : "";
    writeFileSync(file, before + (before !== "" && !before.endsWith("\n") ? "\n" : "") + canon(record) + "\n");
    return { record, added: true };
  } finally {
    closeSync(fd);
    rmSync(lock, { force: true });
  }
}
