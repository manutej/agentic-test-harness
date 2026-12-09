#!/usr/bin/env node
// @ts-check
/**
 * harness — the deterministic half of the agentic test harness.
 * Agents write claims, checks, proofs and mutants. This CLI records what the tools printed and decides.
 * It calls no model, opens no network connection and runs nothing unless you use `run`.
 * Zero dependencies, Node 18+. Exit codes: 0 commit/ok · 1 internal error · 2 reject · 3 invalid/refused · 5 halt.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { hashOf, sha256 } from "./lib/canon.mjs";
import { appendChain, containsHead, headOf, readChain, verifyChain } from "./lib/chain.mjs";
import { KEPT_KEY, checkSignature, citationHint, contractHash, isDate, needsEvidence, normaliseContract, obligationsOf, statementHash, validateContract } from "./lib/contract.mjs";
import { decide, flakeEvidence, judgeProof, nameKey } from "./lib/gate.mjs";
import { changedSources, leanSources, pinLean, toolchainText } from "./lib/leanpin.mjs";
import { BUILD_PREFIX, scanBuildTime } from "./lib/leantrip.mjs";
import { countsOf, groupJUnit, mutationScore, readMutationElements, readPitXml, revisionOf, revisionOfCommit, scanListHash, scanProof, verdictOf } from "./lib/ledger.mjs";
import { decodeEntities, parseJUnit } from "./lib/junit.mjs";
import { findProgram, insideFolder, isScript, versionOf } from "./lib/program.mjs";
import { leanAxioms, nearestLine, smtChecks, tieStatement } from "./lib/proof.mjs";
import { addPack, allItems, capture, exportPack, loadPacks, search } from "./lib/packs.mjs";
import { proofSummary, renderGate, renderGuide, renderIndex, renderMap } from "./lib/report.mjs";
import { BINS, ENGINES as BUILTIN_ENGINES, EXIT, ORACLES, PACK_KINDS, checkEngineDefs, checkerListIssues, checkerOf, enginesOf, isOneOf } from "./lib/taxonomy.mjs";
import { exportTnh } from "./lib/tnh.mjs";
import { UNION_LINE, appendAttested, obligationHash, parseAttested, readAttested } from "./lib/attest.mjs";

/** @typedef {import("./lib/types.mjs").Contract} Contract */
/** @typedef {import("./lib/types.mjs").Config} Config */
/** @typedef {import("./lib/chain.mjs").ChainRecord} ChainRecord */
/** @typedef {Record<string, string | boolean | string[]>} Flags */

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** A named refusal: the inputs are not acceptable. Exit 3. */
class Refusal extends Error {
  /** @param {string | string[]} lines */
  constructor(lines) {
    super(Array.isArray(lines) ? lines.join("\n") : lines);
    this.lines = Array.isArray(lines) ? lines : [lines];
  }
}

/** Options that take no value. */
const BOOL_FLAGS = new Set(["strict", "json", "check", "timed-out", "help", "with-ledger", "here", "from-ledger", "fail-first"]);
/** Options that take exactly one value (some may be repeated). Anything else is refused: a typo must never be silently dropped. */
const VALUE_FLAGS = new Set(["root", "as-of", "rev", "by", "format", "file", "target", "seed", "author", "tool", "tool-version", "command", "exit-code", "output-file", "expect", "expect-all", "engine", "proof-file",
  "killed", "survived", "timeout", "no-coverage", "scope", "lens", "score", "confidence", "reviewer", "note", "base-rev", "verdict", "timeout-ms", "title", "origin", "oracle", "approved-by", "bin",
  "key", "reason", "owner", "expires", "kind", "id", "summary", "tags", "from", "pack", "out", "before", "as", "to", "killing", "marker", "axioms-file"]);

/**
 * @param {string[]} argv
 * @returns {{ pos: string[], flags: Flags, rest: string[] }}
 */
export function parseArgs(argv) {
  /** @type {string[]} */
  const pos = [];
  /** @type {Flags} */
  const flags = {};
  const cut = argv.indexOf("--");
  const head = cut === -1 ? argv : argv.slice(0, cut);
  const rest = cut === -1 ? [] : argv.slice(cut + 1);
  for (let i = 0; i < head.length; i++) {
    const a = head[i];
    if (a === "-h") { flags.help = true; continue; }
    if (!a.startsWith("--")) { pos.push(a); continue; }
    const eq = a.indexOf("=");
    const k = eq === -1 ? a.slice(2) : a.slice(2, eq);
    if (BOOL_FLAGS.has(k)) {
      if (eq !== -1) throw new Refusal(`--${k} takes no value`);
      flags[k] = true;
      continue;
    }
    if (!VALUE_FLAGS.has(k)) throw new Refusal(`unknown option --${k}. Run \`harness help\`.`);
    // X5: a value flag takes the next token whatever it looks like, so `--expect "--- PASS"` and `--exit-code -1` both work
    /** @type {string | undefined} */
    const v = eq !== -1 ? a.slice(eq + 1) : head[++i];
    if (v === undefined) throw new Refusal(`--${k} needs a value`);
    // names and notes end up in reports people read: a line break or control character in one could forge a heading there
    if (k !== "expect" && /[\u0000-\u001f\u007f]/.test(v)) throw new Refusal(`--${k} must be a single line of plain text`);
    const prev = flags[k];
    flags[k] = prev === undefined || prev === true ? v : Array.isArray(prev) ? [...prev, v] : [/** @type {string} */ (prev), v];
  }
  return { pos, flags, rest };
}

/** @param {Flags} f @param {string} k @returns {string | undefined} */
const opt = (f, k) => { const v = f[k]; return typeof v === "string" ? v : Array.isArray(v) ? v[v.length - 1] : undefined; };
/** @param {Flags} f @param {string} k @returns {string} */
const req = (f, k) => { const v = opt(f, k); if (v === undefined || v.trim() === "") throw new Refusal(`--${k} is required`); return v; };
/** @param {Flags} f @param {string} k @returns {string[]} */
const many = (f, k) => { const v = f[k]; return Array.isArray(v) ? v : typeof v === "string" ? [v] : []; };
/** @param {Flags} f @param {string} k @returns {number} */
const num = (f, k) => { const n = Number(req(f, k)); if (!Number.isFinite(n)) throw new Refusal(`--${k} must be a number`); return n; };
/** @param {...string} lines */
const say = (...lines) => { for (const l of lines) process.stdout.write(l + "\n"); };

/** @param {string} root */
function paths(root) {
  const dir = join(root, ".harness");
  return {
    dir, contract: join(dir, "contract.json"), config: join(dir, "config.json"), ledger: join(dir, "ledger.jsonl"), kept: join(dir, "kept.jsonl"),
    quarantine: join(dir, "quarantine.json"), lock: join(dir, "lock.json"), gateMd: join(dir, "GATE.md"), gateJson: join(dir, "gate.json"),
    mapMd: join(dir, "MAP.md"), indexMd: join(dir, "INDEX.md"), packs: join(dir, "packs"),
    attested: join(dir, "attested.jsonl"), attributes: join(dir, ".gitattributes"),
  };
}

/** @param {string} file @returns {unknown} */
function readJson(file) {
  if (!existsSync(file)) throw new Refusal(`${file} is missing`);
  try { return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch (e) { throw new Refusal(`${file} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`); }
}

/** @param {boolean} strict @returns {Config} */
export function defaultConfig(strict) {
  return {
    format: "ath-config/v1",
    reuse: { require: strict ? "require" : "warn" },
    calibration: { fail_first: strict ? "require" : "warn", mutation: { required: strict, min_score: 0.6 }, min_runs: strict ? 2 : 1 },
    review: { required: strict, min_reviewers: 1, tau: 0.75, weights: {} },
    generated: { require_seed: true },
    proof: { forbid: {} },
    evidence: { uncited_failures: strict ? "require" : "warn" },
  };
}

/**
 * CF1: every key config.json may hold. "leaf" is a value, "map" an open map (any key), an object a closed section.
 * @type {Record<string, any>}
 */
export const CONFIG_SHAPE = {
  // VA-16: an editor may be pointed at the schema; the gate reads nothing from it
  $schema: "leaf",
  format: "leaf",
  reuse: { require: "leaf" },
  calibration: { fail_first: "leaf", min_runs: "leaf", mutation: { required: "leaf", min_score: "leaf" } },
  review: { required: "leaf", min_reviewers: "leaf", tau: "leaf", weights: "map" },
  generated: { require_seed: "leaf" },
  evidence: { uncited_failures: "leaf", require_run: "leaf" },
  proof: { forbid: "map", engines: "map", other_checkers: "leaf", require_run: "leaf", unpinned: "leaf" },
};

/**
 * W-5: the settings as "path = value" lines, so a change can be named key by key.
 * @param {unknown} v
 * @param {string} [where]
 * @returns {Map<string, string>}
 */
function flatSettings(v, where = "config") {
  /** @type {Map<string, string>} */
  const out = new Map();
  if (v !== null && typeof v === "object" && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) for (const [p, s] of flatSettings(x, `${where}.${k}`)) out.set(p, s);
  else out.set(where, JSON.stringify(v));
  return out;
}

/**
 * The settings that differ between a locked config and the current one, named, or null when the lock cannot say.
 * @param {unknown} locked
 * @param {Config} now
 * @returns {string[] | null}
 */
function changedSettings(locked, now) {
  if (locked === null || typeof locked !== "object") return null;
  const a = flatSettings(locked);
  const b = flatSettings(now);
  return [...new Set([...a.keys(), ...b.keys()])].sort().filter((k) => a.get(k) !== b.get(k)).map((k) => `${k} ${a.get(k) ?? "(unset)"} -> ${b.get(k) ?? "(unset)"}`);
}

/**
 * LK4 (V4L-1): whether a setting's new value is weaker than its old one (the gate accepts more), for the settings
 * whose direction is known; an unset optional setting has its default. Values are as flatSettings gives them (JSON).
 * @param {string} key @param {string | undefined} was @param {string | undefined} now
 * @returns {boolean}
 */
function relaxedSetting(key, was, now) {
  const dflt = /** @type {Record<string, unknown>} */ ({ "config.proof.require_run": true, "config.evidence.require_run": true, "config.proof.unpinned": "list", "config.proof.other_checkers": [] });
  const val = (/** @type {string | undefined} */ s) => { if (s === undefined) return dflt[key]; try { return JSON.parse(s); } catch { return undefined; } };
  const a = val(was), b = val(now);
  const three = ["off", "warn", "require"];
  if (["config.reuse.require", "config.calibration.fail_first", "config.evidence.uncited_failures"].includes(key)) return three.indexOf(String(b)) < three.indexOf(String(a));
  if (["config.calibration.mutation.required", "config.review.required", "config.generated.require_seed", "config.proof.require_run", "config.evidence.require_run"].includes(key)) return a === true && b === false;
  if (["config.calibration.mutation.min_score", "config.calibration.min_runs", "config.review.min_reviewers", "config.review.tau"].includes(key)) return typeof a === "number" && typeof b === "number" && b < a;
  if (key === "config.proof.unpinned") return a === "refuse" && b !== "refuse";
  // fewer extra markers is weaker; more checkers of engine other is weaker
  if (key.startsWith("config.proof.forbid.")) return (Array.isArray(a) ? a : []).some((t) => !(Array.isArray(b) ? b : []).includes(t));
  if (key === "config.proof.other_checkers") return (Array.isArray(b) ? b : []).some((t) => !(Array.isArray(a) ? a : []).includes(t));
  return false;
}

/** @param {string} root @returns {Config} */
function loadConfig(root) {
  const p = paths(root);
  const d = defaultConfig(false);
  if (!existsSync(p.config)) return d;
  const raw = /** @type {Record<string, any>} */ (readJson(p.config));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Refusal("config.json must be a JSON object");
  // CF1: a misspelt key would be dropped and the lenient default would apply in its place, so every key is known or refused
  /** @type {string[]} */
  const unknown = [];
  /** @param {Record<string, any>} obj @param {Record<string, any>} shape @param {string} where */
  const walk = (obj, shape, where) => {
    for (const [k, v] of Object.entries(obj)) {
      const path = `${where}.${k}`;
      if (!Object.hasOwn(shape, k)) { unknown.push(`${path} is not a setting (misspelt?). Settings: ${Object.keys(shape).join(", ")}`); continue; }
      if (v === null) { unknown.push(`${path} is null: give a value, or leave the key out for the default`); continue; }
      if (shape[k] === "leaf") continue;
      if (typeof v !== "object" || Array.isArray(v)) { unknown.push(`${path} must be an object`); continue; }
      if (shape[k] !== "map") walk(v, shape[k], path);
    }
  };
  walk(raw, CONFIG_SHAPE, "config");
  if (unknown.length) throw new Refusal([...unknown, "Fix .harness/config.json: the gate never guesses what a setting meant."]);
  /** @type {Config} */
  const c = {
    format: "ath-config/v1",
    reuse: { require: raw.reuse?.require ?? d.reuse.require },
    calibration: { fail_first: raw.calibration?.fail_first ?? d.calibration.fail_first, mutation: { required: raw.calibration?.mutation?.required ?? d.calibration.mutation.required, min_score: raw.calibration?.mutation?.min_score ?? d.calibration.mutation.min_score }, min_runs: raw.calibration?.min_runs ?? 1 },
    review: { required: raw.review?.required ?? d.review.required, min_reviewers: raw.review?.min_reviewers ?? d.review.min_reviewers, tau: raw.review?.tau ?? d.review.tau, weights: raw.review?.weights ?? {} },
    generated: { require_seed: raw.generated?.require_seed ?? d.generated.require_seed },
    proof: { forbid: raw.proof?.forbid ?? {}, ...(raw.proof?.engines !== undefined ? { engines: raw.proof.engines } : {}), ...(raw.proof?.other_checkers !== undefined ? { other_checkers: raw.proof.other_checkers } : {}), ...(raw.proof?.require_run !== undefined ? { require_run: raw.proof.require_run } : {}), ...(raw.proof?.unpinned !== undefined ? { unpinned: raw.proof.unpinned } : {}) },
    evidence: { uncited_failures: raw.evidence?.uncited_failures ?? "warn", ...(raw.evidence?.require_run !== undefined ? { require_run: raw.evidence.require_run } : {}) },
  };
  const three = ["off", "warn", "require"];
  /** @type {string[]} */
  const bad = [];
  if (raw.format !== "ath-config/v1") bad.push('config.format must be "ath-config/v1"');
  if (!three.includes(c.reuse.require)) bad.push("config.reuse.require must be off, warn or require");
  if (!three.includes(c.calibration.fail_first)) bad.push("config.calibration.fail_first must be off, warn or require");
  if (!three.includes(c.evidence?.uncited_failures ?? "")) bad.push("config.evidence.uncited_failures must be off, warn or require");
  if (typeof c.calibration.mutation.required !== "boolean") bad.push("config.calibration.mutation.required must be true or false");
  if (!(typeof c.calibration.mutation.min_score === "number" && c.calibration.mutation.min_score >= 0 && c.calibration.mutation.min_score <= 1)) bad.push("config.calibration.mutation.min_score must be between 0 and 1");
  if (!(Number.isInteger(c.calibration.min_runs) && Number(c.calibration.min_runs) >= 1 && Number(c.calibration.min_runs) <= 20)) bad.push("config.calibration.min_runs must be a whole number from 1 to 20");
  if (typeof c.review.required !== "boolean") bad.push("config.review.required must be true or false");
  if (!(Number.isInteger(c.review.min_reviewers) && c.review.min_reviewers >= 1)) bad.push("config.review.min_reviewers must be a whole number, 1 or more");
  if (!(typeof c.review.tau === "number" && c.review.tau > 0 && c.review.tau < 1)) bad.push("config.review.tau must be strictly between 0 and 1");
  if (typeof c.generated.require_seed !== "boolean") bad.push("config.generated.require_seed must be true or false");
  if (c.review.weights === null || typeof c.review.weights !== "object" || Object.values(c.review.weights).some((w) => typeof w !== "number" || w < 0)) bad.push("config.review.weights must map lens names to non-negative numbers");
  const forbid = c.proof?.forbid;
  if (forbid === null || typeof forbid !== "object" || Array.isArray(forbid) || Object.values(forbid).some((v) => !Array.isArray(v) || v.some((t) => typeof t !== "string" || t.length < 2))) bad.push("config.proof.forbid must map an engine name to a list of strings of 2 or more characters");
  // CF3 (P-11): engines a team declares, checked before anything uses them
  const engineIssues = checkEngineDefs(raw.proof?.engines);
  bad.push(...engineIssues);
  // PF9 (VP-2): engine other runs only the checkers the team names, never a built-in engine's
  if (raw.proof?.other_checkers !== undefined) bad.push(...checkerListIssues(raw.proof.other_checkers, "config.proof.other_checkers"));
  // PF8 (VP-4): true (the default) unless a person relaxes it; every report prints it
  if (raw.proof?.require_run !== undefined && typeof raw.proof.require_run !== "boolean") bad.push("config.proof.require_run must be true or false");
  if (raw.evidence?.require_run !== undefined && typeof raw.evidence.require_run !== "boolean") bad.push("config.evidence.require_run must be true or false");
  if (raw.$schema !== undefined && typeof raw.$schema !== "string") bad.push("config.$schema must be text (a path or URL of the schema, for an editor)");
  // PF10 (D4): list (the default) or refuse a proof nothing asked the checker about
  if (raw.proof?.unpinned !== undefined && !["list", "refuse"].includes(raw.proof.unpinned)) bad.push('config.proof.unpinned must be "list" or "refuse"');
  const ENGINES = enginesOf(engineIssues.length ? undefined : c);
  // CF2 (P-6): a misspelt engine (lean for lean4) would add markers to nothing, silently
  if (!(forbid === null || typeof forbid !== "object" || Array.isArray(forbid))) for (const k of Object.keys(forbid)) if (!Object.hasOwn(ENGINES, k)) bad.push(`config.proof.forbid.${k}: ${k} is not an engine. Engines: ${Object.keys(ENGINES).join(", ")}`);
  if (bad.length) throw new Refusal(bad);
  return c;
}

/**
 * @param {string} root
 * @returns {Contract}
 */
function loadContract(root) {
  const p = paths(root);
  if (!existsSync(p.contract)) throw new Refusal([`no contract at ${p.contract}.`, "Run this from your repository (any folder inside it), or pass --root <repo>. Use `harness init` only to start a harness in a repository that has none."]);
  const doc = normaliseContract(readJson(p.contract));
  const issues = validateContract(doc, enginesOf(loadConfig(root)));
  if (issues.length) throw new Refusal(["the contract is not valid:", ...issues.map((i) => `  ${i.law} ${i.where}: ${i.message}`)]);
  return /** @type {Contract} */ (doc);
}

/**
 * Library functions throw plain errors for bad input; at the command line those are refusals, not crashes.
 * @template T
 * @param {() => T} f
 * @returns {T}
 */
function refusing(f) {
  try { return f(); } catch (e) { throw new Refusal(e instanceof Error ? e.message : String(e)); }
}

/**
 * Signing, retiring a kept case and judging a policy obligation are a person's acts. Without a terminal they are refused.
 * HARNESS_SIGN_NONINTERACTIVE=1 is the switch tests and demos use; whatever is done through it is marked and the gate reports it.
 * @param {string} what
 * @returns {"terminal" | "no-terminal"}
 */
function personOnly(what) {
  if (process.stdin.isTTY) return "terminal";
  if (process.env.HARNESS_SIGN_NONINTERACTIVE === "1") return "no-terminal";
  // W-11: say what to do next: the same command, for a person to type
  const line = process.argv.slice(2).map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `"${a.replace(/(["\\$`])/g, "\\$1")}"`)).join(" ");
  throw new Refusal([`${what} needs a person at a terminal.`, "An agent must not do this: it is one of the few things in this harness that only a human gives.", `Ask a person to run, in a terminal: harness ${line}`]);
}

/**
 * A question to the person at the terminal. Resolves to the line typed, or null when the input ends first (Ctrl-D, a
 * closed pipe), so an unanswered question is a refusal and never a silent exit 0 (V3-8).
 * @param {string} question
 * @returns {Promise<string | null>}
 */
function ask(question) {
  return new Promise((res) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let answered = false;
    rl.on("close", () => { if (!answered) { process.stdout.write("\n"); res(null); } });
    rl.question(question, (a) => { answered = true; rl.close(); res(a); });
  });
}

/** @param {string} p @returns {string} */
const realOf = (p) => { try { return realpathSync(p); } catch { return p; } };

/**
 * X10: run from a subfolder, a command finds the project by walking up to the nearest .harness/.
 * `init` creates the harness at the top of the Git repository (or here, outside Git or with --here), unless
 * one already exists above. `help` and `guide` stay where they are.
 * @param {string} cwd
 * @param {string | undefined} cmd
 * @returns {string}
 */
function findRoot(cwd, cmd, here = false) {
  if (cmd === "help" || cmd === undefined || cmd === "guide") return cwd;
  // init --here: one harness for this folder alone (a package inside a larger repository)
  if (cmd === "init" && here) return cwd;
  const git = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" });
  const top = git.status === 0 && git.stdout.trim() !== "" ? resolve(git.stdout.trim()) : "";
  // R-9: inside a Git repository the walk stops at its top: a harness above it belongs to another project
  for (let dir = cwd; ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".harness", "contract.json"))) return dir;
    if (dirname(dir) === dir || (top !== "" && realOf(dir) === realOf(top))) break;
  }
  if (cmd !== "init") return top || cwd;
  // a new harness belongs at the top of the repository, wherever the command was typed
  return top || cwd;
}

/**
 * The revision, or a refusal when git cannot be read (never a silent "clean").
 * @param {string} root
 * @param {Flags} flags
 * @returns {string}
 */
function revOf(root, flags) {
  return revDetailOf(root, flags).rev;
}

/**
 * The revision and, when it was read from Git, a digest per top-level entry (W-8: to name what changed later).
 * @param {string} root
 * @param {Flags} flags
 * @returns {{ rev: string, tops: Record<string, string> | null }}
 */
function revDetailOf(root, flags) {
  const given = opt(flags, "rev");
  if (given === undefined) return refusing(() => revisionOf(root));
  // X11: "unversioned" switches the gate to judging the latest run only; inside Git that would hide a flake
  if (given === "unversioned" && revisionOf(root).rev !== "unversioned") throw new Refusal(["--rev unversioned is reserved for a folder outside Git: here it would judge only the latest run and hide a flake.", "Leave --rev out: the revision is read from the code."]);
  return { rev: given, tops: null };
}

/** @param {string} root */
function packRoots(root) {
  return [join(SKILL_DIR, "packs"), paths(root).packs];
}

/**
 * @param {string} file
 * @param {string} label
 * @param {string[]} refusals
 * @returns {ChainRecord[]}
 */
function loadChain(file, label, refusals) {
  const { records, errors } = readChain(file);
  refusals.push(...errors, ...verifyChain(records, label));
  return records;
}

/** @param {Flags} flags @returns {string} */
function asOfOf(flags) {
  const v = opt(flags, "as-of") ?? new Date().toISOString().slice(0, 10);
  if (!isDate(v)) throw new Refusal("--as-of must be a real date, YYYY-MM-DD");
  return v;
}

/**
 * quarantine.json as written, or an empty list when there is none.
 * @param {string} file
 * @returns {any}
 */
function readQuarantine(file) {
  return existsSync(file) ? readJson(file) : [];
}

/**
 * Everything the gate needs, with every reason the inputs cannot be trusted.
 * @param {string} root
 * @param {Flags} flags
 */
function loadAll(root, flags) {
  const p = paths(root);
  const contract = loadContract(root);
  const config = loadConfig(root);
  /** @type {string[]} */
  const refusals = [];
  const ledger = loadChain(p.ledger, "ledger", refusals);
  const kept = loadChain(p.kept, "kept", refusals);
  /** @type {import("./lib/gate.mjs").Quarantine[]} */
  const quarantine = [];
  const qList = readQuarantine(p.quarantine);
  if (!Array.isArray(qList)) refusals.push("quarantine.json must be a list");
  else {
    qList.forEach((e, i) => {
      const where = `quarantine.json[${i}]${e && typeof e.target === "string" ? ` (${e.target})` : ""}`;
      if (!e || typeof e !== "object" || typeof e.target !== "string" || typeof e.reason !== "string" || e.reason.trim() === "" || typeof e.owner !== "string" || e.owner.trim() === "" || !isDate(e.expires)) refusals.push(`${where} needs target, reason, owner and a real expires date`);
      // Q1: an entry says when it was added, how (at a terminal or through the test switch) and which cases it sets aside.
      // Entries written before these fields existed are refused, never migrated: a person adds them again.
      else if (!isDate(e.added) || (e.via !== "terminal" && e.via !== "no-terminal") || !Array.isArray(e.cases) || e.cases.length === 0 || e.cases.some((/** @type {unknown} */ c) => typeof c !== "string")) refusals.push(`${where} has no added date, no via, or no list of cases: it was written by hand or by an older version. A person lifts it (harness quarantine lift --target ${String(e.target)}) and adds it again (harness quarantine add ...)`);
      else quarantine.push({ target: e.target, reason: e.reason, owner: e.owner, expires: e.expires, added: e.added, via: e.via, cases: [...e.cases] });
    });
  }
  /** @type {string[]} */
  const notes = [];
  // AT1, AT2: the records a person or a reviewer made, committed with the code; a line that is not a good record is refused
  const att = readAttested(p.attested);
  refusals.push(...att.problems);
  // AT12 (R2, V2R-8): a record of the file counts only while the committed lock anchors exactly the file as it is now
  let attestedAnchored = false;
  // V3-11: when lines are refused, say so first: "0 record(s) ... not anchored" named the wrong cause
  const unanchored = (/** @type {string} */ why) => `${att.problems.length ? `${att.problems.length} line(s) of .harness/attested.jsonl are refused (each is listed): remove them, have each record made again with its harness command, then a person runs \`harness lock\` in a terminal. ` : ""}${att.records.length ? `${att.records.length} record(s) of .harness/attested.jsonl ${why}, so none of them counts (each is listed as "not anchored"). A person reads them (\`harness lock\` lists each one, with who made it and how) and runs \`harness lock\` in a terminal, then commits .harness/lock.json` : ""}`.trim();
  if (existsSync(p.lock)) {
    const lock = /** @type {Record<string, unknown> | null} */ (readJson(p.lock));
    if (lock === null || typeof lock !== "object" || Array.isArray(lock)) refusals.push("lock.json must be a JSON object: run `harness lock` again");
    else {
      // VA-4: writing the lock is a person's act; one written with the test switch is named in every report
      if (lock.via === "no-terminal") notes.push("The lock was written without a terminal (the test switch HARNESS_SIGN_NONINTERACTIVE). Outside demos and tests, treat what it accepts as not read by a person.");
      // LK1: once a lock exists every append advances it, so the anchored head must be the LAST record.
      // Deleting records added after the lock leaves the lock pointing at a head that is gone (or no longer last).
      if (String(lock.kept_head ?? "") !== headOf(kept) || Number(lock.kept_len ?? 0) !== kept.length) refusals.push(containsHead(kept, String(lock.kept_head ?? "")) ? "the kept cases changed without the lock following: a kept case was retired (only `harness lock` accepts that), they were edited outside `harness keep`, or two branches were merged. A person runs `harness lock` in a terminal, which lists each change" : "the kept cases no longer contain the record the lock anchored: a kept case was deleted");
      if (typeof lock.ledger_head === "string") {
        if (lock.ledger_head !== headOf(ledger) || Number(lock.ledger_len ?? 0) !== ledger.length) refusals.push(containsHead(ledger, lock.ledger_head) ? "the ledger changed without the lock following: records were added or removed outside `harness record`" : "the ledger no longer contains the record the lock anchored: it was truncated or replaced");
      } else notes.push("The lock does not anchor the ledger (it is treated as a per-run file). Evidence counts when CI records it from its own test run.");
      if (typeof lock.config_sha256 === "string" && lock.config_sha256 !== hashOf(config)) {
        const keys = changedSettings(lock.config, config);
        notes.push(`The gate settings (config.json) changed since the last \`harness lock\`${keys ? `: ${keys.join("; ")}` : " (this lock does not record the settings, so the keys cannot be named: run `harness lock` once a person agrees)"}.`);
      }
      // LK2: quarantine.json moves the lock only through `harness quarantine lift` and `harness lock` (V3-1); a lock written before it was anchored counts as an empty list
      // AT7: the lock covers .harness/attested.jsonl as it covers quarantine.json; a lock from before it counts as an empty file
      if (String(lock.attested_sha256 ?? hashOf([])) !== att.digest) refusals.push(`.harness/attested.jsonl changed without the lock following: a record was made (only \`harness lock\` moves the lock), or a line was added, removed or edited by hand, or two branches were merged. ${unanchored("are not anchored by the lock")}`);
      else attestedAnchored = true;
      if (String(lock.quarantine_sha256 ?? hashOf([])) !== hashOf(qList)) refusals.push(lock.quarantine_sha256 === undefined ? "the lock was written by an older version, before it covered quarantine.json: after a person reads quarantine.json, a person runs `harness lock` in a terminal (VB-11)" : "quarantine.json changed without the lock following: a quarantine was added (only `harness lock` accepts that), or the file was edited by hand. A person runs `harness lock` in a terminal, which lists each entry added or removed");
    }
  } else {
    notes.push("NO LOCK: .harness/lock.json is missing, so deleting kept cases or relaxing the settings would go unnoticed. A person runs `harness lock` in a terminal, and it is committed.");
    if (att.records.length) refusals.push(`.harness/lock.json is missing: ${unanchored("are not anchored by any lock")}`);
  }
  // code hidden under .harness/ would be outside the revision: nothing but the harness's own files may live there
  const expected = new Set(["contract.json", "config.json", "ledger.jsonl", "kept.jsonl", "quarantine.json", "lock.json", "GATE.md", "gate.json", "MAP.md", "INDEX.md", "packs", "tnh", ".gitignore", "attested.jsonl", ".gitattributes"]);
  const strays = existsSync(p.dir) ? readdirSync(p.dir).filter((n) => !expected.has(n) && !n.endsWith(".lock")).sort() : [];
  if (strays.length) refusals.push(`unexpected entries under .harness/: ${strays.join(", ")}. Nothing but the harness's own files may live there, because that folder is outside the code revision.`);
  const { packs, errors } = loadPacks(packRoots(root));
  refusals.push(...errors);
  const items = allItems(packs);
  for (const o of obligationsOf(contract)) {
    const it = o.uses ? items.find((i) => i.ref === o.uses) : undefined;
    if (it && it.status === "deprecated") notes.push(`${o.id} uses ${o.uses}, which is marked deprecated: read the item and move to its replacement.`);
  }
  const { rev, tops } = revDetailOf(root, flags);
  // AT10 (D8): records an older version wrote to the local ledger count here, and are named: they never reach CI
  const copied = new Set(att.records.map((r) => r.from_ledger).filter((x) => typeof x === "string"));
  const localOnly = ledger.filter((r) => PERSON_KINDS.includes(String(r.kind)) && !copied.has(r.id));
  // AT10 (R5, V2R-5): the note does not vouch for them: this version never writes these kinds to the ledger, so on a project
  // that never ran an older version they were written by hand
  if (localOnly.length) notes.push(`${localOnly.length} record(s) of kinds only a person or a reviewer makes (${[...new Set(localOnly.map((r) => String(r.kind)))].sort().join(", ")}) are in the local ledger only. This version never writes them there: an older version did, or they were written by hand. They count at this desk only and never reach a CI gate that makes its own ledger. A person reads them with \`harness attest --from-ledger\`, which lists each and asks before copying anything into the committed file.`);
  const git = attestedInGit(root, p.attested, att.records.length > 0);
  if (git.note) notes.push(git.note);
  return { p, contract, config, ledger, kept, quarantine, refusals, notes, packs, items, packItems: new Set(items.map((i) => i.ref)), rev, tops, asOf: asOfOf(flags), attested: att.records, attestedCommitted: git.committed, attestedDigest: att.digest, attestedAnchored };
}

/** AT1: the kinds of record only a person or a reviewer makes; their commands write them to .harness/attested.jsonl. */
const PERSON_KINDS = ["judgement", "review", "retract", "waiver", "failfirst"];

/**
 * AT8, D4: which records of .harness/attested.jsonl are in the last commit, and whether Git merges the file by union.
 * @param {string} root
 * @param {string} file
 * @param {boolean} any whether the file holds any record
 * @returns {{ committed: string[] | null, note: string }}
 */
function attestedInGit(root, file, any) {
  const inGit = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: root, encoding: "utf8" });
  if (inGit.status !== 0 || inGit.stdout.trim() !== "true" || !any) return { committed: null, note: "" };
  const rel = relative(root, file).replace(/\\/g, "/");
  const head = spawnSync("git", ["show", `HEAD:./${rel}`], { cwd: root, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 });
  const committed = head.status === 0 ? parseAttested(head.stdout).records.map((r) => r.id) : [];
  const attr = spawnSync("git", ["check-attr", "merge", "--", rel], { cwd: root, encoding: "utf8" });
  const union = attr.status === 0 && /: merge: union\s*$/.test(attr.stdout);
  return { committed, note: union ? "" : `.harness/attested.jsonl is not merged by union: two branches that each add a record would conflict. Add the line "${UNION_LINE}" to .harness/.gitattributes and commit it (harness init and harness attest write it).` };
}

/**
 * AT9 (D3): a record a person or a reviewer made goes to .harness/attested.jsonl, which is committed with the code, so
 * it reaches every gate, CI's included. It is bound to this contract (and the code, for judgements and reviews) and
 * marks how it was made. It is written once; the lock follows it (AT7), unless the file had changed by hand before.
 * @param {string} root
 * @param {Flags} flags
 * @param {Record<string, unknown>} body
 * @returns {import("./lib/attest.mjs").AttestedRecord}
 */
function attest(root, flags, body) {
  const p = paths(root);
  const ci = ciHost(process.env);
  const { record, added } = refusing(() => appendAttested(p.attested, { ...body, contract_sha256: contractHash(loadContract(root)), on: asOfOf(flags), recorded_in_ci: ci !== "", ci_env: ci || undefined }));
  if (!added) say(`note: this exact record is already in .harness/attested.jsonl (${record.id.slice(0, 12)}); it counts once.`);
  // AT7 (V3-1, amended): the lock never follows a record by itself, whatever its kind and however it was made. The
  // harness cannot tell a person at a terminal from an agent with one, so only `harness lock` moves it
  else say(LOCK_WAITS("this record"));
  unionAttribute(root);
  return record;
}

/**
 * AT7 (V3-1): what every command that writes a record, a quarantine or a retirement says: only `harness lock` moves the lock.
 * @param {string} what
 */
const LOCK_WAITS = (what) => `Note: the lock was not moved: only \`harness lock\` moves it. ${what[0].toUpperCase()}${what.slice(1)} does not count until a person runs \`harness lock\` in a terminal, reads every change it lists, types how many there are, and commits .harness/lock.json.`;

/** D4: .harness/.gitattributes says Git merges .harness/attested.jsonl by union. @param {string} root */
function unionAttribute(root) {
  const f = paths(root).attributes;
  const now = existsSync(f) ? readFileSync(f, "utf8") : "";
  if (now.split(/\r?\n/).some((l) => l.trim() === UNION_LINE)) return;
  writeFileSync(f, now + (now === "" || now.endsWith("\n") ? "" : "\n") + UNION_LINE + "\n");
  say(`Wrote "${UNION_LINE}" to .harness/.gitattributes: two branches that each add a record then merge without a conflict. Commit it.`);
}

/** @param {string} root @param {Contract} contract @returns {{ known: Set<string>, retired: Set<string> }} */
function knownTargets(root, contract) {
  const kept = readChain(paths(root).kept).records;
  const retired = new Set(kept.filter((k) => k.kind === "retire").map((k) => String(k.key)));
  return { known: new Set([...obligationsOf(contract).map((o) => o.id), ...kept.filter((k) => k.kind === "kept" && !retired.has(String(k.key))).map((k) => String(k.key))]), retired };
}

/** @param {string} file @returns {{ path: string, sha256: string, text: string }} */
function source(file) {
  if (!existsSync(file) || !statSync(file).isFile()) throw new Refusal(`${file} does not exist or is not a file`);
  const bytes = readFileSync(file);
  const utf16 = bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) bytes.swap16();
  const text = (utf16 ? bytes.toString("utf16le") : bytes.toString("utf8")).replace(/^\uFEFF/, "");
  return { path: file.replace(/\\/g, "/"), sha256: sha256(bytes), text };
}

/**
 * Report files named on the command line; a directory means every .xml file directly inside it
 * (Maven Surefire and Gradle write one report per test class).
 * @param {string[]} given
 * @returns {Array<{ path: string, sha256: string, text: string }>}
 */
function reportFiles(given) {
  if (given.length === 0) throw new Refusal("--file is required (a report file, or a directory of .xml reports; repeat it for several)");
  /** @type {string[]} */
  const files = [];
  for (const g of given) {
    if (existsSync(g) && statSync(g).isDirectory()) {
      const inside = readdirSync(g).filter((f) => f.toLowerCase().endsWith(".xml") && statSync(join(g, f)).isFile()).sort().map((f) => join(g, f));
      if (inside.length === 0) throw new Refusal(`${g} contains no .xml reports`);
      files.push(...inside);
    } else files.push(g);
  }
  return files.map(source);
}

/** @param {string} iso @param {number} days @returns {string} */
function addDays(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ───────────────────────────────────────────────────────────────── commands

/** X14 (VB-8): every variable ciHost reads; a tool that must record as if outside CI blanks all of them. */
export const CI_VARS = /** @type {const} */ (["GITHUB_ACTIONS", "GITLAB_CI", "JENKINS_URL", "TF_BUILD", "CIRCLECI", "BUILDKITE", "TEAMCITY_VERSION", "BITBUCKET_BUILD_NUMBER", "CI"]);

/**
 * X14: the environment variable that says this process runs on a CI host, or "" when none does. Read from the
 * variables each host documents (GitHub Actions, GitLab, Jenkins, Azure Pipelines, CircleCI, Buildkite, TeamCity,
 * Bitbucket) and the common CI=true (any letter case, or 1). Anyone can set these: the mark is a statement, not proof.
 * @param {Record<string, string | undefined>} env
 * @returns {string}
 */
export function ciHost(env) {
  const set = (/** @type {string} */ k) => (env[k] ?? "").trim() !== "";
  if ((env.GITHUB_ACTIONS ?? "").toLowerCase() === "true") return "GITHUB_ACTIONS";
  if (set("GITLAB_CI")) return "GITLAB_CI";
  if (set("JENKINS_URL")) return "JENKINS_URL";
  if ((env.TF_BUILD ?? "").toLowerCase() === "true") return "TF_BUILD";
  for (const k of ["CIRCLECI", "BUILDKITE", "TEAMCITY_VERSION", "BITBUCKET_BUILD_NUMBER"]) if (set(k)) return k;
  const ci = (env.CI ?? "").trim().toLowerCase();
  return ci === "true" || ci === "1" ? "CI" : "";
}

/** cmd.exe's special characters, each escaped with ^ (the rule cross-spawn uses). */
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;

/**
 * X15: one argument quoted for cmd.exe, so it reaches the program as one argument, unexpanded. Quotes and the
 * backslashes before them are escaped for the program's own parser, then every cmd.exe special character gets a ^.
 * A .cmd or .bat file is parsed by cmd.exe a second time, so its arguments are escaped twice. (cross-spawn does
 * that only for node_modules\.bin shims; this escapes every .cmd and .bat twice. A batch file that reads %1 itself
 * may then see carets. Not run on Windows: VA-15.)
 * @param {string} arg
 * @param {boolean} batch
 * @returns {string}
 */
export function quoteForCmd(arg, batch) {
  const quoted = `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, "$1$1")}"`.replace(CMD_META, "^$1");
  return batch ? quoted.replace(CMD_META, "^$1") : quoted;
}

/**
 * X15: how `harness run` starts a command. Elsewhere the program is started directly with its arguments. On
 * Windows it goes through cmd.exe (so .cmd shims start), as one command line with every argument quoted: Node's
 * shell option would only join the arguments with spaces.
 * @param {string[]} argv the command and its arguments
 * @param {string} platform process.platform
 * @param {Record<string, string | undefined>} env
 * @param {(file: string) => boolean} exists
 * @returns {{ file: string, args: string[], windowsVerbatimArguments: boolean }}
 */
export function planRun(argv, platform, env, exists) {
  if (platform !== "win32") return { file: argv[0], args: argv.slice(1), windowsVerbatimArguments: false };
  // VA-15: cmd.exe ends a command at a line break, whatever the quoting: the rest would run as another command
  if (argv.some((a) => /[\r\n]/.test(a))) throw new Refusal("on Windows an argument cannot hold a line break: cmd.exe would end the command there. Put the text in a file and pass the file's name.");
  const get = (/** @type {string} */ k) => env[Object.keys(env).find((x) => x.toUpperCase() === k) ?? k];
  const cmd = argv[0];
  let batch = /\.(cmd|bat)$/i.test(cmd);
  const exts = (get("PATHEXT") ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  // VA-15: a dot in a name (python3.12, tool.v2) is not an extension unless PATHEXT lists it
  const ext = /\.[^.\\/]+$/.exec(cmd)?.[0].toUpperCase() ?? "";
  if (!exts.some((e) => e.toUpperCase() === ext)) {
    const dirs = /[\\/]/.test(cmd) ? [""] : (get("PATH") ?? "").split(";").filter(Boolean);
    found: for (const d of dirs) for (const e of exts) {
      const f = d === "" ? cmd + e : `${d.replace(/[\\/]$/, "")}\\${cmd}${e}`;
      if (exists(f)) { batch = /^\.(cmd|bat)$/i.test(e); break found; }
    }
  }
  const line = [cmd.replace(CMD_META, "^$1"), ...argv.slice(1).map((a) => quoteForCmd(a, batch))].join(" ");
  return { file: get("COMSPEC") ?? "cmd.exe", args: ["/d", "/s", "/c", `"${line}"`], windowsVerbatimArguments: true };
}

/** The project files `init` recognises, and what each says about the project. */
export const DETECT = /** @type {Array<[string, string]>} */ ([["package.json", "Node / TypeScript"], ["Cargo.toml", "Rust"], ["pom.xml", "JVM (Maven)"], ["build.gradle", "JVM (Gradle)"], ["build.gradle.kts", "JVM (Gradle)"], ["go.mod", "Go"], ["pyproject.toml", "Python"], ["pytest.ini", "Python (pytest)"], ["setup.py", "Python"], ["setup.cfg", "Python"], ["requirements.txt", "Python"], ["tox.ini", "Python"], ["playwright.config.ts", "Playwright"], ["playwright.config.js", "Playwright"], ["openapi.yaml", "OpenAPI"], ["openapi.json", "OpenAPI"]]);

/** W-9: for each detected ecosystem, how its runner writes a JUnit report, and how a test cites an obligation there. */
export const JUNIT_RECIPES = /** @type {Record<string, string>} */ ({
  "Node / TypeScript": 'node --test --test-reporter=junit --test-reporter-destination=reports/junit.xml (jest: jest-junit; vitest: --reporter=junit --outputFile=reports/junit.xml). Name tests "[C1.a] rejects overlap". Every runner: references/12-javascript.md',
  "Playwright": 'npx playwright test --reporter=junit --retries=0 (PLAYWRIGHT_JUNIT_OUTPUT_FILE=reports/playwright.xml). Name tests "[C1.a] rejects overlap": references/12-javascript.md',
  "Python": "pytest --junitxml=reports/pytest.xml (no --reruns). Name tests test_C1_a__rejects_overlap: references/04-python.md",
  "Python (pytest)": "pytest --junitxml=reports/pytest.xml (no --reruns). Name tests test_C1_a__rejects_overlap: references/04-python.md",
  "JVM (Maven)": "mvn clean test writes target/surefire-reports. Name tests C1_a__rejectsOverlap: references/05-java.md",
  "JVM (Gradle)": "gradle clean test writes build/test-results/test. Name tests C1_a__rejectsOverlap: references/05-java.md",
  "Go": "gotestsum --junitfile reports/go.xml, or go test -v 2>&1 | go-junit-report > reports/go.xml. Name tests TestC1_a__RejectsOverlap",
  "Rust": "cargo nextest run with a junit path in .config/nextest.toml (it shows retries). Name tests C1_a__rejects_overlap, with #[allow(non_snake_case)]",
  "OpenAPI": "record the JUnit report of the API test runner you use: references/07-ui-and-service.md",
});

/** @param {string} root @param {Flags} flags */
function cmdInit(root, flags) {
  const p = paths(root);
  if (existsSync(p.contract)) throw new Refusal(`${p.contract} already exists: init never overwrites a contract`);
  const asOf = asOfOf(flags);
  mkdirSync(p.dir, { recursive: true });
  const contract = {
    format: "ath-contract/v1",
    story: { id: "S-1", title: "Replace me: one user story", as: "a <role>", want: "<what they want to do>", so: "<why it matters>", acceptance: ["Given <context>, when <action>, then <outcome>."] },
    claims: [{
      id: "C1", statement: "Replace me: one sentence that could be shown false.", quality: "functional",
      obligations: [
        { id: "C1.a", scope: "logic", depth: "example", oracle: "specified", novel: "first claim in this repository" },
        { id: "C1.b", scope: "product", depth: "hole", reason: "no check through the product yet", owner: "replace-me", expires: addDays(asOf, 30) },
      ],
    }],
  };
  writeFileSync(p.contract, JSON.stringify(contract, null, 2) + "\n");
  writeFileSync(p.config, JSON.stringify(defaultConfig(flags.strict === true), null, 2) + "\n");
  writeFileSync(p.quarantine, "[]\n");
  // what a branch should not carry: the per-run ledger and the reports generated from it (see references/02-the-run.md)
  writeFileSync(join(p.dir, ".gitignore"), "ledger.jsonl\n*.lock\nGATE.md\ngate.json\ntnh/\n");
  // D4, AT3: the records a person or a reviewer makes are committed in attested.jsonl; two branches that each add one merge by union
  writeFileSync(p.attributes, UNION_LINE + "\n");
  const hints = DETECT;
  const found = hints.filter(([f]) => existsSync(join(root, f))).map(([, n]) => n);
  // look at the code itself: which languages, and are there any tests at all?
  const seen = { py: 0, java: 0, tests: 0, visited: 0 };
  // R-8: test file names across the common runners; folders that hold someone else's code are skipped
  const skipDirs = [".git", ".harness", "node_modules", "target", "build", "dist", ".venv", "venv", "__pycache__", ".github", ".claude", ".agents", "site-packages", ".tox", "vendor", ".gradle"];
  const testName = /^test_.*\.py$|_test\.py$|^tests?\.py$|_test\.go$|(Test|Tests|IT|Spec)\.(java|kt|scala|groovy)$|\.(test|spec)\.[cm]?[jt]sx?$|_spec\.rb$/;
  /** @param {string} dir @param {number} depth @param {boolean} inTests */
  const walk = (dir, depth, inTests) => {
    if (depth > 14 || seen.visited > 20000) return;
    /** @type {import("node:fs").Dirent[]} */
    let entries = [];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (depth > 0 && entries.some((e) => e.name === "pyvenv.cfg")) return; // a Python virtualenv, whatever its name
    for (const e of entries) {
      if (e.isDirectory()) { if (!skipDirs.includes(e.name)) walk(join(dir, e.name), depth + 1, inTests || e.name === "tests"); continue; }
      seen.visited++;
      if (e.name.endsWith(".py")) seen.py++;
      if (e.name.endsWith(".java")) seen.java++;
      if (testName.test(e.name) || (inTests && e.name.endsWith(".rs"))) seen.tests++;
    }
  };
  walk(root, 0, false);
  if (seen.py > 0 && !found.some((n) => n.startsWith("Python"))) found.push("Python");
  if (seen.java > 0 && !found.some((n) => n.startsWith("JVM"))) found.push("Java");
  // W-8: a report or cache folder inside the repository changes the revision, so the folders the next steps write are ignored
  const ignoreAdded = (() => {
    const inGit = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: root, encoding: "utf8" });
    if (inGit.status !== 0 || inGit.stdout.trim() !== "true") return [];
    const want = ["reports/", ...(found.some((n) => n.startsWith("Python")) ? [".hypothesis/", ".pytest_cache/", "__pycache__/"] : [])];
    const missing = want.filter((d) => spawnSync("git", ["check-ignore", "-q", `${d}x`], { cwd: root }).status !== 0);
    if (missing.length === 0) return [];
    const file = join(root, ".gitignore");
    const before = existsSync(file) ? readFileSync(file, "utf8") : "";
    writeFileSync(file, before + (before === "" || before.endsWith("\n") ? "" : "\n") + "# test reports and caches change the code revision: keep them out of it (harness init)\n" + missing.join("\n") + "\n");
    return missing;
  })();
  say(`Created ${p.dir} (contract.json, config.json, quarantine.json, .gitattributes).`, found.length ? `Detected: ${[...new Set(found)].join(", ")}.` : "No known project files detected; any runner that writes JUnit XML will work.",
    ...[...new Set(found)].map((label) => `  ${label}: ${JUNIT_RECIPES[label] ?? "any runner that writes JUnit XML"}`),
    ...(seen.tests === 0 ? ["No tests found: no file name here looks like a test file this scan knows (test_*.py, *_test.go, *Test.java, *.test.ts ...). If you have tests, carry on from step 2; if not, that is a fine place to start: read references/11-starting-from-zero.md in the skill folder.",
      ...(seen.py > 0 ? ["  Python: pip install pytest hypothesis   then   pytest --junitxml=reports/pytest.xml"] : []),
      ...(seen.java > 0 ? ["  Java: add junit-jupiter (and jqwik) as test dependencies; Maven writes target/surefire-reports, Gradle build/test-results/test"] : [])] : [`Found ${seen.tests} test file(s): cite obligations in the names of the tests that matter first; the rest keep running as they are.`]),
    ...(ignoreAdded.length ? [`Added to .gitignore: ${ignoreAdded.join(" ")} (a report or cache inside the repository would change the code revision and make your evidence stale).`] : []),
    "", "Next:",
    "  1. Rewrite .harness/contract.json: the story, then one claim per promise.",
    "  2. harness check        validate it; every problem is named",
    "  3. harness map          see where each claim is checked, and how strongly",
    "  4. harness reuse search <words>   find a pattern or relation before writing a new one",
    "  5. A person reads the contract and signs: harness sign --by \"<name>\"",
    "  6. Name tests after what they check: test_C1_a__rejects_overlap (Python), C1_a__rejectsOverlap (Java), \"[C1.a] rejects overlap\" (JavaScript, or any runner that reports free text).",
    "  7. Run them, then: harness record --format junit --file <report or folder> --seed <seed> --author <who wrote the checks>",
    "  8. harness gate",
    "  9. harness lock         (a person) anchor the contract, settings, kept cases and every record; only this moves the lock: after any record, a person locks again; commit .harness/",
    "Commit .harness/ (its .gitignore leaves out the per-run ledger and reports). In CI, record and gate from CI's own test run.",
    ...(flags.strict === true ? ["", "Strict settings: each obligation must have been seen failing (fail-first or a killed mutant), a mutation score of 0.6,", "an independent review of 0.75, reuse declared, two agreeing runs of service and product checks, and no failing test left uncited.", "Fail-first and review records are written to .harness/attested.jsonl: commit it, and CI's gate reads them (references/09-ci-and-agents.md, Records that travel)."] : []));
  return EXIT.commit;
}

/** @param {string} root */
function cmdCheck(root) {
  const contract = loadContract(root);
  loadConfig(root); // CF1, CF2: the settings are checked too, so a misspelt key is found before the gate runs
  const obs = obligationsOf(contract);
  const sig = checkSignature(contract);
  const { packs, errors } = loadPacks(packRoots(root));
  if (errors.length) throw new Refusal(errors);
  const refs = new Set(allItems(packs).map((i) => i.ref));
  const dangling = obs.filter((o) => o.uses !== undefined && !refs.has(o.uses)).map((o) => { const guess = search(allItems(packs), String(o.uses).split("/").pop() ?? "", undefined)[0]; return `${o.id} uses ${o.uses}, which is not in any installed pack${guess ? ` (did you mean ${guess.ref}?)` : " (try `harness reuse search`)"}`; });
  if (dangling.length) throw new Refusal(dangling);
  // V13 (P-12): Lean and Bend check their own languages; "about the code" is true only when the shipped code is written in them
  for (const o of obs) if (o.depth === "proven" && o.proof && (o.proof.engine === "lean4" || o.proof.engine === "bend") && o.proof.subject === "code") say(`WARNING: ${o.id} is a ${o.proof.engine} proof "about the code". That is true only if the code that ships is written in ${o.proof.engine === "lean4" ? "Lean" : "Bend"}. For Java, Python or JavaScript code, it is about a model: set subject "model" and name a bridge.`);
  if (!obs.some((o) => needsEvidence(o.depth))) say("WARNING: no obligation needs evidence. This contract gates nothing but holes and judgements; while every obligation is a hole, the gate rejects: nothing was checked.");
  say(`Contract is valid: ${contract.claims.length} claim(s), ${obs.length} obligation(s), ${obs.filter((o) => needsEvidence(o.depth)).length} needing evidence.`, `Signature: ${sig.message}.`);
  return EXIT.commit;
}

/** @param {string} root @param {Flags} flags */
async function cmdSign(root, flags) {
  const p = paths(root);
  const contract = loadContract(root);
  const by = req(flags, "by");
  const on = asOfOf(flags);
  const via = personOnly("signing");
  const hash = contractHash(contract);
  say(`You are signing "${contract.story.title}" (${hash.slice(0, 12)}):`);
  for (const c of contract.claims.filter((x) => x.status !== "candidate")) say(`  ${c.id}  ${c.statement}`, ...c.obligations.flatMap((o) => [`        ${o.id}  ${o.scope}/${o.depth}${o.depth === "hole" ? `  HOLE until ${o.expires}: ${o.reason}` : ""}`, ...proofSummary(o).map((l) => `              ${l}`)]));
  if (process.stdin.isTTY) {
    const answer = await ask('Type "sign" to sign these claims as yours: ');
    if (answer === null) throw new Refusal("not signed: no answer (the input ended)");
    if (answer.trim() !== "sign") throw new Refusal("not signed");
  }
  const raw = /** @type {Record<string, unknown>} */ (readJson(p.contract));
  raw.signature = { signed_by: by, sha256: hash, signed_on: on, via };
  writeFileSync(p.contract, JSON.stringify(raw, null, 2) + "\n");
  say(`Signed by ${by} on ${on}.`);
  return EXIT.commit;
}

/** @param {string} root */
function cmdMap(root) {
  const p = paths(root);
  const md = renderMap(loadContract(root));
  writeFileSync(p.mapMd, md);
  say(md, `Written to ${relative(root, p.mapMd)}.`);
  return EXIT.commit;
}

/**
 * @param {string} root
 * @param {Record<string, unknown>} body
 * @returns {ChainRecord}
 */
function put(root, body) {
  const ci = ciHost(process.env);
  const rec = refusing(() => appendChain(paths(root).ledger, { ...body, contract_sha256: contractHash(loadContract(root)), recorded_in_ci: ci !== "", ci_env: ci || undefined }));
  advanceLock(root, "ledger");
  return rec;
}

/** VB-13: a record's report file(s), typed. @param {Record<string, unknown>} r @returns {import("./lib/types.mjs").SourceView | undefined} */
const sourceOf = (r) => /** @type {import("./lib/types.mjs").SourceView | undefined} */ (r.source);

/** VB-13, PF14: every file a proof record names (proof files, Lean context files and the files Lean read), typed. @param {Record<string, unknown>} r @returns {import("./lib/types.mjs").FileRef[]} */
function proofFilesOf(r) {
  const p = /** @type {import("./lib/types.mjs").ProofView | undefined} */ (r.proof);
  return [...(Array.isArray(p?.files) ? p.files : []), ...(Array.isArray(p?.pin?.context_files) ? p.pin.context_files : []), ...(Array.isArray(p?.pin?.build_files) ? p.pin.build_files : [])];
}

/**
 * LK1, LK2: once a lock exists, the three commands that can only make the gate stricter move its anchor: `record` (the
 * ledger, when the lock anchors it), `keep add` and `quarantine lift`, so removing records afterwards cannot go
 * unnoticed. AT7 (V3-1): nothing else moves it: a record of .harness/attested.jsonl, a quarantine added and a kept case
 * retired wait for `harness lock`. VA-4: the anchor moves only from the state the lock knew just before this command's
 * own change. When the file had already changed since the lock, the lock stays where it was, so the gate still
 * refuses the change until a person reads it and runs `harness lock` at a terminal.
 * @param {string} root
 * @param {"ledger" | "kept" | "quarantine"} which
 * @param {string} [before] the digest of quarantine.json before this command changed it
 */
function advanceLock(root, which, before) {
  const p = paths(root);
  if (!existsSync(p.lock)) return;
  /** @type {Record<string, unknown> | null} */
  let lock = null;
  try { lock = JSON.parse(readFileSync(p.lock, "utf8")); } catch { return; } // a broken lock is reported by the gate, not repaired here
  if (lock === null || typeof lock !== "object" || Array.isArray(lock)) return;
  // V3-10: not "by hand": a change waiting for `harness lock` (V3-1) is the usual cause
  const stay = (/** @type {string} */ what) => say(`Note: the lock was not moved: ${what} had changed since the lock before this command (a change waiting for \`harness lock\`, a hand edit or a merge). The gate refuses that until a person reads the change and runs, in a terminal: harness lock`);
  if (which === "quarantine") {
    if (String(lock.quarantine_sha256 ?? hashOf([])) !== before) { stay("quarantine.json"); return; }
    lock.quarantine_sha256 = hashOf(readQuarantine(p.quarantine));
    writeFileSync(p.lock, JSON.stringify(lock, null, 2) + "\n");
    return;
  }
  if (which === "ledger" && typeof lock.ledger_head !== "string") return;
  const records = readChain(which === "ledger" ? p.ledger : p.kept).records;
  // this command appended exactly one record: the lock must have anchored the one before it
  if (String(lock[`${which}_head`] ?? "") !== headOf(records.slice(0, -1)) || Number(lock[`${which}_len`] ?? 0) !== records.length - 1) { stay(which === "ledger" ? "the ledger" : "the kept cases"); return; }
  lock[`${which}_head`] = headOf(records);
  lock[`${which}_len`] = records.length;
  writeFileSync(p.lock, JSON.stringify(lock, null, 2) + "\n");
}

/**
 * PF2: the proof files a record may name: files inside the repository that Git does not ignore, so the revision
 * covers them. Paths are stored relative to the harness root, so the gate can read them again.
 * @param {string} root
 * @param {string[]} given
 * @returns {Array<{ path: string, sha256: string, text: string }>}
 */
function proofSources(root, given, engine = "") {
  if (given.length === 0) throw new Refusal("--proof-file is required at least once: the source is scanned for sorry, admit, assume and the like");
  const top = (() => { const r = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8" }); return r.status === 0 ? realOf(r.stdout.trim()) : realOf(root); })();
  // PF6: a folder stands for the engine's source files in it, at any depth, that Git does not ignore
  const exts = enginesOf(loadConfig(root))[engine]?.extensions ?? [];
  const expanded = given.flatMap((g) => {
    if (!(existsSync(g) && statSync(g).isDirectory())) return [g];
    if (exts.length === 0) throw new Refusal(`${g} is a folder, and engine ${engine || "(none)"} has no known file extensions: name each proof file`);
    const listed = spawnSync("git", ["ls-files", "-co", "--exclude-standard", "-z", "--", "."], { cwd: g, encoding: "utf8" });
    /** @type {string[]} */
    const found = [];
    if (listed.status === 0) found.push(...listed.stdout.split("\0").filter((f) => f !== "").map((f) => join(g, f)));
    else {
      const walk = (/** @type {string} */ d) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith(".") || e.name === "target" || e.name === "node_modules") continue; const p = join(d, e.name); if (e.isDirectory()) walk(p); else found.push(p); } };
      walk(g);
    }
    const files = found.filter((f) => exts.some((x) => f.toLowerCase().endsWith(x))).sort();
    if (files.length === 0) throw new Refusal(`${g} holds no ${exts.join(" or ")} file that Git does not ignore`);
    return files;
  });
  return expanded.map((g) => {
    const f = source(g);
    const real = realOf(resolve(g));
    const rel = relative(top, real);
    if (rel === "" || rel.startsWith("..") || resolve(top, rel) !== real) throw new Refusal([`${g} is outside the repository (${top}).`, "A proof file outside the repository is outside the code revision: it could change and the evidence would not go stale. Move it into the repository."]);
    const ig = spawnSync("git", ["check-ignore", "-q", "--", real], { cwd: top, encoding: "utf8" });
    if (ig.status === 0) throw new Refusal([`${g} is ignored by Git, so it is outside the code revision: it could change and the evidence would not go stale.`, "Keep proof files in tracked folders (not build output), or remove the ignore rule."]);
    return { ...f, path: relative(realOf(root), real).replace(/\\/g, "/") };
  });
}

/**
 * EV6, EV9, PF1, PF2: the proof part of a record.
 * @param {string} root
 * @param {Contract} contract
 * @param {string} target
 * @param {string} engine
 * @param {Array<{ path: string, sha256: string, text: string }>} files
 * @param {"typed" | "run"} via typed: the exit code was typed in (record); run: the harness ran the checker (run --engine)
 * @param {{ out: string | null, expect?: string, expectAll?: string, passed: boolean, axioms?: string | null }} check what the checker printed and what it had to print; axioms: Lean's #print axioms output, if any
 * @returns {Record<string, unknown>}
 */
function proofOf(root, contract, target, engine, files, via, check) {
  const o = obligationsOf(contract).find((x) => x.id === target);
  if (!o || o.depth !== "proven" || !o.proof) throw new Refusal(`${target} is not a proven obligation`);
  const config = loadConfig(root);
  const ENGINES = enginesOf(config);
  if (!Object.hasOwn(ENGINES, engine)) throw new Refusal(`--engine must be one of ${Object.keys(ENGINES).join(", ")} (or one declared under proof.engines in config.json)`);
  if (check.passed) needsOutputCheck(ENGINES, engine, check.expect, check.expectAll, check.out !== null);
  const output_checked = check.out !== null && (check.expect !== undefined || check.expectAll !== undefined);
  const claimed = statementHash(o.proof.statement);
  const tie = tieStatement(engine, o.proof.statement, files);
  const found = tie.found;
  const extra = config.proof?.forbid[engine] ?? [];
  const perFile = files.map((f) => scanProof(engine, f.text, extra, f.path, ENGINES));
  const forbidden = [...new Set(perFile.flat())].sort();
  const scanned = ENGINES[engine].forbid.length + ENGINES[engine].patterns.length + extra.length;
  if (scanned === 0) say(`Note: there is no assumption scan for ${engine}. Add markers under proof.forbid in .harness/config.json; the gate report will say the scan did not exist.`);
  const near = found ? null : nearestLine(o.proof.statement, files);
  if (near) say(`Nearest line: ${near.path}:${near.line}: ${near.text}`);
  // V2P-6: for Lean 4 asked by the harness, Lean's comparison of types ties the theorem instead (said after Lean answers)
  const leanTies = engine === "lean4" && via === "run" && config.proof?.require_run !== false;
  if (!found) say(`Note: the contract's statement is not a declaration the checker elaborates in these files: ${tie.why}.`, leanTies ? "For Lean 4 that is fine when Lean's own check (below) counts: it compares the theorem's type with the statement (a variable block declares it in other words). If that check does not count, the gate needs the statement written as the contract says." : "The gate will not accept this record: the proof must declare exactly what the contract says, in code (not a comment, a string or dead code), followed by its proof.");
  // PF8, D8: markers that only change what the text means count only when Lean is not asked what the theorem means
  const meaning = new Set(ENGINES[engine]?.meaning ?? []);
  const asked = engine === "lean4" && via === "run" && config.proof?.require_run !== false;
  const textOnly = forbidden.filter((m) => meaning.has(m));
  const binding = forbidden.filter((m) => !(asked && meaning.has(m)));
  if (asked && textOnly.length) say(`Note: the proof source contains ${textOnly.join(", ")}, which can change what the statement's text means. Lean is asked what the theorem means, so these do not count by themselves.`);
  if (binding.length) say(`Note: the proof source contains ${binding.join(", ")}: ${binding.every((m) => meaning.has(m)) ? "that can change what the statement's text means, and Lean is not asked (proof.require_run is false)" : "that is an unproven assumption"}. The gate will fail this obligation.`, "If it is a false alarm (the scan could not tell a word from the construct), a person can waive that marker in that exact file: harness record --format waiver --target <id> --marker <m> --proof-file <f> --reason R --by WHO. Every gate report lists the waiver.");
  if (engine !== o.proof.engine) say(`Note: the contract names ${o.proof.engine} for ${target}, not ${engine}. The gate will fail this obligation.`);
  // PF6: Lean's own list of what the theorem rests on, when the output holds it: imported axioms and sorryAx show here
  // PF6: read only for a Lean proof Lean is not asked about (record; run when Lean's own check cannot run and proof.require_run is false)
  const axioms = engine === "lean4" ? leanAxioms(o.proof.statement, [check.axioms ?? "", check.out ?? ""].join("\n"), o.proof.theorem) : null;
  if (axioms && axioms.count > 1) say(`Note: Lean's axioms line for ${axioms.theorem} appears ${axioms.count} times in the output. A proof can print such a line itself, so nobody can tell which one Lean printed: the gate will fail this obligation.`);
  if (axioms && axioms.extra.length) say(`Note: the output says the theorem depends on ${axioms.extra.join(", ")}, beyond the standard three.`);
  // PF11 (VP-5): an SMT file holds exactly one (check-sat): the one line of output is then its verdict
  const checks = ENGINES[engine]?.one_check ? smtChecks(files) : undefined;
  if (checks !== undefined && checks !== 1) say(`Note: the proof files hold ${checks === null ? "an unreadable" : checks} (check-sat) command(s); exactly one is needed, so that the one line the solver prints is the verdict on the statement. The gate will fail this obligation.`);
  if (via === "typed") say(`Note: the exit code was typed in, not observed. ${config.proof?.require_run === false ? "proof.require_run is false, so it can count; every gate report lists it as typed in." : "proof.require_run is true (the default): the gate will not count it. `harness run --engine` runs the checker and records what it did."}`);
  return { engine, via, statement_sha256: claimed, statement_found: found, ...(found ? {} : { statement_why: tie.why }), scanned, scan_list_sha256: scanListHash(engine, extra, ENGINES), forbidden, files: files.map((f, i) => ({ path: f.path, sha256: f.sha256, found: perFile[i] })), output_checked, ...(checks !== undefined ? { checks } : {}), ...(axioms ? { axioms } : {}), ...(output_checked ? { expect: { line: check.expect, all: check.expectAll }, output_sha256: sha256(check.out ?? "") } : {}) };
}

/**
 * VP-11: what the gate will say of a passing proof record, said at once: "" when it can count, else why not.
 * @param {string} root
 * @param {Contract} contract
 * @param {string} target
 * @param {Record<string, unknown>} p
 * @returns {string}
 */
function gateWillFail(root, contract, target, p) {
  const o = obligationsOf(contract).find((x) => x.id === target);
  if (!o) return "";
  const config = loadConfig(root);
  const ledger = readChain(paths(root).ledger).records;
  const waived = (/** @type {string} */ m, /** @type {unknown} */ sha) => ledger.some((w) => w.kind === "waiver" && w.target === target && w.marker === m && w.sha256 === sha);
  const v = judgeProof(o, p, config, enginesOf(config), waived);
  return v.status === "pass" ? "" : ` (checker) -- the gate will fail it: ${v.detail}`;
}

/**
 * PF3: where the engine's exit code does not mean "proved" (z3 exits 0 for sat), a pass needs the output and the
 * line that says proved. Refused before anything is recorded (or run).
 * @param {Record<string, import("./lib/taxonomy.mjs").EngineDef>} table
 * @param {string} engine
 * @param {string | undefined} expect
 * @param {string | undefined} expectAll
 * @param {boolean} hasOutput
 */
function needsOutputCheck(table, engine, expect, expectAll, hasOutput) {
  const e = table[engine];
  if (!e || e.exit_means_proved) return;
  if (hasOutput && (expect !== undefined || expectAll !== undefined)) return;
  throw new Refusal([`for engine ${engine}, exit 0 does not mean proved (z3, for one, exits 0 when it prints sat).`, "Give the checker's output and the line that says proved: record --output-file F --expect <line>, or --expect-all <line> when every line must say it (z3, cvc5: --expect-all unsat). With run --engine the output is captured; give --expect or --expect-all.", "Nothing was recorded."]);
}

/**
 * CF3: the success line an engine declared in the settings requires; a different one on the command line is refused.
 * @param {string} root
 * @param {string} engine
 * @param {string | undefined} given
 * @param {"expect" | "expect_all"} key
 * @returns {string | undefined}
 */
function successLine(root, engine, given, key) {
  const fixed = enginesOf(loadConfig(root))[engine]?.[key];
  if (fixed === undefined) return given;
  if (given !== undefined && given !== fixed) throw new Refusal(`the settings fix the success line of ${engine} (proof.engines.${engine}.${key} = ${JSON.stringify(fixed)}); --${key.replace("_", "-")} ${JSON.stringify(given)} would replace it. Leave the option out.`);
  return fixed;
}

/**
 * PF11 (VP-5, VP-9): whether the output must be exactly one line: SMT always; engine other when its success line is
 * given with --expect (one line among many would let the file print the line itself, or a second verdict go unseen).
 * @param {string} root @param {string} engine @param {string | undefined} expect @param {string | undefined} expectAll
 * @returns {boolean}
 */
function onlyLine(root, engine, expect, expectAll) {
  if (engine === "") return false;
  const def = enginesOf(loadConfig(root))[engine];
  return def?.one_check === true || (engine === "other" && expect !== undefined && expectAll === undefined);
}

/**
 * PF3: --expect is a whole line of the output (white space at its ends aside), never a piece of one; --expect-all
 * needs every non-blank line to be that line, and at least one. `only` (PF11, VP-9): the output is exactly one
 * non-blank line (SMT, and engine other with --expect: nothing else may be printed).
 * @param {string} text
 * @param {string | undefined} line
 * @param {string | undefined} all
 * @param {boolean} [only]
 * @returns {boolean}
 */
export function outputProves(text, line, all, only = false) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "");
  if (only && lines.length !== 1) return false;
  if (line !== undefined && !lines.includes(line.trim())) return false;
  if (all !== undefined && (lines.length === 0 || lines.some((l) => l !== all.trim()))) return false;
  return true;
}

/** AT9: what `record` says after writing a record that travels. */
const ATTESTED_SAID = "Written to .harness/attested.jsonl: commit it with the code, and every gate reads it, CI's included.";

/** @param {string} root @param {Flags} flags */
function cmdRecord(root, flags) {
  const contract = loadContract(root);
  const format = req(flags, "format");
  const { rev, tops } = revDetailOf(root, flags);
  const rev_tops = tops ?? undefined;
  const rev_override = opt(flags, "rev") !== undefined ? true : undefined;
  const { known, retired } = knownTargets(root, contract);
  /**
   * X9: the same report file (any kind: JUnit, mutation, fail-first) must not be recorded twice for different code. This is the usual accident with a
   * report folder the build does not clean: the tests did not run, and yesterday's file is still there.
   * @param {Array<{ path: string, sha256: string }>} files
   */
  const refuseStale = (files) => {
    const seen = [...readChain(paths(root).ledger).records, ...readAttested(paths(root).attested).records];
    for (const f of files) {
      const before = seen.find((r) => r.rev !== rev && (sourceOf(r)?.sha256 === f.sha256 || (Array.isArray(sourceOf(r)?.files) && (sourceOf(r)?.files ?? []).some((x) => x.sha256 === f.sha256))));
      if (before) throw new Refusal([`${f.path} was already recorded for other code (revision ${String(before.rev).slice(0, 12)}), byte for byte.`, "The tests have not run since the code changed. Delete the old report, run the tests again, then record."]);
    }
  };
  /**
   * G3 determinism: the same report recorded again at this revision is the same run, and the gate counts it once.
   * @param {Array<{ path: string, sha256: string }>} files
   */
  const sameRunNote = (files) => {
    const seen = readChain(paths(root).ledger).records;
    for (const f of files) {
      if (seen.some((r) => r.kind === "result" && r.rev === rev && sourceOf(r)?.sha256 === f.sha256)) say(`note: ${f.path} was already recorded for this code. It is the same run, and the gate counts it once: a second agreeing run needs the tests run again.`);
    }
  };
  const obs = new Map(obligationsOf(contract).map((o) => [o.id, o]));
  const tool = { name: opt(flags, "tool") ?? format, version: opt(flags, "tool-version") ?? "", command: opt(flags, "command") ?? "" };
  const author = opt(flags, "author") ?? "";
  const seed = opt(flags, "seed") ?? "";
  /** @param {string} t */
  const mustKnow = (t) => { if (!known.has(t)) throw new Refusal(`"${t}" is not an obligation or a kept case in the contract`); return t; };

  if (format === "junit") {
    const srcs = reportFiles(many(flags, "file"));
    refuseStale(srcs);
    const forced = opt(flags, "target");
    if (forced) mustKnow(forced);
    /** @type {ReturnType<typeof groupJUnit>} */
    const g = { byTarget: new Map(), total: 0, uncited: [], unknown: [], duration_ms: 0, dropped: 0, notes: [] };
    for (const one of srcs) {
      const part = groupJUnit(one.text, { known, retired, forcedTarget: forced });
      // X7: the reader must account for every testcase element in the file, or the report is not recorded at all
      if (part.dropped > 0) throw new Refusal([`${one.path}: ${part.dropped} test case element(s) could not be read (malformed XML, or a layout this reader does not know).`, "Nothing was recorded. Please open an issue with the file."]);
      g.total += part.total; g.duration_ms += part.duration_ms; g.uncited.push(...part.uncited); g.notes.push(...part.notes.map((n) => `${one.path}: ${n}`));
      g.unknown = [...new Set([...g.unknown, ...part.unknown])].sort();
      for (const [t, cases] of part.byTarget) g.byTarget.set(t, [...(g.byTarget.get(t) ?? []), ...cases]);
    }
    const src = srcs.length === 1 ? { path: srcs[0].path, sha256: srcs[0].sha256 } : { path: `${srcs.length} report files`, sha256: sha256(srcs.map((x) => x.sha256).join("\n")), files: srcs.map((x) => ({ path: x.path, sha256: x.sha256 })) };
    if (g.total === 0) throw new Refusal(`${src.path} contains no test cases: refusing to record success for a run that tested nothing`);
    if (g.unknown.length) throw new Refusal([`${src.path} cites ids that are not in the contract: ${g.unknown.join(", ")}`, "Fix the test names or add the obligations; evidence for an unknown claim is never recorded."]);
    // X17 (V2A-9): a run that crashed before any test ran (a pytest collection error, an import error) leaves only errors; say that, not "name your tests"
    if (g.byTarget.size === 0 && g.uncited.length > 0 && g.uncited.every((c) => c.status === "error")) {
      const said = srcs.flatMap((one) => parseJUnit(one.text).filter((c) => c.status === "error").map((c) => `${c.name || c.classname}: ${c.message || "error"}`));
      const detail = srcs.flatMap((one) => [...one.text.matchAll(/<error\b[^>]*>([\s\S]*?)<\/error>/g)].flatMap((m) => { const lines = decodeEntities(m[1]).split("\n").map((l) => l.trim()).filter(Boolean); const e = lines.filter((l) => /^E\s/.test(l)); return (e.length ? e : lines.slice(-1)).map((l) => l.replace(/^E\s+/, "")); }));
      throw new Refusal([`the test run crashed before any test ran: every case in ${src.path} is an error (${said.slice(0, 5).join("; ")}).`, ...detail.slice(0, 5).map((l) => `  ${l}`), "Nothing was recorded. Fix what the runner printed (for pytest: the ERRORS section, often an import path or a missing package), run the tests again and record the new report."]);
    }
    if (g.byTarget.size === 0) throw new Refusal([`none of the ${g.total} case(s) in ${src.path} cites an obligation.`, 'Name tests after what they check: test_C1_a__rejects_overlap (Python), C1_a__rejectsOverlap (Java) or "[C1.a] rejects overlap". Or pass --target <id> to bind the whole report to one obligation.']);
    sameRunNote([src]);
    for (const n of g.notes) say(`note: ${n}`);
    for (const [target, cases] of [...g.byTarget.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const r = put(root, { kind: "result", rev, rev_override, rev_tops, target, verdict: verdictOf(cases), counts: countsOf(cases), cases, format, tool, source: src, seed, author });
      say(`${target}  ${String(r.verdict).toUpperCase()}  (${cases.length} case(s))  ${r.id.slice(0, 12)}`);
    }
    // a failing test that names no obligation gates nothing; it is recorded so the gate can say so (or fail on it, in the strict profile)
    const uncitedFailed = g.uncited.filter((c) => c.status === "fail" || c.status === "error");
    put(root, { kind: "uncited", rev, source_key: `${tool.name}:${srcs.map((x) => x.path).join("|")}`, total: g.uncited.length, failed: uncitedFailed.length, names: uncitedFailed.slice(0, 20).map((c) => c.name) });
    for (const [target] of g.byTarget) if (obs.get(target)?.depth === "generated" && seed === "") say(`  note: ${target} is a generated check and no --seed was given. The gate will not count it: pass the seed the run used (pytest --hypothesis-seed=N, jqwik @Property(seed = "N")).`);
    if (g.uncited.length) say(`${g.uncited.length} case(s) cite no obligation and were not recorded as evidence:`, ...g.uncited.slice(0, 8).map((c) => {
      const hint = citationHint(c.name, known);
      return `    ${c.name}${hint ? `   <- ${hint}` : ""}`;
    }), ...(g.uncited.length > 8 ? [`    ... and ${g.uncited.length - 8} more`] : []));
    if (uncitedFailed.length) say(`  ${uncitedFailed.length} of them FAILED or errored:`, ...uncitedFailed.slice(0, 10).map((c) => `    ${c.name}`));
    return EXIT.commit;
  }
  if (format === "exit" || format === "proof") {
    const target = mustKnow(req(flags, "target"));
    const code = num(flags, "exit-code");
    const outFile = opt(flags, "output-file");
    const out = outFile ? source(outFile) : null;
    // CF3: an engine the settings declare brings its own success line
    const proofEngine = format === "proof" ? req(flags, "engine") : "";
    const expect = format === "proof" ? successLine(root, proofEngine, opt(flags, "expect"), "expect") : opt(flags, "expect");
    const expectAll = format === "proof" ? successLine(root, proofEngine, opt(flags, "expect-all"), "expect_all") : opt(flags, "expect-all");
    if (format !== "proof" && expectAll !== undefined) throw new Refusal("--expect-all is for proofs (record --format proof, run --engine)");
    /** @type {string} */
    let verdict = flags["timed-out"] === true ? "unknown" : code === 0 ? "pass" : "fail";
    // PF3: for a proof, --expect is a whole line of the output, never a piece of one
    if (verdict === "pass" && format === "proof" && (expect !== undefined || expectAll !== undefined)) verdict = out && outputProves(out.text, expect, expectAll, onlyLine(root, proofEngine, expect, expectAll)) ? "pass" : "fail";
    else if (verdict === "pass" && expect !== undefined && !(out && out.text.includes(expect))) verdict = "fail";
    /** @type {Record<string, unknown>} */
    const body = { kind: "result", rev, rev_override, rev_tops, target, verdict, counts: { total: 1, pass: verdict === "pass" ? 1 : 0, fail: verdict === "fail" ? 1 : 0, error: 0, skipped: 0 }, format, tool, seed, author, exit_code: code };
    if (out) body.source = { path: out.path, sha256: out.sha256 };
    if (format === "proof") {
      const engine = req(flags, "engine");
      const files = proofSources(root, many(flags, "proof-file"), engine);
      const axFile = opt(flags, "axioms-file");
      body.proof = proofOf(root, contract, target, engine, files, "typed", { out: out ? out.text : null, expect, expectAll, passed: verdict === "pass", axioms: axFile ? source(axFile).text : null });
    }
    const r = put(root, body);
    say(`${target}  ${verdict.toUpperCase()}${format === "proof" && verdict === "pass" ? gateWillFail(root, contract, target, /** @type {Record<string, unknown>} */ (body.proof)) : ""}  ${r.id.slice(0, 12)}`);
    // EV11 (VA-9): say at once that a typed-in pass is not evidence under the default settings
    if (format === "exit" && verdict === "pass" && loadConfig(root).evidence?.require_run !== false) say(`Note: the exit code was typed in, so the gate will not count this pass (evidence.require_run is true, the default). Run the check with: harness run --target ${target} -- <command>`);
    return EXIT.commit;
  }
  if (format === "mutation-elements" || format === "mutation-pit" || format === "mutation-summary") {
    /** @type {Record<string, number>} */
    let totals;
    /** @type {Array<Record<string, unknown>>} */
    let survivors = [];
    /** @type {Record<string, number>} */
    let kills = {};
    /** @type {{ path: string, sha256: string } | undefined} */
    let src;
    if (format === "mutation-elements") {
      const s = source(req(flags, "file"));
      refuseStale([s]);
      /** @type {unknown} */
      let doc;
      try { doc = JSON.parse(s.text); } catch { throw new Refusal(`${s.path} is not valid JSON`); }
      const m = readMutationElements(doc);
      if (!m.ok) throw new Refusal(m.message);
      totals = m.totals; survivors = m.survivors; kills = m.kills_by_target; src = { path: s.path, sha256: s.sha256 };
    } else if (format === "mutation-pit") {
      const s = source(req(flags, "file"));
      refuseStale([s]);
      const m = readPitXml(s.text);
      if (!m.ok) throw new Refusal(m.message);
      totals = m.totals; survivors = m.survivors; kills = m.kills_by_target; src = { path: s.path, sha256: s.sha256 };
    } else {
      totals = { killed: num(flags, "killed"), survived: num(flags, "survived"), timeout: Number(opt(flags, "timeout") ?? 0), no_coverage: Number(opt(flags, "no-coverage") ?? 0), invalid: 0, ignored: 0, pending: 0 };
      if (Object.values(totals).some((n) => !Number.isInteger(n) || n < 0)) throw new Refusal("mutation counts must be whole numbers, 0 or more");
      if (totals.killed + totals.survived + totals.timeout + totals.no_coverage === 0) throw new Refusal("no mutants were measured: refusing to record a score");
      // tools that report counts only (mutmut) cannot say which check killed what: a person may name the obligations whose checks did
      for (const id of (opt(flags, "killing") ?? "").split(",").map((x) => x.trim()).filter(Boolean)) kills[mustKnow(id)] = 1;
      if (Object.keys(kills).length > totals.killed) throw new Refusal("--killing names more obligations than there were killed mutants");
    }
    const r = put(root, { kind: "mutation", rev, tool, totals, survivors: survivors.slice(0, 200), kills_by_target: kills, mutation_scope: opt(flags, "scope") ?? "unspecified", source: src });
    say(`mutation  score ${mutationScore(totals).toFixed(2)}  (${totals.killed} killed, ${totals.survived} survived, ${totals.timeout} timed out, ${totals.no_coverage} uncovered)  ${r.id.slice(0, 12)}`);
    return EXIT.commit;
  }
  if (format === "waiver") {
    // PF5: a person, having read the file, says a marker the scan found is not the construct it looks for
    const target = mustKnow(req(flags, "target"));
    const o = obs.get(target);
    if (!o || o.depth !== "proven" || !o.proof) throw new Refusal(`${target} is not a proven obligation`);
    const marker = req(flags, "marker");
    const given = many(flags, "proof-file");
    if (given.length !== 1) throw new Refusal("--proof-file names the one file the waiver is for");
    const [f] = proofSources(root, given, o.proof.engine);
    // PF14: a build-time marker (build:...) is waived in the lakefile or a module the proof rests on, as the tripwire reads it
    if (marker.startsWith(BUILD_PREFIX) && o.proof.engine !== "lean4") throw new Refusal("build-time markers (build:...) are for Lean 4 proofs");
    const found = marker.startsWith(BUILD_PREFIX) ? scanBuildTime(f.path, f.text).map((h) => h.marker) : scanProof(o.proof.engine, f.text, loadConfig(root).proof?.forbid[o.proof.engine] ?? [], f.path, enginesOf(loadConfig(root)));
    if (!found.includes(marker)) throw new Refusal([`the scan does not find "${marker}" in ${f.path}; it finds ${found.length ? found.join(", ") : "nothing"}.`, "A waiver names a marker exactly as record printed it."]);
    const reason = req(flags, "reason");
    const by = req(flags, "by");
    const via = personOnly("waiving a scan marker");
    const r = attest(root, flags, { kind: "waiver", rev, target, marker, path: f.path, sha256: f.sha256, reason, by, via });
    say(`waived "${marker}" in ${f.path} for ${target} (this exact content only)  ${r.id.slice(0, 12)}`, "Every gate report lists this waiver. Any change to the file ends it. Take it back with record --format retract.", ATTESTED_SAID);
    return EXIT.commit;
  }
  if (format === "retract") {
    const idPrefix = req(flags, "id");
    // RT3: a retraction can be taken back too; it is a record like any other
    // AT9: a retraction lives where the record it takes back lives: one in .harness/attested.jsonl is taken back there,
    // so it travels with it; a test result of the local ledger is taken back in that ledger
    const inFile = readAttested(paths(root).attested).records;
    const hits = [...readChain(paths(root).ledger).records, ...inFile].filter((r) => r.id.startsWith(idPrefix));
    if (idPrefix.length < 8 || hits.length !== 1) throw new Refusal(`--id must name exactly one record of the ledger or of .harness/attested.jsonl by at least 8 characters of its id (${hits.length} match). Ids are printed by \`harness record\` and listed in GATE.md.`);
    const h = hits[0];
    // RT2: a failing result or judgement of a hard-stop obligation stays; only a re-signed contract changes what it means (VA-6)
    if ((h.kind === "result" || h.kind === "judgement") && h.verdict !== "pass" && obs.get(String(h.target ?? ""))?.hard_stop === true) throw new Refusal([`${String(h.target)} is a hard-stop obligation: its failing ${String(h.kind)} cannot be retracted.`, "If the check itself was wrong, a person changes the contract (the obligation or the claim) and signs it again."]);
    // RT1: retracting is a person's act
    const via = personOnly("retracting a record");
    const travels = inFile.some((x) => x.id === h.id);
    const body = { kind: "retract", rev: String(h.rev ?? rev), retracts: h.id, reason: req(flags, "reason"), by: req(flags, "by"), via };
    const r = travels ? attest(root, flags, body) : put(root, body);
    say(`retracted ${h.id.slice(0, 12)} (${String(h.kind)} ${String(h.target ?? h.lens ?? h.retracts?.toString().slice(0, 12) ?? "")})  ${r.id.slice(0, 12)}`, `The record stays ${travels ? "in .harness/attested.jsonl" : "in the ledger"}; the gate ignores it and says that it was retracted, by whom and why.`, ...(travels ? [ATTESTED_SAID] : []));
    return EXIT.commit;
  }
  if (format === "review") {
    const score = num(flags, "score");
    const confidence = num(flags, "confidence");
    if (score < 0 || score > 1 || confidence < 0 || confidence > 1) throw new Refusal("--score and --confidence must be between 0 and 1");
    const lens = req(flags, "lens");
    const rubrics = allItems(loadPacks(packRoots(root)).packs).filter((i) => i.kind === "rubric" && i.status !== "deprecated").map((i) => i.id);
    if (!rubrics.includes(lens)) throw new Refusal([`"${lens}" is not a review lens in any installed pack.`, `Lenses: ${[...new Set(rubrics)].sort().join(", ")}. Read one with \`harness reuse show core/<lens>\`.`]);
    // G4 (W-14): the gate fails a review by an author of this revision's checks; say so now, before it is on record
    const who = nameKey;
    const reviewer = req(flags, "reviewer");
    if (readChain(paths(root).ledger).records.some((x) => x.kind === "result" && x.rev === rev && who(String(x.author ?? "")) === who(reviewer) && who(reviewer) !== "")) throw new Refusal([`${reviewer} wrote checks at this revision (--author of a recorded result), so their review does not count.`, "Ask someone who did not write the checks, a person or a fresh agent, to review and record it."]);
    const r = attest(root, flags, { kind: "review", rev, rev_tops, lens, score, confidence, reviewer, by: reviewer, note: opt(flags, "note") ?? "", via: process.stdin.isTTY ? "terminal" : "no-terminal" });
    say(`review  ${String(r.lens)}  ${score} @ ${confidence}  by ${String(r.reviewer)}  ${r.id.slice(0, 12)}`, ATTESTED_SAID);
    return EXIT.commit;
  }
  if (format === "failfirst") {
    const target = mustKnow(req(flags, "target"));
    const srcs = reportFiles(many(flags, "file"));
    refuseStale(srcs);
    const src = srcs.length === 1 ? { path: srcs[0].path, sha256: srcs[0].sha256 } : { path: `${srcs.length} report files`, sha256: sha256(srcs.map((x) => x.sha256).join("\n")), files: srcs.map((x) => ({ path: x.path, sha256: x.sha256 })) };
    const cases = srcs.flatMap((one) => groupJUnit(one.text, { known, retired }).byTarget.get(target) ?? []);
    if (cases.length === 0) throw new Refusal(`${src.path} has no case citing ${target}`);
    const v = verdictOf(cases);
    if (v === "pass") throw new Refusal(`${target} passed on the base revision: it does not test the change (a new check must fail first)`);
    if (v !== "fail") throw new Refusal(`${target} was ${v} on the base revision, not a failing assertion: fail-first needs a real failure, not a crash or a skip`);
    const by = opt(flags, "by") ?? opt(flags, "author");
    if (by === undefined || by.trim() === "") throw new Refusal(["--by is required: the person who attests this failing run.", "A fail-first record is committed with the code in .harness/attested.jsonl, and every gate report names who attested it."]);
    // FF1 (R4, V2R-3): a report file handed in is not a run the harness saw, so a person attests it at a terminal and every
    // report says "attested by <who>, not observed". `harness run --fail-first` is the observed route (anyone, an agent too)
    const via = (() => { try { return personOnly("attesting a fail-first run"); } catch (e) { throw new Refusal([...(e instanceof Refusal ? e.lines : []), `The harness did not see this report made. To show a check fails first without a person, let the harness run it on the old code: harness run --fail-first --target ${target} --by <who> --file <report> -- <test command>`]); } })();
    const failed = [...new Set(cases.filter((c) => c.status !== "pass").map((c) => c.name))].sort();
    // FF1 (V4L-2): a base that names a commit is stored as the revision the gate reads from that commit, so the rule for an
    // observed record holds here too: made at the code being gated, it does not count. Refused now, at once.
    const given = req(flags, "base-rev");
    const baseCommit = refusing(() => revisionOfCommit(root, given));
    if (baseCommit && baseCommit.rev === rev) throw new Refusal([`--base-rev ${given} names the code being gated (commit ${baseCommit.commit.slice(0, 12)} has the same content, ${rev}): fail-first is evidence that the check fails on other code, so it would not count.`, "Name the commit before the change (the old code), or let the harness see it fail there: harness run --fail-first ..."]);
    const r = attest(root, flags, { kind: "failfirst", rev, target, base_rev: baseCommit ? baseCommit.rev : given, ...(baseCommit ? { base_given: given } : {}), verdict: v, cases: failed, how: "attested", obligation_sha256: obligationHash(contract, target), source: src, by, via });
    say(`${target}  failed first on ${String(r.base_rev).slice(0, 29)}${baseCommit ? ` (given as ${given}, commit ${baseCommit.commit.slice(0, 12)})` : ""}, attested by ${by} (not observed): ${failed.map((n) => n || "(the whole check)").join(", ")}  ${r.id.slice(0, 12)}`, ATTESTED_SAID);
    return EXIT.commit;
  }
  if (format === "judgement") {
    const target = mustKnow(req(flags, "target"));
    const o = obs.get(target);
    if (!o || o.depth !== "policy") throw new Refusal(`${target} is not a policy obligation`);
    const verdict = req(flags, "verdict");
    if (verdict !== "pass" && verdict !== "fail") throw new Refusal("--verdict must be pass or fail");
    const via = personOnly("recording a person's judgement");
    const r = attest(root, flags, { kind: "judgement", rev, rev_tops, target, verdict, by: req(flags, "by"), note: opt(flags, "note") ?? "", via });
    say(`${target}  judged ${verdict} by ${String(r.by)}  ${r.id.slice(0, 12)}`, ATTESTED_SAID);
    if (String(r.by).trim() !== String(o.judge ?? "").trim()) say(`note: the contract names ${o.judge} as the judge of ${target}. Every gate report will say that ${String(r.by)} judged instead.`);
    if (verdict === "fail") say(o.hard_stop ? "The obligation is hard-stop: it stands until a person changes the contract and signs it again; it cannot be retracted, and a later pass does not erase it." : "A failing judgement stands until a person retracts it (record --format retract); a later pass does not erase it.");
    return EXIT.commit;
  }
  throw new Refusal("--format must be one of junit, exit, proof, mutation-pit, mutation-elements, mutation-summary, review, failfirst, judgement, retract, waiver");
}

/**
 * PF2: how a command reads a proof file: "argument" (it names the file), "folder" (it names a folder that holds it),
 * "package" (it builds the Lake package or Cargo crate that holds it: lake build, cargo verus, cargo kani), or ""
 * when nothing on the command line reaches the file.
 * @param {string} root the folder the command runs in
 * @param {string[]} argv
 * @param {string} file relative to root
 * @returns {string}
 */
export function commandReads(root, argv, file) {
  const abs = realOf(resolve(root, file));
  const inside = (/** @type {string} */ dir) => { const r = relative(dir, abs); return r !== "" && !r.startsWith("..") && resolve(dir, r) === abs; };
  const values = argv.slice(1).flatMap((a) => (a.includes("=") ? [a, a.slice(a.indexOf("=") + 1)] : [a]));
  for (const v of values) { const p = realOf(resolve(root, v)); if (p === abs) return "argument"; }
  for (const v of values) { const p = resolve(root, v); if (existsSync(p) && statSync(p).isDirectory() && inside(realOf(p))) return "folder"; }
  const prog = (argv[0] ?? "").replace(/\\/g, "/").split("/").pop()?.replace(/\.(exe|cmd|bat)$/i, "") ?? "";
  const sub = argv.slice(1).filter((a) => !a.startsWith("-"));
  const builds = (prog === "lake" && sub[0] === "build") ? ["lakefile.lean", "lakefile.toml"] : (prog === "cargo" && (sub[0] === "verus" || sub[0] === "kani")) ? ["Cargo.toml"] : null;
  if (!builds) return "";
  // the package the command builds: its folder (lake -d DIR, cargo --manifest-path DIR/Cargo.toml), or the folder it runs in
  const di = argv.findIndex((a) => a === "-d" || a === "--dir" || a === "--manifest-path");
  const named = argv.find((a) => a.startsWith("--manifest-path=") || a.startsWith("--dir="))?.split("=")[1] ?? (di > 0 ? argv[di + 1] : undefined);
  const pkg = realOf(named === undefined ? root : /Cargo\.toml$/.test(named) ? dirname(resolve(root, named)) : resolve(root, named));
  if (!builds.some((m) => existsSync(join(pkg, m))) || !inside(pkg)) return "";
  // the nearest package around the file must be that one (a nested package is not built by the outer build)
  for (let d = dirname(abs); inside(pkg) || d === pkg; d = dirname(d)) {
    if (d === pkg) return "package";
    if (builds.some((m) => existsSync(join(d, m)))) return "";
    if (dirname(d) === d) break;
  }
  return "";
}

/**
 * PF9 (VP-2), PF16: the checker entry of the engine that the command starts, and the program it starts (real path,
 * version); refuses (nothing run, nothing recorded) a command that starts no checker of the engine, or passes it an option that makes it run something else.
 * @param {string} root
 * @param {string} engine
 * @param {string[]} argv
 * @returns {{ checker: string, path: string, version: string }}
 */
function checkerFor(root, engine, argv) {
  const ENGINES = enginesOf(loadConfig(root));
  if (!Object.hasOwn(ENGINES, engine)) throw new Refusal(`--engine must be one of ${Object.keys(ENGINES).join(", ")} (or one declared under proof.engines in config.json)`);
  const def = ENGINES[engine];
  const hit = checkerOf(def.checkers, argv);
  if (hit === "") {
    const list = def.checkers.length ? def.checkers.map((c) => `"${c}"`).join(", ") : "none: name them under proof.other_checkers in .harness/config.json";
    throw new Refusal([`"${argv.join(" ")}" does not start a checker of engine ${engine}. Its checkers: ${list}.`, "A proof run must start the engine's own checker: any other program could print anything and exit 0. Nothing was run or recorded."]);
  }
  for (const o of def.refused_options ?? []) {
    const a = argv.find((x) => x === o || x.startsWith(`${o}=`) || (o.length === 2 && x.startsWith(o)));
    if (a !== undefined) throw new Refusal([`${a}: with this option ${argv[0]} runs or loads something other than the proof, or changes how it is checked.`, "Leave it out. Nothing was run or recorded."]);
  }
  return { checker: hit, ...checkerProgram(root, engine, argv[0] ?? "") };
}

/** PF16: the real path of the file a command's first word starts, "" when there is none. @param {string} word @param {string} cwd */
const programPath = (word, cwd) => findProgram(word, cwd)?.real ?? "";

/**
 * PF16 (V2P-5, V2P-10): the program a proof run starts, resolved and checked before anything runs. Refused: a program
 * inside the repository (the project could ship one that prints anything); for a built-in engine, a script; for
 * `other` or a declared engine, a built-in engine's checker under another name (a link to it, a copy of it, or its
 * real file name), so that engine's own rules are not skipped. Returns the real path and the version line it prints.
 * @param {string} root
 * @param {string} engine
 * @param {string} word the command's first word
 * @returns {{ path: string, version: string }}
 */
function checkerProgram(root, engine, word) {
  const path = programPath(word, root);
  if (path === "") throw new Refusal(`could not find the program "${word}" (on PATH or as a path). Nothing was run or recorded.`);
  const topR = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8" });
  const top = realOf(topR.status === 0 ? topR.stdout.trim() : root);
  if (insideFolder(path, top)) throw new Refusal([`"${word}" is ${path}, inside the repository: a program the project ships could print anything and exit 0.`, "A checker is a program installed outside the repository (on PATH). Nothing was run or recorded."]);
  const builtIn = engine !== "other" && Object.hasOwn(BUILTIN_ENGINES, engine);
  if (builtIn && isScript(path)) throw new Refusal([`"${word}" is ${path}, a script: a script is never the checker of the built-in engine ${engine}, because it can print anything.`, "Call the checker's own program. Nothing was run or recorded."]);
  if (!builtIn) {
    const base = (/** @type {string} */ p) => (p.replace(/\\/g, "/").split("/").pop() ?? "").replace(/\.exe$/i, "");
    const size = statSync(path).size;
    for (const [name, d] of Object.entries(BUILTIN_ENGINES)) for (const c of d.checkers) {
      const w = c.trim().split(/\s+/)[0];
      if (["java", "cargo"].includes(w)) continue;
      const other = programPath(w, root);
      const same = base(path) === w || (other !== "" && (other === path || (statSync(other).size === size && sha256(readFileSync(other)) === sha256(readFileSync(path)))));
      if (same) throw new Refusal([`"${word}" is ${path}, which is ${w}, the checker of the built-in engine ${name}${other === path || base(path) === w ? "" : " (a copy of it)"}: under ${engine} its rules would be skipped.`, `Run it as --engine ${name}. Nothing was run or recorded.`]);
    }
  }
  return { path, version: versionOf(path, root) };
}

/** @param {string} root @param {Flags} flags @param {string[]} rest */
function cmdRun(root, flags, rest) {
  const contract = loadContract(root);
  const target = req(flags, "target");
  if (!knownTargets(root, contract).known.has(target)) throw new Refusal(`"${target}" is not an obligation or a kept case in the contract`);
  if (rest.length === 0) throw new Refusal("give the command after --, e.g. harness run --target C2.a -- npm test");
  const timeout = opt(flags, "timeout-ms") ? num(flags, "timeout-ms") : 600000;
  if (!(timeout > 0)) throw new Refusal("--timeout-ms must be a positive number of milliseconds");
  const started = Date.now();
  // X15: on Windows, npm, mvn, gradlew and pytest are often .cmd shims that only cmd.exe can start; every argument is quoted for it
  // PF2: a proof run names its proof files, and each must be one the command really reads
  const engine = opt(flags, "engine");
  // PF9 (VP-2): a proof run starts one of the engine's checkers, or nothing runs and nothing is recorded
  const prog = engine === undefined ? { checker: "", path: "", version: "" } : checkerFor(root, engine, rest);
  const checker = prog.checker;
  const proofFiles = engine === undefined ? null : proofSources(root, many(flags, "proof-file"), engine);
  if (engine === undefined && many(flags, "proof-file").length) throw new Refusal("--proof-file needs --engine: a proof run names its checker");
  const expectAll = engine === undefined ? opt(flags, "expect-all") : successLine(root, engine, opt(flags, "expect-all"), "expect_all");
  if (engine === undefined && expectAll !== undefined) throw new Refusal("--expect-all is for proofs: give --engine");
  if (engine !== undefined) needsOutputCheck(enginesOf(loadConfig(root)), engine, successLine(root, engine, opt(flags, "expect"), "expect"), successLine(root, engine, expectAll, "expect_all"), true);
  /** @type {Array<{ path: string, sha256: string, named: string }>} */
  const ties = [];
  if (proofFiles) {
    const o = obligationsOf(contract).find((x) => x.id === target);
    if (!o || o.depth !== "proven") throw new Refusal(`${target} is not a proven obligation: run it without --engine`);
    const untied = [];
    for (const f of proofFiles) {
      const how = commandReads(root, rest, f.path);
      if (how === "") untied.push(f.path); else ties.push({ path: f.path, sha256: f.sha256, named: how });
    }
    if (untied.length) throw new Refusal([`the command does not read ${untied.join(", ")}: it is not one of its arguments, under a folder it names, or in the Lake package or Cargo crate it builds.`, "Name each proof file in the command (lake env lean Proofs/Main.lean; verus src/lib.rs), or run the build that holds it (lake build; cargo verus build; cargo kani). Nothing was run or recorded."]);
  }
  const failFirst = flags["fail-first"] === true;
  if (failFirst && engine !== undefined) throw new Refusal("--fail-first is for checks, not proofs: give no --engine");
  if (!failFirst && many(flags, "file").length) throw new Refusal("--file is for --fail-first: the report the command writes");
  const ffBy = failFirst ? opt(flags, "by") ?? opt(flags, "author") : undefined;
  if (failFirst && (ffBy === undefined || ffBy.trim() === "")) throw new Refusal("--by is required with --fail-first: who ran the check on the old code (a person, or the agent)");
  const ffFiles = failFirst ? many(flags, "file").map((f) => resolve(f)) : [];
  const ffBefore = new Map(ffFiles.map((f) => [f, existsSync(f) ? sha256(readFileSync(f)) : ""]));
  // PF14: a Lean checker run must not change the Lean sources it checks (build-time code can rewrite them)
  const leanBefore = engine === "lean4" ? leanSources(root) : null;
  const plan = planRun(rest, process.platform, process.env, existsSync);
  const r = spawnSync(plan.file, plan.args, { cwd: root, encoding: "utf8", timeout, maxBuffer: 256 * 1024 * 1024, windowsVerbatimArguments: plan.windowsVerbatimArguments });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  const timedOut = r.error !== undefined && /** @type {NodeJS.ErrnoException} */ (r.error).code === "ETIMEDOUT";
  // X8: a command that could not be started is a mistake in the command line, not evidence about the code
  if (r.error && !timedOut) throw new Refusal(`could not run "${rest[0]}": ${r.error.message}. Nothing was recorded.`);
  if (leanBefore) {
    const touched = changedSources(leanBefore, leanSources(root));
    if (touched.length) throw new Refusal([`the checker run changed, added or removed Lean sources or the lakefile: ${touched.join(", ")}.`, "Code that runs while the project is built rewrote what Lean checks (PF14). Read those files; nothing was recorded."]);
  }
  const expect = engine === undefined ? opt(flags, "expect") : successLine(root, engine, opt(flags, "expect"), "expect");
  /** @type {string} */
  let verdict = timedOut ? "unknown" : r.error ? "error" : r.status === 0 ? "pass" : "fail";
  if (verdict === "pass" && proofFiles && (expect !== undefined || expectAll !== undefined)) verdict = outputProves(out, expect, expectAll, onlyLine(root, engine ?? "", expect, expectAll)) ? "pass" : "fail";
  else if (verdict === "pass" && expect !== undefined && !out.includes(expect)) verdict = "fail";
  const runRev = revDetailOf(root, flags);
  // FF1 (R4, V2R-3): the observed route to a fail-first record: the harness runs the check on the old code and sees it
  // fail. With --file, the JUnit report the command wrote during this run names the cases that failed.
  if (failFirst) {
    if (timedOut || r.error) throw new Refusal(`${rest[0]} ${timedOut ? "timed out" : "could not finish"}: a fail-first run needs a failing check, not a crash. Nothing was recorded.`);
    /** @type {string[]} */
    let failed = [""];
    /** @type {Record<string, unknown> | undefined} */
    let src;
    if (ffFiles.length) {
      for (const f of ffFiles) if (!existsSync(f) || sha256(readFileSync(f)) === ffBefore.get(f)) throw new Refusal(`${f} was not written by this run (${existsSync(f) ? "its content is what it was before the command ran" : "it does not exist"}): give the report the command writes. Nothing was recorded.`);
      const srcs = reportFiles(ffFiles);
      const { known, retired } = knownTargets(root, contract);
      const cases = srcs.flatMap((one) => groupJUnit(one.text, { known, retired }).byTarget.get(target) ?? []);
      if (cases.length === 0) throw new Refusal(`the report this run wrote has no case citing ${target}. Nothing was recorded.`);
      if (verdictOf(cases) !== "fail") throw new Refusal(`${target} was ${verdictOf(cases)} in this run, not a failing assertion: a fail-first run must fail on the old code. Nothing was recorded.`);
      failed = [...new Set(cases.filter((c) => c.status !== "pass").map((c) => c.name))].sort();
      src = srcs.length === 1 ? { path: srcs[0].path, sha256: srcs[0].sha256 } : { path: `${srcs.length} report files`, sha256: sha256(srcs.map((x) => x.sha256).join("\n")), files: srcs.map((x) => ({ path: x.path, sha256: x.sha256 })) };
    } else if (r.status === 0) throw new Refusal(`${rest.join(" ")} passed (exit 0): a fail-first run must fail on the old code. Nothing was recorded.`);
    const rec = attest(root, flags, { kind: "failfirst", rev: runRev.rev, target, base_rev: runRev.rev, verdict: "fail", cases: failed, how: "observed", obligation_sha256: obligationHash(contract, target), output_sha256: sha256(out), command: rest, exit_code: r.status ?? -1, ...(src ? { source: src } : {}), by: String(ffBy), via: process.stdin.isTTY ? "terminal" : "no-terminal" });
    say(`${target}  FAILED FIRST, observed: \`${rest.join(" ")}\` exit ${r.status ?? "none"} at ${runRev.rev.slice(0, 17)}; failing: ${failed.map((n) => n || "(the whole check)").join(", ")}  ${rec.id.slice(0, 12)}`, `It counts only for a gate at other code than ${runRev.rev.slice(0, 17)} (FF1, V3-3): it shows the check fails here, so put the new code back before you gate.`, ATTESTED_SAID);
    return EXIT.commit;
  }
  /** @type {Record<string, unknown> | undefined} */
  let proof;
  if (proofFiles && engine !== undefined) {
    proof = { ...proofOf(root, contract, target, engine, proofFiles, "run", { out, expect, expectAll, passed: verdict === "pass" }), command: rest, checker, checker_path: prog.path, checker_version: prog.version, ties: ties.map((t) => ({ path: t.path, named: t.named })) };
    // PF8 (VP-1, VP-3, VP-4): for Lean 4 the harness asks Lean itself what the theorem means
    const o = obligationsOf(contract).find((x) => x.id === target);
    if (engine === "lean4" && verdict === "pass" && o?.proof?.theorem && o.proof.module && o.proof.context) {
      // PF16 (V3P-2): the pin runs the lake this command started when it started one; otherwise lake from PATH, checked the same way
      const lakeWord = /^lake(?:\.exe)?$/i.test((rest[0] ?? "").replace(/\\/g, "/").split("/").pop() ?? "") ? findProgram(rest[0], root)?.found : undefined;
      const pin = pinLean({ root, files: proofFiles, theorem: o.proof.theorem, module: o.proof.module, context: o.proof.context, statement: o.proof.statement, timeoutMs: timeout, ...(lakeWord ? { lake: lakeWord } : {}) });
      if ("error" in pin) {
        if (loadConfig(root).proof?.require_run !== false) throw new Refusal([`Lean could not be asked what ${o.proof.theorem} means: ${pin.error}.`, "The checker ran, and nothing was recorded: a Lean 4 proof counts only with Lean's own check (proof.require_run)."]);
        say(`Note: Lean could not be asked what ${o.proof.theorem} means (${pin.error}). proof.require_run is false, so the record is kept without that check, and the gate says so.`);
      } else {
        proof.pin = pin;
        say(pin.ok ? `Lean checked the meaning: ${o.proof.theorem} in ${o.proof.module} has the type of the contract's statement read with ${o.proof.context.length ? o.proof.context.join(", ") : "Lean's own library only"}; ${pin.replayed} constant(s) checked again by the kernel; axioms ${pin.axioms.join(", ") || "none"}.` : `Note: Lean's own check refused it: ${pin.why}`, ...(pin.statement_type ? [`  statement: ${pin.statement_type}`, `  theorem:   ${pin.theorem_type}`] : []), ...(pin.ok && pin.statement_shown ? [`  the statement as Lean read it (full names): ${pin.statement_shown}`] : []));
        // PF14: code that runs at build time makes the proof not pinned, unless a person waives each marker
        // PF16 (V3P-2): which lake and lean ran, and whether they are what lean-toolchain asks for
        if (pin.toolchain) { const tc = toolchainText(pin.toolchain); say(`Toolchain the check ran: ${tc.text}.`, ...(tc.mismatch ? [`Note: ${tc.mismatch}.`] : [])); }
        // V3P-1, V3P-5: reasons no person can waive
        if (pin.not_pinned.length) say(`Note: the gate counts this proof as NOT PINNED: ${pin.not_pinned.join("; ")}.`);
        if (pin.tripwire.length) say(`Note: code that runs while the project is built was found (PF14): ${pin.tripwire.map((t) => `${t.marker.slice(BUILD_PREFIX.length)} in ${t.path}:${t.line}`).join("; ")}.`, "Such code runs with your rights before and while Lean is asked, and can change what Lean reads. Unless a person reads each file and waives each marker for that exact file, the gate counts this proof as NOT PINNED. The tripwire looks for known spellings of such code; it is not a guarantee. A person who has read the file waives one marker with:", ...[...new Map(pin.tripwire.map((t) => [`${t.marker}\0${t.path}`, t])).values()].map((t) => `  harness record --format waiver --target ${target} --marker '${t.marker.replace(/'/g, "'\\''")}' --proof-file '${t.path.replace(/'/g, "'\\''")}' --reason "<what you read>" --by "<your name>"`), "Then a person runs `harness lock` in a terminal, and .harness/attested.jsonl and .harness/lock.json are committed (V4P-5).");
        if (pin.build_files.length) say(`Files this proof rests on, found from the import lines of the proof module and the context (a person reads them; the gate fails the proof if one changes): ${pin.build_files.map((f) => f.path).join(", ")}${pin.packages.length ? `; from dependency packages: ${pin.packages.length} module(s)` : ""}.`);
      }
    }
    // PF8: for Lean 4, Lean's own check builds the module itself, so a file outside what the build imports is still checked
    if (ties.some((t) => t.named !== "argument") && !(engine === "lean4" && loadConfig(root).proof?.require_run !== false)) say(`Note: ${ties.filter((t) => t.named !== "argument").map((t) => t.path).join(", ")} ${ties.filter((t) => t.named !== "argument").length === 1 ? "is" : "are"} only inside the package the command builds; a file the build does not import is not checked. Name it in the command to be sure.`);
  }
  const rec = put(root, { kind: "result", rev: runRev.rev, rev_tops: runRev.tops ?? undefined, target, verdict, counts: { total: 1, pass: verdict === "pass" ? 1 : 0, fail: verdict === "fail" ? 1 : 0, error: verdict === "error" ? 1 : 0, skipped: 0 }, format: proof ? "proof" : "exit", proof, tool: { name: rest[0], version: "", command: rest.join(" ") }, exit_code: r.status ?? -1, output_sha256: sha256(out), duration_ms: Date.now() - started, seed: opt(flags, "seed") ?? "", author: opt(flags, "author") ?? "" });
  // X12: a failing check's own output (its counterexample, its seed) is the most useful thing it printed: show its end
  if (verdict !== "pass") {
    const lines = out.replace(/\s+$/, "").split(/\r?\n/);
    if (lines.length > 0 && lines.join("") !== "") say(`--- last ${Math.min(40, lines.length)} line(s) of the output of ${rest[0]} ---`, ...lines.slice(-40), "---");
  }
  say(`${target}  ${verdict.toUpperCase()}${proof && verdict === "pass" ? gateWillFail(root, contract, target, proof) : ""}  exit ${r.status ?? "none"}  ${rec.id.slice(0, 12)}`);
  return EXIT.commit;
}

/** @param {string} root @param {string[]} pos @param {Flags} flags */
function cmdKeep(root, pos, flags) {
  const p = paths(root);
  const contract = loadContract(root);
  const sub = pos[0] ?? "list";
  const { records, errors } = readChain(p.kept);
  const bad = [...errors, ...verifyChain(records, "kept")];
  if (bad.length) throw new Refusal(bad);
  const retired = new Set(records.filter((k) => k.kind === "retire").map((k) => String(k.key)));
  if (sub === "list") {
    const live = records.filter((k) => k.kind === "kept");
    if (live.length === 0) say("No kept cases yet. Keep one when a failure is confirmed: harness keep add --title \"...\" --target <obligation>");
    for (const k of live) say(`${String(k.key)}${retired.has(String(k.key)) ? " (retired)" : ""}  ${String(k.title)}  [${String(k.bin ?? "")}]  from ${String(k.target ?? "-")}`);
    return EXIT.commit;
  }
  if (sub === "add") {
    const title = req(flags, "title");
    const target = opt(flags, "target") ?? "";
    if (target && !obligationsOf(contract).some((o) => o.id === target)) throw new Refusal(`"${target}" is not an obligation in the contract`);
    const oracle = opt(flags, "oracle") ?? "specified";
    if (!isOneOf(ORACLES, oracle)) throw new Refusal(`--oracle must be one of ${ORACLES.join(", ")}`);
    const approved = opt(flags, "approved-by") ?? "";
    if (oracle === "recorded" && approved === "") throw new Refusal("a kept case whose expected output is a recording needs --approved-by: an observed output is not automatically a correct one");
    if (oracle === "judged" && approved === "") throw new Refusal("a kept case judged by a person needs --approved-by naming that person");
    let origin = opt(flags, "origin") ?? "";
    if (origin) {
      const hits = readChain(p.ledger).records.filter((r) => r.id.startsWith(origin));
      if (hits.length !== 1) throw new Refusal(`--origin ${origin} matches ${hits.length} ledger records; give the id of the failing record`);
      origin = hits[0].id;
    }
    const bin = opt(flags, "bin") ?? "product-bug";
    if (!isOneOf(BINS, bin)) throw new Refusal(`--bin must be one of ${BINS.join(", ")}`);
    const key = `K${records.filter((k) => k.kind === "kept").length + 1}`;
    if (!KEPT_KEY.test(key)) throw new Refusal("internal: bad kept key");
    appendChain(p.kept, { kind: "kept", key, title, target, oracle, approved_by: approved, origin, bin, rev: revOf(root, flags) });
    advanceLock(root, "kept");
    say(`${key}  kept. Name its check for it so every later run proves it still holds: test_${key}__... (Python), ${key}__... (Java) or "[${key}] ${title}".`);
    return EXIT.commit;
  }
  if (sub === "retire") {
    const key = req(flags, "key");
    if (!records.some((k) => k.kind === "kept" && k.key === key)) throw new Refusal(`${key} is not a kept case`);
    if (retired.has(key)) throw new Refusal(`${key} is already retired`);
    const via = personOnly("retiring a kept case");
    appendChain(p.kept, { kind: "retire", key, reason: req(flags, "reason"), by: req(flags, "by"), via });
    // AT7, LK1 (V3-1): retiring a kept case weakens the gate, so only `harness lock` accepts it
    say(LOCK_WAITS("the retirement"));
    say(`${key} retired. The record stays in the chain; only its obligation to pass ends.`);
    return EXIT.commit;
  }
  throw new Refusal("keep: use list, add or retire");
}

/**
 * AT10 (D8): records a version before 0.2.0 wrote to the local ledger (judgements, reviews, retractions of them,
 * waivers, fail-first records) and the flake evidence of quarantines already in quarantine.json are copied into
 * .harness/attested.jsonl. Nothing is migrated silently: a person runs this, and every copy names the ledger record
 * it came from (the gate then reads it once, from the file). Each copy keeps the contract it was made for, so one
 * made for an older contract is listed as stale rather than counted.
 * @param {string} root @param {Flags} flags
 */
async function cmdAttest(root, flags) {
  if (flags["from-ledger"] !== true) throw new Refusal(["attest: use --from-ledger.", "It copies the records a person or a reviewer made into .harness/attested.jsonl, where an older version left them in the local ledger only."]);
  const p = paths(root);
  const contract = loadContract(root);
  /** @type {string[]} */
  const bad = [];
  // R5: nothing is copied from a ledger whose chain does not verify, or that changed after a lock that anchors it
  const ledger = loadChain(p.ledger, "ledger", bad);
  const att = readAttested(p.attested);
  bad.push(...att.problems);
  const lockRaw = (() => { try { return /** @type {Record<string, unknown>} */ (JSON.parse(readFileSync(p.lock, "utf8"))); } catch { return null; } })();
  if (lockRaw && typeof lockRaw.ledger_head === "string" && (lockRaw.ledger_head !== headOf(ledger) || Number(lockRaw.ledger_len ?? 0) !== ledger.length)) bad.push("the ledger changed without the lock following: nothing is copied from it");
  if (bad.length) throw new Refusal(["nothing was copied:", ...bad]);
  const copied = new Map(att.records.filter((r) => typeof r.from_ledger === "string").map((r) => [String(r.from_ledger), r.id]));
  // FF1 (R4): an older fail-first record names no failing case and no obligation: it is not copied, it is made again
  for (const r of ledger.filter((x) => x.kind === "failfirst" && !copied.has(x.id))) say(`left in the ledger: fail-first ${String(r.target)} (${r.id.slice(0, 12)}): it names no failing case and no obligation, so it would not count. Show the check fails first again: harness run --fail-first --target ${String(r.target)} ... on the old code.`);
  const todo = ledger.filter((r) => PERSON_KINDS.includes(String(r.kind)) && r.kind !== "failfirst" && !copied.has(r.id));
  const merged = [...ledger, ...att.records.map((r) => /** @type {ChainRecord} */ ({ ...r, prev: "" }))];
  const qList = readQuarantine(p.quarantine);
  const flakes = (Array.isArray(qList) ? qList : []).filter((q) => q && typeof q.target === "string" && Array.isArray(q.cases))
    .filter((q) => !att.records.some((r) => r.kind === "flake" && r.target === q.target && q.cases.every((/** @type {string} */ c) => Array.isArray(r.cases) && r.cases.includes(c))))
    .map((q) => ({ q, evidence: flakeEvidence(merged, q.target) }));
  const usable = flakes.filter((f) => f.evidence.cases.length > 0 && f.q.cases.every((/** @type {string} */ c) => f.evidence.cases.includes(c)));
  for (const f of flakes.filter((x) => !usable.includes(x))) say(`${f.q.target}: quarantined, but this ledger does not show its case(s) flaky: lift the quarantine, rerun at one revision, record both runs, and add it again.`);
  if (todo.length === 0 && usable.length === 0) { say("Nothing to bring: every record a person or a reviewer made is already in .harness/attested.jsonl."); return EXIT.commit; }
  const via = personOnly("bringing records into .harness/attested.jsonl");
  const on = asOfOf(flags);
  const hashNow = contractHash(contract);
  const revNow = revOf(root, flags);
  // R5, V2R-5, V2R-11: the person sees each record in full (what the ledger says, who, how, for which contract and
  // code) before anything is copied, and is asked at a terminal
  say("These records of the local ledger would be copied into .harness/attested.jsonl, which goes into Git and reaches CI's gate. The ledger is not anchored, so anyone could have appended them: read each one.");
  for (const r of todo) {
    const forContract = typeof r.contract_sha256 === "string" && r.contract_sha256 !== hashNow ? "made for an older contract: it will be listed as stale" : "for this contract";
    const forCode = (r.kind === "judgement" || r.kind === "review") && r.rev !== revNow ? "made for other code: it will be listed as stale; judge again" : r.kind === "judgement" || r.kind === "review" ? "for this code" : "";
    const whatSaid = r.kind === "judgement" ? String(r.verdict) : r.kind === "review" ? `${String(r.lens)} ${String(r.score)} @ ${String(r.confidence)}` : r.kind === "waiver" ? `"${String(r.marker)}" in ${String(r.path)}` : r.kind === "retract" ? `takes back ${String(r.retracts).slice(0, 12)}` : "";
    say(`  ${`${String(r.kind)} ${String(r.target ?? r.reviewer ?? "")} ${whatSaid}`.replace(/ +/g, " ").trim()} by ${String(r.by ?? r.reviewer ?? "(not named)")} (the ledger says: ${r.via === "terminal" ? "at a terminal" : r.via === "no-terminal" ? "without a terminal" : "nothing about how"}) on ${String(r.on ?? "?")}, ${[forContract, forCode].filter(Boolean).join(", ")}  ${r.id.slice(0, 12)}`);
  }
  for (const f of usable) say(`  flake evidence of ${f.q.target}: ${f.evidence.runs.length} run(s) of this ledger, cases ${f.evidence.cases.map((c) => c || "(the whole check)").join(", ")}`);
  if (process.stdin.isTTY) {
    const answer = await ask('Type "copy" to copy these records: ');
    if (answer === null || answer.trim() !== "copy") throw new Refusal(`nothing was copied${answer === null ? ": no answer (the input ended)" : ""}`);
  }
  let n = 0;
  for (const r of todo) {
    const { id, prev: _prev, ...rest } = r;
    let retracts = rest.retracts;
    if (r.kind === "retract") {
      retracts = copied.get(String(r.retracts ?? ""));
      if (retracts === undefined) { say(`left in the ledger: retraction ${id.slice(0, 12)} takes back a test result, which stays local (CI makes its own)`); continue; }
    }
    const by = String(r.by ?? r.reviewer ?? "").trim() || "(not named: written by a version before 0.2.0)";
    // R5, R7: only the fields this file knows are copied; the copy says it is one, and how the copy was made
    const keep = ["kind", "rev", "rev_tops", "target", "verdict", "note", "lens", "score", "confidence", "reviewer", "reason", "marker", "path", "sha256", "recorded_in_ci", "ci_env"];
    const picked = Object.fromEntries(Object.entries(rest).filter(([k, v]) => keep.includes(k) && v !== undefined));
    const { record } = refusing(() => appendAttested(p.attested, { ...picked, ...(r.kind === "retract" ? { retracts } : {}), by, via: r.via === "terminal" || r.via === "no-terminal" ? r.via : via, on, contract_sha256: typeof r.contract_sha256 === "string" ? r.contract_sha256 : hashNow, from_ledger: id, copied_via: via }));
    copied.set(id, record.id);
    n++;
    say(`copied ${String(r.kind)} ${String(r.target ?? r.lens ?? "")} ${id.slice(0, 12)} -> ${record.id.slice(0, 12)}`);
  }
  for (const f of usable) {
    const { record } = refusing(() => appendAttested(p.attested, { kind: "flake", target: f.q.target, cases: f.evidence.cases, runs: f.evidence.runs, obligation_sha256: obligationHash(contract, f.q.target), by: String(f.q.owner ?? "") || "(not named)", reason: String(f.q.reason ?? ""), via, on, contract_sha256: hashNow, copied_via: via }));
    n++;
    say(`copied the flake evidence of ${f.q.target} (${f.evidence.runs.length} run(s)) -> ${record.id.slice(0, 12)}`);
  }
  // AT7 (V3-1): copies wait for `harness lock` like every other record
  say(LOCK_WAITS("each copy"));
  unionAttribute(root);
  say(`${n} record(s) written to .harness/attested.jsonl, each marked as copied from a ledger in every report. Commit the file, and they reach CI's gate. The ledger keeps the originals, and the gate at this desk reads both.`);
  return EXIT.commit;
}

/** @param {string} root @param {string[]} pos @param {Flags} flags */
function cmdQuarantine(root, pos, flags) {
  const p = paths(root);
  const contract = loadContract(root);
  /** @type {Array<Record<string, string | string[]>>} */
  const list = existsSync(p.quarantine) ? /** @type {any} */ (readJson(p.quarantine)) : [];
  if (!Array.isArray(list)) throw new Refusal("quarantine.json must be a list");
  if ((pos[0] ?? "list") === "list") {
    if (list.length === 0) say("Nothing is quarantined.");
    for (const q of list) say(`${q.target}  until ${q.expires}  owner ${q.owner}  ${q.reason}${Array.isArray(q.cases) ? `  cases: ${q.cases.map((/** @type {string} */ c) => c || "(the whole check)").join(", ")}` : "  (no cases listed: written by an older version; lift it and add it again)"}`);
    return EXIT.commit;
  }
  if (pos[0] === "lift") {
    const target = req(flags, "target");
    if (!list.some((q) => q.target === target)) throw new Refusal(`${target} is not quarantined`);
    const before = hashOf(readQuarantine(p.quarantine));
    writeFileSync(p.quarantine, JSON.stringify(list.filter((q) => q.target !== target), null, 2) + "\n");
    advanceLock(root, "quarantine", before);
    say(`${target} is no longer quarantined: it counts again from the next gate.`);
    return EXIT.commit;
  }
  if (pos[0] !== "add") throw new Refusal("quarantine: use list, add or lift");
  const target = req(flags, "target");
  if (!knownTargets(root, contract).known.has(target)) throw new Refusal(`"${target}" is not an obligation or a kept case`);
  const expires = req(flags, "expires");
  if (!isDate(expires) || expires < asOfOf(flags)) throw new Refusal("--expires must be a real date, YYYY-MM-DD, today or later");
  if (expires > addDays(asOfOf(flags), 90)) throw new Refusal("a quarantine lasts 90 days at most. A check that will be off for longer is a hole: write it in the contract and have a person sign it.");
  // AT6: the flake evidence is read from the ledger and from flake records already committed, and written with the quarantine
  const evidence = flakeEvidence([...readChain(p.ledger).records, ...readAttested(p.attested).records.map((r) => /** @type {ChainRecord} */ ({ ...r, prev: "" }))], target);
  const cases = evidence.cases;
  if (cases.length === 0) throw new Refusal([`the ledger never shows ${target} both passing and failing at one revision.`, "Flaky is a recorded fact, not an opinion: rerun it at the same revision and record both results first."]);
  if (list.some((q) => q.target === target)) throw new Refusal(`${target} is already quarantined`);
  // C14: the gate never accepts a quarantine on a hard-stop obligation, so neither does the command
  if (obligationsOf(contract).some((o) => o.id === target && o.hard_stop)) throw new Refusal([`${target} belongs to a hard-stop claim: it cannot be quarantined.`, "Fix the check or the code. If the claim should not stop the line, a person changes the contract and signs it again."]);
  const via = personOnly("quarantining a check");
  const owner = req(flags, "owner");
  const reason = req(flags, "reason");
  // Q2: what is set aside is the cases seen flaky, not the obligation: any other case that fails still fails the gate
  list.push({ target, reason, owner, expires, added: asOfOf(flags), via, cases });
  list.sort((a, b) => (a.target < b.target ? -1 : 1));
  // AT6 (VA-7): the runs the quarantine rests on travel with it, so a CI gate with a fresh ledger sees the same flake.
  // A run carried there is never a pass: the gate reads it only as flake evidence. Written first: if the file cannot
  // take it, nothing is quarantined.
  const flake = attest(root, flags, { kind: "flake", target, cases, runs: evidence.runs, obligation_sha256: obligationHash(contract, target), by: opt(flags, "by") ?? owner, reason, via });
  writeFileSync(p.quarantine, JSON.stringify(list, null, 2) + "\n");
  // AT7, LK2 (V3-1): a quarantine added waits for `harness lock`, like the flake record above (whose note said so)
  say(`Flake evidence (${evidence.runs.length} run(s)) written to .harness/attested.jsonl  ${flake.id.slice(0, 12)}: commit it with quarantine.json.`);
  say(`${target} quarantined until ${expires}. Set aside: ${cases.map((c) => c || "(the whole check)").join(", ")}.`, "It shows as open in every gate report until then, and fails the gate after. Any other case of it that fails still fails the gate, and at least one case not set aside must run at this code: a quarantine is not a run.");
  return EXIT.commit;
}

/**
 * The gate's report from everything loaded: the ledger, the records of .harness/attested.jsonl, and the proof files
 * read again (PF2: one that changed without the revision moving does not count).
 * @param {string} root
 * @param {ReturnType<typeof loadAll>} a
 */
function gateOf(root, a) {
  /** @type {Record<string, string | null>} */
  const proofFiles = {};
  for (const r of a.ledger) for (const f of proofFilesOf(r)) {
    const path = String(f.path ?? "");
    if (path in proofFiles) continue;
    try { proofFiles[path] = sha256(readFileSync(resolve(root, path))); } catch { proofFiles[path] = null; }
  }
  return decide({ contract: a.contract, config: a.config, ledger: a.ledger, kept: a.kept, quarantine: a.quarantine, rev: a.rev, tops: a.tops, asOf: a.asOf, refusals: a.refusals, packItems: a.packItems, notes: a.notes, proofFiles, attested: a.attested, attestedCommitted: a.attestedCommitted, attestedAnchored: a.attestedAnchored });
}

/** @param {string} root @param {Flags} flags */
function cmdGate(root, flags) {
  const a = loadAll(root, flags);
  const report = gateOf(root, a);
  // X-14: a read-only checkout must not turn the decision into "invalid": the report files are a copy of it, not it
  for (const [file, text] of /** @type {Array<[string, string]>} */ ([[a.p.gateMd, renderGate(report)], [a.p.gateJson, JSON.stringify(report, null, 2) + "\n"]])) {
    try { writeFileSync(file, text); } catch (e) { process.stderr.write(`note: could not write ${relative(root, file)} (${/** @type {NodeJS.ErrnoException} */ (e).code ?? "error"}); the decision is unaffected.\n`); }
  }
  if (flags.json === true) say(JSON.stringify(report, null, 2));
  else {
    say(`GATE: ${report.decision.toUpperCase()} (exit ${report.exit}) for code state ${report.rev.slice(0, 17)}`);
    report.refusals.forEach((x) => say(`  refused: ${x}`));
    report.failures.forEach((x) => say(`  failed:  ${x}`));
    // PF8: a relaxed proof setting is said wherever the decision is said
    if (a.config.proof?.require_run === false) say("  relaxed: proof.require_run is false in config.json: a typed-in proof exit code counts, and a Lean 4 proof counts without Lean's own check of what it means.");
    // EV11 (V2P-14): relaxing evidence.require_run is said on the console too, not only in GATE.md
    if (a.config.evidence?.require_run === false) say("  relaxed: evidence.require_run is false in config.json: a test exit code typed in with record --format exit counts as a pass.");
    const ok = report.obligations.filter((o) => o.status === "pass").length;
    say(`  ${ok} of ${report.obligations.length} obligation(s) pass; ${report.obligations.filter((o) => o.status === "hole" || o.status === "quarantined").length} open; kept ${report.kept.filter((k) => k.status === "pass").length}/${report.kept.length}.`);
    // AT8 (R6, V2R-7): what came from the committed file. The records the decision rests on come first (up to 20),
    // then how many did not count and why, then as many of those as fit in 20 lines; GATE.md and gate.json list every one
    if (report.attested.length) {
      const usedL = report.attested.filter((l) => l.status === "used");
      const rest = report.attested.filter((l) => l.status !== "used");
      const n = (/** @type {string} */ st) => rest.filter((l) => l.status === st).length;
      const room = Math.max(0, 20 - Math.min(20, usedL.length));
      say(`  from .harness/attested.jsonl (${report.attested.length}):`, ...usedL.slice(0, 20).map((l) => `    ${attestedLine(l)}`),
        ...(usedL.length > 20 ? [`    ... and ${usedL.length - 20} more used`] : []),
        `    ${usedL.length} used; not counted: ${n("stale")} stale, ${n("unused")} unused, ${n("retracted")} retracted, ${n("not anchored")} not anchored${rest.length ? `; each listed in ${relative(root, a.p.gateMd)}` : ""}`,
        ...rest.slice(0, room).map((l) => `    ${attestedLine(l)}`), ...(rest.length > room ? [`    ... and ${rest.length - room} more not counted`] : []));
    }
    say(`  Report: ${relative(root, a.p.gateMd)}`);
  }
  return report.exit;
}

/** AT8: one record of .harness/attested.jsonl as the console shows it. @param {import("./lib/gate.mjs").AttestedLine} l */
function attestedLine(l) {
  return `${{ used: "used     ", unused: "UNUSED   ", stale: "STALE    ", retracted: "RETRACTED", "not anchored": "NOT ANCHORED" }[l.status] ?? l.status} ${l.kind} ${l.target} ${l.verdict} by ${l.by} on ${l.on}${l.copied ? " (copied from a ledger)" : ""}${l.via === "no-terminal" ? (["review", "failfirst"].includes(l.kind) ? " (made without a terminal)" : " (no terminal: test switch)") : ""}${l.committed === false ? " NOT COMMITTED" : ""}  ${l.id}${l.why ? `: ${l.why}` : ""}`;
}

/**
 * AT7 (R3, V2R-4): how a record of .harness/attested.jsonl says it was made. A line written by hand can say anything.
 * @param {Record<string, unknown>} r
 */
function madeHow(r) {
  if (typeof r.copied_via === "string" || typeof r.from_ledger === "string") return `copied from a ledger${r.copied_via === "terminal" ? " at a terminal" : " through the test switch"}`;
  // V3-2: a review and an observed fail-first come from commands anyone may run: say which, and that an agent may have
  const open = r.kind === "review" ? "harness record --format review" : r.kind === "failfirst" && r.how === "observed" ? "harness run --fail-first" : "";
  if (open) return `made by \`${open}\`, ${r.via === "terminal" ? "at a terminal" : "without a terminal"}; anyone may run it, an agent too`;
  return r.via === "terminal" ? "at a terminal" : "without a terminal: the test switch";
}

/** V3-2: what a fail-first record says it saw: the command the harness ran, its exit code and the code it ran on, or the report a person attested. @param {Record<string, unknown>} r */
function failFirstWhat(r) {
  if (r.how === "observed") return `${String(r.verdict)} (observed: \`${(Array.isArray(r.command) ? r.command : []).map(String).join(" ")}\` exit ${String(r.exit_code ?? "?")} at ${String(r.base_rev ?? "?").slice(0, 12)})`;
  const src = /** @type {{ path?: unknown } | undefined} */ (r.source);
  // V4L-2: the base revision of every fail-first record is shown, and what the person typed when it named a commit
  return `${String(r.verdict)} (attested${src && typeof src.path === "string" ? `, from ${src.path}` : ""} at ${String(r.base_rev ?? "?").slice(0, 29)}${typeof r.base_given === "string" ? ` (given as ${r.base_given})` : ""})`;
}

/**
 * AT7 (R3): one record as `harness lock` lists it: kind, target, what, by whom, how it was made, the day and the id.
 * @param {Record<string, unknown>} r
 */
function describeRecord(r) {
  const what = r.kind === "judgement" ? String(r.verdict) : r.kind === "failfirst" ? failFirstWhat(r) : r.kind === "review" ? `${String(r.lens)} ${String(r.score)} @ ${String(r.confidence)}` : r.kind === "retract" ? `takes back ${String(r.retracts).slice(0, 12)}` : r.kind === "waiver" ? `"${String(r.marker)}" in ${String(r.path)}` : r.kind === "flake" ? `flaky: ${(Array.isArray(r.cases) ? r.cases : []).map((c) => String(c) || "(the whole check)").join(", ")}` : "";
  return `${`${String(r.kind)} ${String(r.target ?? r.reviewer ?? "")} ${what}`.replace(/ +/g, " ").trim()} by ${String(r.by ?? "?")} (${madeHow(r)}) on ${String(r.on ?? "?")}  ${String(r.id ?? "").slice(0, 12)}`;
}

/**
 * A file as the last 50 commits that touched it held it, newest first. Used to say what a removed record or entry was.
 * @param {string} root @param {string} file
 * @returns {Generator<string>}
 */
function* fileHistory(root, file) {
  const rel = relative(root, file).replace(/\\/g, "/");
  const log = spawnSync("git", ["log", "--format=%H", "-n", "50", "--", rel], { cwd: root, encoding: "utf8" });
  for (const c of log.status === 0 ? log.stdout.split("\n").filter(Boolean) : []) {
    const v = spawnSync("git", ["show", `${c}:./${rel}`], { cwd: root, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 });
    if (v.status === 0) yield v.stdout;
  }
}

/** AT7 (V3-1): one quarantine entry as `harness lock` lists it. @param {any} q */
function describeQuarantine(q) {
  const cases = Array.isArray(q?.cases) ? q.cases.map((/** @type {unknown} */ c) => String(c) || "(the whole check)").join(", ") : "(no cases listed)";
  return `quarantine ${String(q?.target)} set aside: ${cases}, until ${String(q?.expires)}, owner ${String(q?.owner)} (${q?.via === "terminal" ? "at a terminal" : q?.via === "no-terminal" ? "without a terminal: the test switch" : "says nothing about how"}) added ${String(q?.added ?? "?")}: ${String(q?.reason)}`;
}

/** AT7 (V3-1): one kept-case record as `harness lock` lists it. @param {ChainRecord} r */
function describeKept(r) {
  if (r.kind === "retire") return `retire kept case ${String(r.key)} by ${String(r.by ?? "?")} (${r.via === "terminal" ? "at a terminal" : "without a terminal: the test switch"}): ${String(r.reason ?? "")}  ${r.id.slice(0, 12)}`;
  return `kept case ${String(r.key)} "${String(r.title ?? "")}" for ${String(r.target ?? "")}, oracle ${String(r.oracle ?? "")}${r.approved_by ? `, approved by ${String(r.approved_by)}` : ""}  ${r.id.slice(0, 12)}`;
}

/**
 * AT7 (R3, V2R-6, V3-1): every change since the lock that only `harness lock` accepts, one line each and never cut: each
 * record of .harness/attested.jsonl added or removed, each quarantine entry added or removed, each kept-case record
 * appended since the lock (with no lock: each retirement). A lock that does not list its records (written before
 * 0.2.0's last round) can only say the file changed: every record now is listed. Lines that are not changes (a heading)
 * do not start with "+ ", "- " or "~ ", so the count of changes is the count of lines that do. LK4 (V4L-1): first, each
 * change to the rest of what the lock anchors: each setting (old value, new value, "relaxed" where weaker), the
 * contract (what changed in its obligations, and who signed it) or its signature alone, each pack, the ledger.
 * @param {string} root @param {Record<string, unknown> | null} lock
 * @param {ReturnType<typeof loadAll>} a
 * @returns {string[]}
 */
function lockChanges(root, lock, a) {
  /** @type {string[]} */
  const out = [];
  /** V3-4: what only a person makes comes first, so a flood of open records cannot bury it: removals, then person-only acts, then the rest. @type {Array<{ rank: number, text: string }>} */
  const items = [];
  const rankOf = (/** @type {Record<string, unknown>} */ r) => (r.kind === "review" || (r.kind === "failfirst" && r.how === "observed") ? 2 : 1);
  // LK4 (V4L-1): what the lock anchors besides the records, first of all (rank -1), so no flood of records buries it:
  // each setting, the contract and its signature, each pack and the ledger. "~ " marks a change; it is counted.
  if (lock !== null) {
    const anchored = (/** @type {string} */ text) => items.push({ rank: -1, text });
    if (typeof lock.config_sha256 === "string" && lock.config_sha256 !== hashOf(a.config)) {
      const was = lock.config !== null && typeof lock.config === "object" ? flatSettings(lock.config) : null;
      if (was === null) anchored("~ settings: config.json changed, and the last lock does not record the settings, so they cannot be named one by one: read `git diff .harness/config.json`");
      else {
        const now = flatSettings(a.config);
        for (const k of [...new Set([...was.keys(), ...now.keys()])].sort()) if (was.get(k) !== now.get(k)) anchored(`~ setting ${k} ${was.get(k) ?? "(unset)"} -> ${now.get(k) ?? "(unset)"}${relaxedSetting(k, was.get(k), now.get(k)) ? ", relaxed" : ""}`);
      }
    }
    const sigOf = (/** @type {unknown} */ s) => { const g = /** @type {Record<string, unknown> | null | undefined} */ (s); return g && typeof g === "object" ? `by ${String(g.signed_by)} on ${String(g.signed_on)} (${g.via === "terminal" ? "at a terminal" : "without a terminal: the test switch"}) for ${String(g.sha256).slice(0, 12)}` : "not signed"; };
    const hashNow = contractHash(a.contract);
    if (typeof lock.contract_sha256 === "string" && lock.contract_sha256 !== hashNow) {
      const oldObs = new Map((Array.isArray(lock.obligations) ? lock.obligations : []).map((/** @type {any} */ o) => [String(o?.id), o]));
      /** @type {string[]} */
      const what = [];
      for (const o of obligationsOf(a.contract)) {
        const w = oldObs.get(o.id);
        if (!w) what.push(`${o.id} is new (${o.scope}/${o.depth})`);
        else {
          if (w.scope !== o.scope || w.depth !== o.depth) what.push(`${o.id} moved from ${w.scope}/${w.depth} to ${o.scope}/${o.depth}`);
          if ((w.statement_sha256 ?? "") !== (o.proof ? statementHash(o.proof.statement) : "")) what.push(`${o.id}: the statement being proven changed`);
        }
        oldObs.delete(o.id);
      }
      for (const id of oldObs.keys()) what.push(`${id} was removed`);
      anchored(`~ contract ${lock.contract_sha256.slice(0, 12)} -> ${hashNow.slice(0, 12)}: ${what.length ? what.join("; ") : "the story or a claim's text changed"} (read \`git diff .harness/contract.json\`); signed ${sigOf(a.contract.signature)}${a.contract.signature?.sha256 === hashNow ? "" : ", NOT for this content"}`);
    } else if ("signature" in lock && JSON.stringify(lock.signature ?? null) !== JSON.stringify(a.contract.signature ?? null)) anchored(`~ signature ${sigOf(lock.signature)} -> ${sigOf(a.contract.signature)}`);
    const packsWas = /** @type {Record<string, unknown>} */ (lock.packs !== null && typeof lock.packs === "object" ? lock.packs : {});
    const packsNow = packDigests(a);
    for (const [name, v] of Object.entries(packsNow)) if (!(name in packsWas)) anchored(`+ pack ${name} ${v}`); else if (packsWas[name] !== v) anchored(`~ pack ${name} ${String(packsWas[name])} -> ${v}`);
    for (const name of Object.keys(packsWas)) if (!(name in packsNow)) anchored(`- pack ${name} ${String(packsWas[name])}`);
    if (typeof lock.ledger_head === "string" && (lock.ledger_head !== headOf(a.ledger) || Number(lock.ledger_len ?? 0) !== a.ledger.length)) anchored(containsHead(a.ledger, lock.ledger_head) ? `+ ledger: ${a.ledger.length - Number(lock.ledger_len ?? 0)} record(s) added outside \`harness record\`` : "- ledger: the record the lock anchored is gone (the ledger was truncated or replaced)");
  }
  // the records of .harness/attested.jsonl
  const was = lock && Array.isArray(lock.attested_ids) ? new Set(lock.attested_ids.map(String)) : null;
  if (!(lock !== null && String(lock.attested_sha256 ?? hashOf([])) === a.attestedDigest)) {
    const added = a.attested.filter((r) => was === null || !was.has(r.id));
    const nowIds = new Set(a.attested.map((r) => r.id));
    const gone = was === null ? [] : [...was].filter((id) => !nowIds.has(id)).sort();
    /** @type {import("./lib/attest.mjs").AttestedRecord[]} */
    const old = [];
    if (gone.length) for (const text of fileHistory(root, a.p.attested)) { old.push(...parseAttested(text).records); if (gone.every((id) => old.some((r) => r.id === id))) break; }
    if (was === null && lock !== null) out.push("the last lock does not list its records, so every record of .harness/attested.jsonl is listed:");
    items.push(...added.map((r) => ({ rank: rankOf(r), text: `+ ${describeRecord(r)}` })), ...gone.map((id) => { const r = old.find((x) => x.id === id); return { rank: 0, text: `- ${r ? describeRecord(r) : `record ${id.slice(0, 12)} (no longer in the file)`}` }; }));
  }
  // the entries of quarantine.json: the ones the lock anchored are found in the file's history by their digest
  const qNow = readQuarantine(a.p.quarantine);
  const qWas = String(lock?.quarantine_sha256 ?? hashOf([]));
  if (Array.isArray(qNow) && qWas !== hashOf(qNow)) {
    /** @type {any[] | null} */
    let qOld = qWas === hashOf([]) ? [] : null;
    if (qOld === null) for (const text of fileHistory(root, a.p.quarantine)) { try { const v = JSON.parse(text); if (hashOf(v) === qWas && Array.isArray(v)) { qOld = v; break; } } catch { /* not JSON then */ } }
    if (qOld === null) out.push("quarantine.json as the lock anchored it is not in the file's last 50 commits, so every entry is listed:");
    const key = (/** @type {unknown} */ q) => JSON.stringify(q);
    const before = new Set((qOld ?? []).map(key)), after = new Set(qNow.map(key));
    items.push(...qNow.filter((q) => !before.has(key(q))).map((q) => ({ rank: 1, text: `+ ${describeQuarantine(q)}` })), ...(qOld ?? []).filter((q) => !after.has(key(q))).map((q) => ({ rank: 0, text: `- ${describeQuarantine(q)}` })));
  }
  // the kept cases: a chain, so what is new is what comes after the record the lock anchored
  const keptLen = Number(lock?.kept_len ?? 0);
  if (lock === null) items.push(...a.kept.filter((r) => r.kind === "retire").map((r) => ({ rank: 1, text: `+ ${describeKept(r)}` })));
  else if (String(lock.kept_head ?? "") !== headOf(a.kept) && headOf(a.kept.slice(0, keptLen)) === String(lock.kept_head ?? "")) items.push(...a.kept.slice(keptLen).map((r) => ({ rank: r.kind === "retire" ? 1 : 2, text: `+ ${describeKept(r)}` })));
  // a stable sort: within a rank, the order of the files
  return [...out, ...items.map((x, i) => ({ ...x, i })).sort((x, y) => x.rank - y.rank || x.i - y.i).map((x) => x.text)];
}

/**
 * Each pack as the lock anchors it: its version and a digest of each item's file, not only the index (editing a cited
 * pattern is a change).
 * @param {ReturnType<typeof loadAll>} a
 * @returns {Record<string, string>}
 */
function packDigests(a) {
  return Object.fromEntries(a.packs.map((p) => [p.name, `${p.version}:${hashOf(p.items.map((it) => [it, (() => { try { return sha256(readFileSync(join(p.dir, it.file))); } catch { return "missing"; } })()])).slice(0, 16)}`]));
}

/** @param {string} root @param {Flags} flags */
async function cmdLock(root, flags) {
  const a = loadAll(root, flags);
  // re-locking is how a person accepts a change to the kept cases (after a merge, say), so "the lock did not follow" is not a refusal here.
  // AT7: `lock --check` reads only: a line of .harness/attested.jsonl that is not a good record is drift it reports, not a crash
  const badLines = a.refusals.filter((r) => r.startsWith(".harness/attested.jsonl line"));
  // AT12: records not anchored are what writing the lock is for (and what lock --check reports as drift)
  const blocking = a.refusals.filter((r) => !r.includes("without the lock following") && !r.startsWith(".harness/lock.json is missing:") && !(flags.check === true && badLines.includes(r)));
  if (blocking.length) throw new Refusal(blocking);
  const anchorsLedger = (() => { try { return typeof JSON.parse(readFileSync(a.p.lock, "utf8")).ledger_head === "string"; } catch { return false; } })();
  // VA-4: writing the lock is how a person accepts the contract, the settings, the kept cases and the quarantine as
  // they are now, so it is a person's act; `lock --check` reads only and is open to everyone (CI runs it)
  const via = flags.check === true ? undefined : personOnly("writing the lock");
  const lockNow = (() => { try { const v = JSON.parse(readFileSync(a.p.lock, "utf8")); return v !== null && typeof v === "object" && !Array.isArray(v) ? /** @type {Record<string, unknown>} */ (v) : null; } catch { return null; } })();
  const changes = lockChanges(root, lockNow, a);
  const now = {
    format: "ath-lock/v1",
    ...(via ? { via } : {}),
    contract_sha256: contractHash(a.contract),
    obligations: obligationsOf(a.contract).map((o) => ({ id: o.id, scope: o.scope, depth: o.depth, ...(o.proof ? { statement_sha256: statementHash(o.proof.statement) } : {}) })).sort((x, y) => (x.id < y.id ? -1 : 1)),
    ...(flags["with-ledger"] === true || anchorsLedger ? { ledger_head: headOf(a.ledger), ledger_len: a.ledger.length } : {}),
    kept_head: headOf(a.kept), kept_len: a.kept.length,
    config_sha256: hashOf(a.config),
    config: a.config,
    quarantine_sha256: hashOf(readQuarantine(a.p.quarantine)),
    attested_sha256: a.attestedDigest,
    attested_ids: a.attested.map((r) => r.id).sort(),
    packs: packDigests(a),
    // LK4 (V4L-1): the signature, so a signature changed on the same content is listed too
    signature: a.contract.signature ?? null,
  };
  if (flags.check !== true) {
    // AT7 (R3, V2R-6, V3-1): before the lock accepts them, the person is shown every change only a lock accepts, in
    // full, and at a terminal types how many there are. A wrong number, an empty line or the end of the input writes nothing
    const count = changes.filter((c) => /^[+~-] /.test(c)).length;
    if (changes.length === 0 && lockNow !== null) say("Since the last lock: nothing changed that only `harness lock` accepts.");
    if (changes.length) {
      say(`Since the last lock: ${count} change(s) that only \`harness lock\` accepts (settings, the contract and its signature, packs, the ledger, kept cases, entries of quarantine.json, records of .harness/attested.jsonl; "relaxed" marks a setting whose new value makes the gate accept more). Each record says how it claims it was made; a line written by hand can claim anything, so read \`git diff .harness/\` too:`, ...changes.map((c) => `  ${c}`));
      if (process.stdin.isTTY) {
        const answer = await ask(`Type the number of changes listed above to accept them and write the lock: `);
        if (answer === null) throw new Refusal("the lock was not written: no answer (the input ended)");
        if (answer.trim() === "") throw new Refusal("the lock was not written: no number was typed");
        if (answer.trim() !== String(count)) throw new Refusal(`the lock was not written: "${answer.trim()}" is not the number of changes listed. Read the listing again (the count is in its first line), then run harness lock again`);
      }
    }
    writeFileSync(a.p.lock, JSON.stringify(now, null, 2) + "\n");
    if (a.attested.length) unionAttribute(root);
    say(`LOCK: written (${now.obligations.length} obligation(s), kept ${now.kept_len}${"ledger_len" in now ? `, ledger ${now.ledger_len}` : ", ledger not anchored"}). Commit .harness/lock.json.`);
    return EXIT.commit;
  }
  if (!existsSync(a.p.lock)) throw new Refusal("no lock to check: a person runs `harness lock` in a terminal, and it is committed");
  const old = /** @type {Record<string, any>} */ (readJson(a.p.lock));
  if (old === null || typeof old !== "object" || Array.isArray(old)) throw new Refusal("lock.json must be a JSON object: run `harness lock` again");
  /** @type {string[]} */
  const drift = [];
  if (old.contract_sha256 !== now.contract_sha256) drift.push("the contract changed since the lock");
  const oldObs = new Map((Array.isArray(old.obligations) ? old.obligations : []).map((/** @type {any} */ o) => [o.id, o]));
  for (const o of now.obligations) {
    const was = oldObs.get(o.id);
    if (!was) drift.push(`${o.id} is new`);
    else {
      if (was.scope !== o.scope || was.depth !== o.depth) drift.push(`${o.id} moved from ${was.scope}/${was.depth} to ${o.scope}/${o.depth}`);
      if ((was.statement_sha256 ?? "") !== (("statement_sha256" in o ? o.statement_sha256 : "") ?? "")) drift.push(`${o.id}: the statement being proven changed`);
    }
    oldObs.delete(o.id);
  }
  for (const id of oldObs.keys()) drift.push(`${id} was removed`);
  if (typeof old.config_sha256 === "string" && old.config_sha256 !== now.config_sha256) {
    const keys = changedSettings(old.config, a.config);
    drift.push(`the gate settings (config.json) changed since the lock${keys ? `: ${keys.join("; ")}` : " (this lock does not record the settings, so the keys cannot be named)"}`);
  }
  if (String(old.kept_head ?? "") !== now.kept_head || Number(old.kept_len ?? 0) !== now.kept_len) drift.push("the kept cases changed since the lock (a kept case retired or added, or the file edited)");
  if (String(old.quarantine_sha256 ?? hashOf([])) !== now.quarantine_sha256) drift.push("quarantine.json changed since the lock (a quarantine added, or the file edited)");
  if (String(old.attested_sha256 ?? hashOf([])) !== now.attested_sha256) drift.push(".harness/attested.jsonl changed since the lock (a record made by any command, a line added, removed or edited by hand, or a merge); none of its records counts until a person reads them and runs `harness lock` in a terminal");
  // AT7 (V3-1): what `harness lock` will list for a person, in full
  if (changes.length) drift.push(`what a person accepts with harness lock (${changes.filter((c) => /^[+~-] /.test(c)).length} change(s)):`, ...changes.map((c) => `  ${c}`));
  drift.push(...badLines.map((l) => `refused: ${l}`));
  // LK3 (V2A-3): say what a pack change is and what a person does. The harness's own pack changes with an upgrade, a team's pack with an edit
  const shipped = new Set(a.packs.filter((pk) => resolve(pk.dir).startsWith(resolve(SKILL_DIR, "packs") + sep)).map((pk) => pk.name));
  for (const [name, v] of Object.entries(now.packs)) {
    const was = (old.packs ?? {})[name];
    if (was === v) continue;
    const ver = (/** @type {unknown} */ x) => (typeof x === "string" && x.includes(":") ? x.slice(0, x.indexOf(":")) : "unknown version");
    if (was === undefined) drift.push(`pack ${name} is new since the lock: a person reads it and runs \`harness lock\` in a terminal`);
    else if (shipped.has(name)) drift.push(`pack ${name} changed: it ships with the harness (${name}@${ver(was)} when the lock was written, ${name}@${ver(v)} now), so the harness was upgraded or its files were edited. Nothing in the repository changed. A person reads CHANGELOG.md ("Upgrading"), runs \`harness lock\` in a terminal, and commits .harness/lock.json`);
    else drift.push(`pack ${name} changed: a file of .harness/packs/${name} changed since the lock. A person reads \`git diff .harness/packs/${name}\`, runs \`harness lock\` in a terminal, and commits .harness/lock.json`);
  }
  for (const name of Object.keys(old.packs ?? {})) if (!(name in now.packs)) drift.push(`pack ${name} was removed`);
  if (drift.length === 0) { say("LOCK: unchanged"); return EXIT.commit; }
  say("LOCK: DRIFT", ...drift.map((d) => `  ${d}`));
  return EXIT.reject;
}

/** @param {string} root @param {string[]} pos @param {Flags} flags */
function cmdPack(root, pos, flags) {
  const p = paths(root);
  const sub = pos[0] ?? "list";
  if (sub === "add") {
    if (!pos[1]) throw new Refusal("pack add <directory>");
    const pack = refusing(() => addPack(pos[1], p.packs));
    say(`${pack.previous === null ? "Added" : `Updated ${pack.name} ${pack.previous} ->`} ${pack.name}@${pack.version} (${pack.items.length} item(s)) in .harness/packs/. Cite items as "uses": "${pack.name}/<item>".`);
    return EXIT.commit;
  }
  if (sub === "export") {
    const from = join(p.packs, opt(flags, "pack") ?? "local");
    const out = refusing(() => exportPack(from, req(flags, "to"), req(flags, "as")));
    say(`Exported ${out.items} item(s) as ${out.name}@${out.version} to ${out.dir}.`, `Another repository takes it with: harness pack add ${out.dir}`);
    return EXIT.commit;
  }
  if (sub !== "list") throw new Refusal("pack: use list, add <directory>, or export --as <name> --to <folder> [--pack local]");
  const { packs, errors } = loadPacks(packRoots(root));
  if (errors.length) throw new Refusal(errors);
  for (const pk of packs) {
    say(`${pk.name}@${pk.version}  ${pk.items.length} item(s)  ${pk.description}`);
    const kinds = PACK_KINDS.map((k) => [k, pk.items.filter((i) => i.kind === k).length]).filter(([, n]) => Number(n) > 0).map(([k, n]) => `${n} ${k}${Number(n) === 1 ? "" : "s"}`);
    say(`    ${kinds.join(", ")}`);
  }
  return EXIT.commit;
}

/** @param {string} root @param {string[]} pos @param {Flags} flags */
function cmdReuse(root, pos, flags) {
  const { packs, errors } = loadPacks(packRoots(root));
  if (errors.length) throw new Refusal(errors);
  const items = allItems(packs);
  if (pos[0] === "show") {
    const it = items.find((i) => i.ref === pos[1]);
    if (!it) throw new Refusal(`no item ${pos[1] ?? ""}: try \`harness reuse search <words>\``);
    say(`# ${it.ref}@${it.version} — ${it.title} (${it.kind})`, "", readFileSync(it.path, "utf8"));
    return EXIT.commit;
  }
  if (pos[0] !== "search" || pos.length < 2) throw new Refusal("reuse search <words> [--kind pattern|relation|generator|operator|rubric|adapter|lesson]  ·  reuse show <pack>/<item>");
  const hits = search(items, pos.slice(1).join(" "), opt(flags, "kind"));
  if (hits.length === 0) { say("Nothing matches. If you write something new, say why in \"novel\" and capture it afterwards: harness capture ..."); return EXIT.commit; }
  for (const h of hits.slice(0, 12)) say(`${h.ref}  (${h.kind})  ${h.title}`, `    ${h.summary}`);
  return EXIT.commit;
}

/** @param {string} root @param {Flags} flags */
function cmdCapture(root, flags) {
  const kind = req(flags, "kind");
  const out = refusing(() => capture({
    destRoot: paths(root).packs, pack: opt(flags, "pack") ?? "local", kind, id: req(flags, "id"), title: req(flags, "title"), summary: req(flags, "summary"),
    tags: (opt(flags, "tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean), fromFile: req(flags, "from"), origin: opt(flags, "origin"), by: opt(flags, "by"), reviewed: asOfOf(flags),
    reserved: loadPacks([join(SKILL_DIR, "packs")]).packs.map((pk) => pk.name),
  }));
  say(`Captured ${out.ref} (pack version ${out.version}). The next story can cite it with "uses": "${out.ref}".`, "To share it beyond this repository: harness pack export --as <team-name> --to <your team's packs folder>");
  return EXIT.commit;
}

/** @param {string} root */
function cmdIndex(root) {
  const p = paths(root);
  /** @type {Contract | null} */
  let contract = null;
  try { contract = loadContract(root); } catch { contract = null; }
  const { packs } = loadPacks(packRoots(root));
  const md = renderIndex({ contract, items: allItems(packs), keptCount: readChain(p.kept).records.length, ledgerCount: readChain(p.ledger).records.length, hasGate: existsSync(p.gateMd), cli: "harness" });
  mkdirSync(p.dir, { recursive: true });
  writeFileSync(p.indexMd, md);
  say(`Written ${relative(root, p.indexMd)}.`);
  return EXIT.commit;
}

/** @param {string} root @param {Flags} flags */
function cmdExportTnh(root, flags) {
  const a = loadAll(root, flags);
  const report = gateOf(root, a);
  const hardStop = new Set(obligationsOf(a.contract).filter((o) => o.hard_stop).map((o) => o.id));
  // AT5: reviews made for this contract in .harness/attested.jsonl are soft lenses too
  const hashNow = contractHash(a.contract);
  const x = exportTnh({ contract: a.contract, report, ledger: [...a.ledger, ...a.attested.filter((r) => r.kind === "review" && r.contract_sha256 === hashNow).map((r) => /** @type {ChainRecord} */ ({ ...r, prev: "" }))], hardStop, before: num(flags, "before"), tau: a.config.review.tau, weights: a.config.review.weights });
  if (!x.ok) throw new Refusal(x.message);
  const out = resolve(root, opt(flags, "out") ?? join(".harness", "tnh"));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "lens.yaml"), x.lensYaml);
  writeFileSync(join(out, "bundle.json"), JSON.stringify(x.bundle, null, 2) + "\n");
  say(`Wrote ${relative(root, join(out, "lens.yaml"))} and bundle.json.`, "Run: tnh validate lens.yaml && tnh cycle --lens lens.yaml --bundle bundle.json --out out/ --state state/ --anchor ../anchor.log");
  x.unmapped.forEach((u) => say(`  not mapped: ${u}`));
  return EXIT.commit;
}

const HELP = `harness — record what the tools printed, then decide.

First run
  init [--strict] [--here]    create .harness/ with a starter contract at the top of the repository (--here: in this folder)
  check                       validate the contract; every problem is named
  map                         lay the claims on the grid: where each is checked, and how strongly
  rev [--rev R]               print the code state evidence is tied to (--rev unversioned: outside Git only)
  guide [term]                plain-language definitions: generated, service, kept ...
  help                        this text

Evidence (nothing is run unless you use \`run\`)
  record --format junit --file <xml or directory of xml> [--seed S] [--author A] [--target <id>]   (--file may repeat)
  record --format exit --target <id> --exit-code N [--output-file F] [--expect TEXT] [--timed-out]   (typed in: a pass counts only with evidence.require_run false)
  record --format proof --target <id> --engine <lean4|verus|bend|dafny|kani|tla|smt|other> --exit-code N --proof-file F [--proof-file F ...] [--output-file F --expect LINE | --expect-all LINE] [--axioms-file F]   (F may be a folder: its files of that engine)
  record --format mutation-pit --file mutations.xml [--scope S]          (Java: PIT)
  record --format mutation-elements --file <json> [--scope S]            (Stryker family)
  record --format mutation-summary --killed N --survived N [--timeout N] [--no-coverage N] [--killing C1.a,C2.a] [--scope S]   (any other tool, e.g. mutmut)
  record --format review --lens L --score 0..1 --confidence 0..1 --reviewer WHO [--note TEXT]
  record --format failfirst --target <id> --base-rev REV --file <xml> --by WHO   (a person attests a failing run; every report says "not observed")
  record --format judgement --target <id> --verdict pass|fail --by WHO [--note TEXT]   (a person, at a terminal)
  record ... [--tool NAME] [--tool-version V] [--command CMD]   (any format: the tool that made the report; --scope S: how much a mutation run covered)
  record --format retract --id <record id> --reason R --by WHO                (a person takes back a mistaken record, or a retraction)
  record --format waiver --target <id> --marker M --proof-file F --reason R --by WHO   (a person: a scan marker in F is a false alarm, or a build:... marker in the lakefile or a Lean module the proof or its context imports was read and accepted)
  (judgement, review, failfirst, waiver, and a retraction of one of them, are written to .harness/attested.jsonl: commit it, and CI's gate reads them)
  run --target <id> [--seed S] [--author A] [--expect TEXT] [--timeout-ms N] [--engine E --proof-file F ... [--expect-all LINE]] [--fail-first --by WHO [--file F]] -- <command ...>   (with --engine: a proof; the command must start one of the engine's checkers, a program outside the repository (never a script for a built-in engine), and read each F; for lean4 the harness then asks Lean what the theorem means, in a copy of the revision, with a lake and lean outside the repository, and reads the files it finds from the import lines, as it reads them (a project written to attack the check can make Lean read others), for known spellings of build-time code: a tripwire, not a guarantee. With --fail-first: the check run on the old code must fail; F is the report the command writes)

Rails
  keep add --title T [--target <id>] [--origin <ledger id>] [--oracle O] [--approved-by WHO] [--bin B]   ·   keep list   ·   keep retire --key K1 --reason R --by WHO
  quarantine add --target <id> --reason R --owner O --expires YYYY-MM-DD [--by WHO]   (writes its flake evidence to .harness/attested.jsonl)   ·   quarantine lift --target <id>   ·   quarantine list

Decide
  sign --by "<person>"        a person signs the contract (refused without a terminal)
  gate [--as-of YYYY-MM-DD] [--json]   writes .harness/GATE.md; exit 0 commit, 2 reject, 3 invalid, 5 halt
  lock [--check] [--with-ledger]   a person anchors the contract, settings, kept cases, packs and .harness/attested.jsonl (listing every change to them in full, each relaxed setting marked, then asking for their number; no other command moves the lock over a record) (and the ledger, if you commit it); --check: anyone
  export-tnh --before N [--out DIR]   lens.yaml + bundle.json for tnh (default: .harness/tnh)
  attest --from-ledger        (a person) list, then copy, records an older version left in the local ledger into .harness/attested.jsonl (marked "copied from a ledger")

Reuse (search before you write; capture after you learn)
  reuse search <words> [--kind K]   ·   reuse show <pack>/<item>
  pack list   ·   pack add <dir>   ·   pack export --as <name> --to <folder> [--pack local]
  capture --kind K --id ID --title T --summary S --from FILE [--pack NAME] [--tags a,b] [--origin WHERE] [--by WHO]
  index                       write .harness/INDEX.md, the file an agent reads first

Every command accepts --root <dir>. Without it: the nearest folder at or above this one that holds .harness/,
looking no higher than the top of the Git repository (outside Git, up to /). init without --here uses the top of the repository.`;

/**
 * @param {string[]} argv
 * @returns {Promise<number>}
 */
export async function main(argv) {
  try {
    const { pos, flags, rest } = parseArgs(argv);
    const cmd = flags.help === true ? "help" : pos[0];
    const root = opt(flags, "root") !== undefined ? resolve(req(flags, "root")) : findRoot(process.cwd(), cmd, flags.here === true);
    switch (cmd) {
      case "init": return cmdInit(root, flags);
      case "check": return cmdCheck(root);
      case "sign": return await cmdSign(root, flags);
      case "map": return cmdMap(root);
      case "guide": {
        const text = renderGuide(pos.slice(1).join(" ") || undefined);
        // W-12: an unknown word is a refusal, so a script or an agent notices it got nothing
        if (text.startsWith("No guide entry")) throw new Refusal(text.trim());
        say(text);
        return EXIT.commit;
      }
      case "rev": say(revOf(root, flags)); return EXIT.commit;
      case "record": return cmdRecord(root, flags);
      case "run": return cmdRun(root, flags, rest);
      case "keep": return cmdKeep(root, pos.slice(1), flags);
      case "quarantine": return cmdQuarantine(root, pos.slice(1), flags);
      case "gate": return cmdGate(root, flags);
      case "lock": return await cmdLock(root, flags);
      case "pack": return cmdPack(root, pos.slice(1), flags);
      case "reuse": return cmdReuse(root, pos.slice(1), flags);
      case "capture": return cmdCapture(root, flags);
      case "index": return cmdIndex(root);
      case "export-tnh": return cmdExportTnh(root, flags);
      case "attest": return await cmdAttest(root, flags);
      case undefined: case "help": say(HELP); return EXIT.commit;
      default: throw new Refusal(`unknown command "${cmd}". Run \`harness help\`.`);
    }
  } catch (e) {
    if (e instanceof Refusal) { for (const l of e.lines) process.stderr.write(`refused: ${l}\n`); return EXIT.invalid; }
    const code = /** @type {NodeJS.ErrnoException} */ (e).code;
    if (typeof code === "string" && ["EISDIR", "ENOTDIR", "ENOENT", "EACCES", "EPERM", "ELOOP", "EEXIST"].includes(code)) { process.stderr.write(`refused: ${e instanceof Error ? e.message : String(e)}\n`); return EXIT.invalid; }
    process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`);
    return EXIT.error;
  }
}

// X6: compare real paths, or a symlinked entry (npm's bin link, `install --link`) would run nothing and exit 0
const isMain = (() => { try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
// X1: a closed pipe (`harness gate | head`) must not turn into a stack trace or change the exit code
if (isMain) for (const s of [process.stdout, process.stderr]) s.on("error", (e) => { if (/** @type {NodeJS.ErrnoException} */ (e).code !== "EPIPE") throw e; });
if (isMain) main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
