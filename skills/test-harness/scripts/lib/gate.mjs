// @ts-check
/**
 * The gate. A pure function from recorded facts to a decision: it reads no files, runs nothing and calls no model.
 *
 * Global laws (each is a test in tests/gate.test.mjs):
 *   G1 determinism      same inputs, same report, byte for byte
 *   G2 veto dominance   one failed obligation means no commit, whatever else is green
 *   G3 evidence or hole every active obligation is passed by evidence at THIS revision, or is a signed, unexpired hole
 *   G4 no silent self-approval  unsigned, edited, rolled-back or unknown inputs are invalid, and an author's review does not count.
 *                       What only a person may do (sign, write the lock, retire a kept case, judge a policy, quarantine, retract) is refused without a terminal;
 *                       when the test switch is used instead, the report says so. What the tool cannot prove is in references/10-limits.md.
 *   G5 kept stays kept  every kept case that was not retired passes at this revision
 *   G6 weaker is louder holes, quarantines, missing calibration and unproven assumptions are always listed, never hidden
 *   G7 order            the order of unrelated ledger records never changes the decision
 */
import { checkSignature, contractHash, needsEvidence, obligationsOf, statementHash } from "./contract.mjs";
import { mutationScore, scanListHash } from "./ledger.mjs";
import { LEAN_STANDARD_AXIOMS } from "./proof.mjs";
import { PIN_VERSION, toolchainText } from "./leanpin.mjs";
import { DEPTHS, EXIT, SCOPES, checkerOf, enginesOf } from "./taxonomy.mjs";
import { obligationHash, orderAttested } from "./attest.mjs";

/** @typedef {import("./types.mjs").Contract} Contract */
/** @typedef {import("./types.mjs").Config} Config */
/** @typedef {import("./types.mjs").ObligationStatus} ObligationStatus */
/** @typedef {import("./chain.mjs").ChainRecord} ChainRecord */
/**
 * Q1: a quarantine sets aside the CASES a person saw flaky, for at most 90 days from the day it was added.
 * @typedef {{ target: string, reason: string, owner: string, expires: string, added: string, via: string, cases: string[] }} Quarantine
 */

/**
 * @typedef {Object} GateInput
 * @property {Contract} contract            already validated
 * @property {Config} config
 * @property {ChainRecord[]} ledger          already chain-verified
 * @property {ChainRecord[]} kept            already chain-verified
 * @property {Quarantine[]} quarantine
 * @property {string} rev
 * @property {Record<string, string> | null} [tops]  a digest per top-level entry of the repository now (W-8), when read from Git
 * @property {string} asOf                   YYYY-MM-DD; the only clock the gate knows
 * @property {string[]} refusals             reasons the inputs cannot be trusted (found while loading)
 * @property {Set<string> | null} packItems  "<pack>/<item>" for every installed item, or null when no pack is installed
 * @property {string[]} [notes]              things the loader noticed that weaken the result (for example: no lock file)
 * @property {Record<string, string | null>} [proofFiles]  PF2: the sha256 of each proof file named by a proof record, read now (null: missing)
 * @property {import("./attest.mjs").AttestedRecord[]} [attested]  AT1-AT8: the records of .harness/attested.jsonl, each already matching its id
 * @property {string[] | null} [attestedCommitted]  AT8: the ids of those records in the last commit (HEAD), or null when that cannot be read
 * @property {boolean} [attestedAnchored]  AT12 (R2): true only when the committed lock anchors exactly these records; otherwise none of them counts
 */

/**
 * @typedef {Object} Report
 * @property {"ath-gate/v1"} format
 * @property {"commit" | "reject" | "invalid" | "halt"} decision
 * @property {number} exit
 * @property {string} rev
 * @property {string} as_of
 * @property {string} contract_sha256
 * @property {string} signed_by
 * @property {string[]} refusals
 * @property {string[]} failures
 * @property {ObligationStatus[]} obligations
 * @property {Array<{ key: string, title: string, status: "pass" | "fail", detail: string }>} kept
 * @property {Array<{ key: string, title: string, by: string, reason: string }>} kept_retired  every retired kept case, for ever
 * @property {{ mutation: null | { score: number, totals: Record<string, number>, survivors: number, unkilled_targets: string[] }, fail_first_missing: string[] }} calibration
 * @property {{ reviews: number, reviewers: string[], score: number | null, tau: number, required: boolean }} soft
 * @property {{ uses: number, novel: number, undeclared: string[] }} reuse
 * @property {Record<string, Record<string, { pass: number, fail: number, hole: number }>>} grid
 * @property {string[]} candidates
 * @property {AttestedLine[]} attested  AT8: every record taken from .harness/attested.jsonl, counted or not, in one place
 * @property {string[]} notes
 */

/**
 * AT8: one record of .harness/attested.jsonl as the report lists it.
 * @typedef {{ id: string, kind: string, target: string, verdict: string, by: string, on: string, via: string, status: "used" | "unused" | "stale" | "retracted" | "not anchored", why: string, committed: boolean | null, copied: boolean }} AttestedLine
 */

/**
 * PF6: what Lean's #print axioms said, as recorded.
 * @param {Record<string, unknown>} p
 * @returns {{ checked: boolean, list: string[], extra: string[], count: number }}
 */
function axiomsOf(p) {
  const a = /** @type {import("./types.mjs").AxiomsView | undefined} */ (p.axioms);
  if (!a || !Array.isArray(a.list) || !Array.isArray(a.extra)) return { checked: false, list: [], extra: [], count: 0 };
  return { checked: true, list: a.list.map(String), extra: a.extra.map(String), count: Number(a.count ?? 1) };
}

/**
 * The gate's verdict on one proof record, in order: statement, engine, tie, scan (markers a person waived for that exact
 * file do not count; PF8 meaning markers do not count once Lean checked the meaning), marker list, output, files,
 * command (PF9), how it was recorded (PF8: proof.require_run), Lean's own check (PF8), axioms. Exported so that
 * `run` and `record` can say what the gate will say (VP-11).
 * @param {import("./types.mjs").Obligation} o
 * @param {Record<string, unknown>} p the record's proof part
 * @param {Config} config
 * @param {Record<string, import("./taxonomy.mjs").EngineDef>} ENGINES
 * @param {(marker: string, sha: unknown, path: unknown) => boolean} waived
 * @param {Record<string, string | null> | undefined} [files] the proof files and context files as read now
 * @returns {{ status: "pass" | "fail", detail: string }}
 */
export function judgeProof(o, p, config, ENGINES, waived, files) {
  const fail = (/** @type {string} */ detail) => /** @type {const} */ ({ status: "fail", detail });
  const engine = String(p.engine);
  const def = ENGINES[engine];
  const requireRun = config.proof?.require_run !== false;
  const pin = /** @type {Record<string, any> | null} */ (p.pin !== null && typeof p.pin === "object" ? p.pin : null);
  // once Lean was asked, it says what the text means better than any marker can, whatever it answered
  const moot = new Set(engine === "lean4" && pin !== null ? def?.meaning ?? [] : []);
  const perFile = Array.isArray(p.files) && p.files.every((/** @type {unknown} */ f) => f !== null && typeof f === "object" && Array.isArray(/** @type {Record<string, unknown>} */ (f).found)) ? /** @type {Array<{ found: string[], sha256: unknown, path?: unknown }>} */ (p.files) : null;
  const forbidden = !Array.isArray(p.forbidden) ? null : (perFile ? [...new Set(perFile.flatMap((f) => f.found.filter((m) => !waived(m, f.sha256, f.path))))].sort() : /** @type {string[]} */ (p.forbidden)).filter((m) => !moot.has(m));
  const waivedCount = perFile ? perFile.reduce((n, f) => n + f.found.filter((m) => waived(m, f.sha256, f.path) && !moot.has(m)).length, 0) : 0;
  const mootFound = perFile ? [...new Set(perFile.flatMap((f) => f.found.filter((m) => moot.has(m))))].sort() : [];
  // PF14: code that runs at build time, found by the tripwire; a person may waive a marker for one file's exact content
  const trip = pin !== null && Array.isArray(pin.tripwire) ? /** @type {Array<{ path: unknown, sha256: unknown, marker: unknown, line: unknown }>} */ (pin.tripwire) : [];
  const tripOpen = trip.filter((t) => !waived(String(t.marker), t.sha256, t.path));
  const tripWaived = trip.length - tripOpen.length;
  // PF8, PF13, PF14 (V2P-6): Lean's own check, made by this version of the harness, with no build-time code left open
  // V3P-1, V3P-5: reasons no waiver lifts (a module the harness could not follow, words from a dependency package)
  const notPinned = pin !== null && Array.isArray(pin.not_pinned) ? pin.not_pinned.map(String) : [];
  const leanPinned = engine === "lean4" && pin !== null && pin.ok === true && pin.v === PIN_VERSION && tripOpen.length === 0 && notPinned.length === 0;
  if (p.statement_sha256 !== (o.proof ? statementHash(o.proof.statement) : "")) return fail("the proof is about a different statement than the one in the contract");
  if (o.proof && engine !== o.proof.engine) return fail(`proved with ${engine}, but the contract names ${o.proof.engine}`);
  // V2P-6: once Lean has compared the theorem's type with the statement, the text tie is not needed (a variable block)
  if (p.statement_found !== true && !leanPinned) return fail(`the proof files do not declare the contract's statement: nothing ties this checker run to the claim${typeof p.statement_why === "string" ? ` (${p.statement_why})` : ""}${engine === "lean4" && pin !== null && pin.ok === true && tripOpen.length ? `. Lean's own check would tie it, but it does not count while code that runs at build time is not waived (${tripOpen.map((t) => `${String(t.marker).replace(/^build:/, "")} in ${String(t.path)}`).join(", ")}): a person reads and waives each marker, or the statement is written in the file as the contract says` : ""}`);
  if (forbidden === null) return fail("the proof source was not scanned for unproven assumptions");
  if (forbidden.length > 0) return fail(`the proof rests on ${forbidden.join(", ")}: that is a hole, not a proof. If a marker is a false alarm, a person can waive it (record --format waiver); the waiver is written to .harness/attested.jsonl, which goes into Git with the code, so CI's gate reads it too (references/09-ci-and-agents.md, Records that travel)`);
  if (p.scan_list_sha256 !== scanListHash(engine, config.proof?.forbid?.[engine] ?? [], ENGINES)) return fail("scanned with another marker list than the one in force now (the built-in list or proof.forbid in config.json changed since): run the checker and record again");
  if (def?.one_check === true && p.checks !== 1) return fail(`the proof files hold ${typeof p.checks === "number" ? p.checks : "no counted"} (check-sat) command(s): exactly one is needed, so that the solver's one line of output is its verdict on the statement`);
  if (def && !def.exit_means_proved && p.output_checked !== true) return fail(`for ${engine}, exit 0 does not mean proved, and this record did not read the checker's output: record it with --output-file and --expect or --expect-all`);
  const changed = changedProofFile(p, files);
  if (changed) return fail(`the proof file ${changed} changed or is gone since it was scanned: run the checker and record again`);
  if (p.via === "run" && ranWhat(p) === null) return fail("the record does not say which command ran: run the checker with harness run --engine and record again");
  // PF16 (V2P-5): the program that ran, resolved to its real path, is in the record
  if (p.via === "run" && (typeof p.checker_path !== "string" || p.checker_path === "")) return fail("the record does not say which program ran (its real path and version): run the checker with harness run --engine again");
  if (p.via === "run" && def && checkerOf(def.checkers, ranWhat(p) ?? []) === "") return fail(`the command that ran (${(ranWhat(p) ?? []).join(" ")}) is not a checker of ${engine} under the settings in force (${def.checkers.join(", ") || "none named"})`);
  // PF8 (VP-4): an exit code someone typed in is not a checker run
  if (requireRun && p.via !== "run") return fail("the checker's exit code was typed in (record --format proof). proof.require_run is true (the default): a proof counts only when harness run --engine ran the checker. Run it that way, or a person sets proof.require_run to false in config.json, which every report then prints");
  /** @type {string[]} */
  let axiomsSeen = [];
  let leanPart = "";
  if (engine === "lean4") {
    const accepted = Array.isArray(o.proof?.axioms) ? o.proof.axioms : [];
    if (pin === null && requireRun) return fail("Lean was not asked what the theorem means (this record has no PF8 check: an older harness, or a record made without one): run harness run --engine lean4 again");
    if (pin !== null) {
      if (pin.v !== PIN_VERSION) return fail("Lean's check in this record was made by an older harness, without the checks of PF13, PF14 and PF16 as they are now (a copy built from source, the files found from their import lines and scanned, the lake and lean that ran checked and named): record the proof again with harness run --engine lean4");
      if (pin.ok !== true) return fail(`Lean's own check refused it: ${String(pin.why ?? "no reason recorded")}${pin.statement_type ? `. The contract's statement is ${String(pin.statement_type)}; the theorem Lean checked is ${String(pin.theorem_type)}` : ""}`);
      if (pin.theorem !== o.proof?.theorem || pin.module !== o.proof?.module || JSON.stringify(pin.context) !== JSON.stringify(o.proof?.context)) return fail(`Lean was asked about ${String(pin.theorem)} in ${String(pin.module)} read with [${(Array.isArray(pin.context) ? pin.context : []).join(", ")}]; the contract now names ${o.proof?.theorem} in ${o.proof?.module} read with [${(o.proof?.context ?? []).join(", ")}]: run the checker again`);
      const ctxChanged = changedProofFile({ files: pin.context_files }, files);
      if (ctxChanged) return fail(`the context file ${ctxChanged} changed or is gone since Lean read it: run the checker again`);
      const buildChanged = changedProofFile({ files: pin.build_files }, files);
      if (buildChanged) return fail(`${buildChanged}, a file Lean read for this proof, changed or is gone since: run the checker again`);
      axiomsSeen = Array.isArray(pin.axioms) ? pin.axioms.map(String) : [];
      const extra = axiomsSeen.filter((a) => !LEAN_STANDARD_AXIOMS.includes(a) && !(accepted.includes(a) && a !== "sorryAx"));
      if (extra.length) return fail(`Lean says the theorem rests on ${extra.join(", ")}: that is a hole, not a proof (a person may accept a named axiom by listing it under proof.axioms in the contract and signing again)`);
      leanPart = `, Lean checked the meaning (${o.proof?.theorem} in ${o.proof?.module}, read with ${(o.proof?.context ?? []).length ? (o.proof?.context ?? []).join(", ") : "Lean's own library only"}; ${Number(pin.replayed ?? 0)} constant(s) checked again by the kernel), axioms ${axiomsSeen.join(", ") || "none"}${axiomsSeen.some((a) => accepted.includes(a)) ? ` (accepted by the signed contract: ${axiomsSeen.filter((a) => accepted.includes(a)).join(", ")})` : ""}${typeof pin.statement_shown === "string" ? `; the statement as Lean read it: ${pin.statement_shown}` : ""}${pin.toolchain && typeof pin.toolchain === "object" ? `; toolchain ${toolchainText(pin.toolchain).text}${toolchainText(pin.toolchain).mismatch ? ` (NOTE: ${toolchainText(pin.toolchain).mismatch})` : ""}` : ""}${Array.isArray(pin.context_files) && pin.context_files.length ? `; context files ${pin.context_files.map((/** @type {any} */ f) => `${String(f.path)} (${String(f.sha256).slice(0, 12)})`).join(", ")}` : ""}${mootFound.length ? `; text markers made moot by that check: ${mootFound.join(", ")}` : ""}${tripWaived ? `; build-time code WAIVED by a person: ${trip.filter((t) => !tripOpen.includes(t)).map((t) => `${String(t.marker).replace(/^build:/, "")} in ${String(t.path)}`).join(", ")}` : ""}`;
    } else {
      const ax = axiomsOf(p);
      if (ax.count > 1) return fail(`the output holds Lean's axioms line for the theorem ${ax.count} times: the proof can print such a line itself, so nobody can tell which one Lean printed`);
      if (ax.extra.length) return fail(`Lean's #print axioms says the theorem rests on ${ax.extra.join(", ")}: that is a hole, not a proof`);
      leanPart = `, Lean NOT asked what the theorem means (proof.require_run is false; text markers only)${ax.checked ? `, axioms ${ax.list.join(", ") || "none"} (from the output)` : ", axioms NOT checked (no #print axioms output)"}`;
    }
  }
  // PF10 (D4): a proof whose meaning no checker was asked about is accepted by its checker, not pinned
  const pinnedNow = leanPinned;
  const read = [...new Set([...(Array.isArray(p.files) ? /** @type {Array<{ path?: unknown }>} */ (p.files) : []), ...(pin !== null && Array.isArray(pin.build_files) ? /** @type {Array<{ path?: unknown }>} */ (pin.build_files) : [])].map((f) => String(f.path ?? "")))].join(", ");
  const tripText = tripOpen.map((t) => `${String(t.marker).replace(/^build:/, "")} in ${String(t.path)}:${String(t.line)}`).join(", ");
  if (!pinnedNow && config.proof?.unpinned === "refuse" && notPinned.length) return fail(`Lean's check does not pin it (${notPinned.join("; ")}), and proof.unpinned is "refuse"`);
  if (!pinnedNow && config.proof?.unpinned === "refuse") return fail(tripOpen.length ? `Lean's check does not count: code that runs at build time was found (${tripText}) and no person waived it, and proof.unpinned is "refuse"` : `accepted by the checker, but not pinned: nothing asked the checker what the proof means, and proof.unpinned is "refuse"`);
  const unpinned = pinnedNow ? "" : `, accepted by the checker, NOT PINNED${notPinned.length ? ` (${notPinned.join("; ")})` : ""}${tripOpen.length ? ` (code that runs at build time was found: ${tripText}; it ran before and while Lean was asked and can change what Lean reads, so Lean's answer does not count)` : ""}: it rests on a person reading ${read || "the proof file"}`;
  // PF16 (V2P-5, V2P-10): which program ran, by its real path, and the version line it printed
  const prog = p.via === "run" ? `; program ${String(p.checker_path)}${typeof p.checker_version === "string" && p.checker_version !== "" ? `, "${p.checker_version}"` : ", which printed no version"}` : "";
  return { status: "pass", detail: `${p.via === "run" ? `checker run by the harness (\`${(ranWhat(p) ?? []).join(" ")}\`${prog})` : "checker exit code TYPED IN"}, exit 0, ${p.statement_found === true ? "statement present" : "statement tied by Lean's own check (the file declares it in other words, e.g. with a variable block)"}, ${Number(p.scanned ?? 0) > 0 ? "scan clean" : "NO assumption scan exists for this engine"}${leanPart}${unpinned}${waivedCount ? `, ${waivedCount} marker(s) WAIVED by a person (see the notes)` : ""} (${o.proof?.engine}, about the ${o.proof?.subject}${o.proof?.bounds ? `, bounds: ${o.proof.bounds}` : ""})` };
}

/**
 * PF9 (VP-2): the command a run record says it started, or null when it does not say.
 * @param {Record<string, unknown>} p
 * @returns {string[] | null}
 */
function ranWhat(p) {
  return Array.isArray(p.command) && p.command.length > 0 && p.command.every((x) => typeof x === "string") ? /** @type {string[]} */ (p.command) : null;
}

/**
 * PF2: the first proof file whose content now differs from what was scanned, or "" when all match or nothing was read.
 * @param {Record<string, unknown>} p the record's proof part
 * @param {Record<string, string | null> | undefined} now
 * @returns {string}
 */
function changedProofFile(p, now) {
  if (!now || !Array.isArray(p.files)) return "";
  for (const f of /** @type {Array<{ path?: unknown, sha256?: unknown }>} */ (p.files)) {
    const path = String(f.path ?? "");
    if (path in now && now[path] !== f.sha256) return path;
  }
  return "";
}

/**
 * @param {ChainRecord[]} ledger
 * @param {string} kind
 * @param {string} rev
 * @returns {ChainRecord[]}
 */
function at(ledger, kind, rev) {
  return ledger.filter((r) => r.kind === kind && r.rev === rev);
}

/**
 * True when the ledger shows this target both passing and not passing at one single revision.
 * That is the only definition of "flaky" the gate accepts: recorded disagreement, not an opinion.
 * @param {ChainRecord[]} ledger
 * @param {string} target
 * @returns {boolean}
 */
export function hasFlakeEvidence(ledger, target) {
  return flakyCases(ledger, target).length > 0;
}

/**
 * The names of the test cases of this target that the ledger shows both passing and not passing at one revision.
 * A record with no cases (an exit code) is one case named "". Sorted.
 * @param {ChainRecord[]} ledger
 * @param {string} target
 * @returns {string[]}
 */
export function flakyCases(ledger, target) {
  return flakeEvidence(ledger, target).cases;
}

/**
 * The cases of this target seen both passing and not passing at one revision, and the runs that show it: every
 * record of each revision at which some case disagrees (AT6: what `quarantine add` writes to .harness/attested.jsonl).
 * @param {ChainRecord[]} ledger
 * @param {string} target
 * @returns {{ cases: string[], runs: ChainRecord[] }}
 */
export function flakeEvidence(ledger, target) {
  /** @type {Map<string, ChainRecord[]>} */
  const byRev = new Map();
  const seen = new Set();
  // AT6: a flake record of .harness/attested.jsonl carries the runs a person's quarantine rested on; they are read here
  // and nowhere else, so they can justify a quarantine and never count as a pass
  for (const r of live(ledger).flatMap((x) => (x.kind === "flake" && x.target === target && Array.isArray(x.runs) ? /** @type {unknown[]} */ (x.runs).filter((y) => y !== null && typeof y === "object") : [x]))) {
    const run = /** @type {ChainRecord} */ (r);
    // a record made with an explicit --rev does not count: anyone can invent a revision and disagree with themselves there
    if (run.kind !== "result" || run.target !== target || typeof run.rev !== "string" || run.rev_override === true || seen.has(run.id)) continue;
    seen.add(run.id);
    byRev.set(run.rev, [...(byRev.get(run.rev) ?? []), run]);
  }
  const out = new Set(/** @type {string[]} */ ([]));
  /** @type {ChainRecord[]} */
  const runs = [];
  for (const rs of byRev.values()) {
    const names = disagreeing(rs);
    for (const name of names) out.add(name);
    if (names.length) runs.push(...rs);
  }
  return { cases: [...out].sort(), runs };
}

/**
 * Every case of these records with its name and whether it passed. A record with no cases is one case named "".
 * @param {ChainRecord} r
 * @returns {Array<{ name: string, status: string, passed_after_retry?: boolean }>}
 */
function casesOf(r) {
  return Array.isArray(r.cases) && r.cases.length ? /** @type {Array<{ name: string, status: string, passed_after_retry?: boolean }>} */ (r.cases) : [{ name: "", status: String(r.verdict) }];
}

/**
 * Records that a person has not retracted. A retraction is itself a record, so it is visible for ever.
 * @param {ChainRecord[]} ledger
 * @returns {ChainRecord[]}
 */
function live(ledger) {
  const gone = retracted(ledger);
  return ledger.filter((r) => !gone.has(r.id));
}

/**
 * RT3: the ids taken back by a retraction that is itself still standing. A retraction only names an earlier record,
 * so walking from the newest record back decides each one: a retraction that a later one took back takes back nothing.
 * @param {ChainRecord[]} ledger
 * @returns {Set<string>}
 */
function retracted(ledger) {
  /** @type {Set<string>} */
  const gone = new Set();
  for (let i = ledger.length - 1; i >= 0; i--) {
    const r = ledger[i];
    if (r.kind === "retract" && !gone.has(r.id)) gone.add(String(r.retracts ?? ""));
  }
  return gone;
}

/**
 * True when one and the same test case both passed and did not pass across these records.
 * Two different tests of one obligation, one green and one red, are a failure, not a flake.
 * @param {ChainRecord[]} results
 * @returns {boolean}
 */
function sameCaseDisagrees(results) {
  return disagreeing(results).length > 0;
}

/**
 * The names of the cases that both passed and did not pass across these records.
 * @param {ChainRecord[]} results
 * @returns {string[]}
 */
function disagreeing(results) {
  /** @type {Map<string, Set<string>>} */
  const seen = new Map();
  for (const r of results) {
    // Q3: one record says one thing per case. A case written twice in one report is a rerun (a ledger from before
    // JU10 can hold that), and a case that passed after retry is not a real failure: neither is flake evidence.
    /** @type {Map<string, Array<{ status: string, passed_after_retry?: boolean }>>} */
    const once = new Map();
    for (const c of casesOf(r)) once.set(c.name, [...(once.get(c.name) ?? []), c]);
    for (const [name, attempts] of once) {
      if (attempts.some((c) => c.passed_after_retry === true)) continue;
      const allPass = attempts.every((c) => c.status === "pass");
      if (allPass && attempts.length > 1) continue; // every attempt reads as a pass: a rerun hid a failure (old layout)
      const s = seen.get(name) ?? new Set();
      s.add(allPass ? "pass" : "other");
      seen.set(name, s);
    }
  }
  return [...seen.entries()].filter(([, s]) => s.size === 2).map(([n]) => n);
}

/**
 * G6, AT9 (W-2): what only a person or a reviewer records. When it is missing the report says where it comes from: the
 * harness command writes it to .harness/attested.jsonl, which is committed, so it reaches CI's gate too.
 */
const LOCAL_ONLY = "That record is made by a person or a reviewer: the harness command writes it to .harness/attested.jsonl, which goes into Git with the code and is read by every gate, CI's included (references/09-ci-and-agents.md, Records that travel)";

/**
 * AT4, AT5, AT8: the ledger as the gate reads it, with the records of .harness/attested.jsonl that count here added
 * after it (in the order orderAttested gives, never the file's), and a line per attested record for the report.
 * A record counts only for this contract (judgement, review, retraction, waiver: the very contract; fail-first and
 * flake evidence: an obligation or kept case of it, as FF1 and Q2 hold in the ledger) and, for a judgement or a
 * review, only for this code. AT11: nothing in the file removes, replaces or takes back a ledger record.
 * @param {GateInput} input
 * @param {string} hashNow
 * @param {Set<string>} known obligation ids and kept keys
 * @returns {{ all: ChainRecord[], lines: (gone: Set<string>, used: Set<string> | null, unusedWhy?: (r: Record<string, unknown>) => string) => AttestedLine[] }}
 */
function withAttested(input, hashNow, known) {
  // AT3: a set: the same record twice is one record, whoever passed it in
  const attested = [...new Map((input.attested ?? []).map((r) => [r.id, r])).values()];
  const inFile = new Set(attested.map((r) => r.id));
  /** @type {Map<string, string>} */
  const stale = new Map();
  // AT12 (R2, V2R-8): the file is exactly as trustworthy as the lock: with no lock, or a lock that does not anchor the
  // file as it is now, none of its records counts; each is listed as "not anchored"
  const anchored = input.attestedAnchored === true;
  for (const r of attested) {
    if (!anchored) { stale.set(r.id, "not anchored by the lock: the lock is missing or does not anchor the file as it is now. A person reads the records (harness lock lists each) and runs harness lock in a terminal"); continue; }
    // AT11 (V2R-2, R1): a retraction in the file takes back a record of the file, never one of the ledger: a test
    // result is taken back, if ever, where it was recorded, and one CI recorded always stands
    if (r.kind === "retract" && !inFile.has(String(r.retracts ?? ""))) { stale.set(r.id, "takes back a record that is not in .harness/attested.jsonl: a retraction in this file applies only to records of this file, and a test result is taken back, if ever, where it was recorded"); continue; }
    // FF1, AT4 (R4, V2R-3): every kind is bound to the contract version it was made for: a fail-first record and flake
    // evidence are about a claim as it was signed, so a re-signed claim needs its own
    if (r.contract_sha256 !== hashNow) stale.set(r.id, `made for another version of the contract (${String(r.contract_sha256).slice(0, 12)}; now ${hashNow.slice(0, 12)}): the contract changed since, so ${r.kind === "failfirst" ? "the check is seen failing again for the claim as it is signed now" : r.kind === "flake" ? "a person adds the quarantine again (lift, then add)" : "the person makes it again"}`);
    else if ((r.kind === "failfirst" || r.kind === "flake") && r.obligation_sha256 !== obligationHash(input.contract, String(r.target ?? ""))) stale.set(r.id, `made for another statement of ${String(r.target)}`);
    else if ((r.kind === "judgement" || r.kind === "review") && r.rev !== input.rev) stale.set(r.id, `made for other code (${String(r.rev).slice(0, 17)}; ${whatChanged(/** @type {ChainRecord} */ ({ ...r, prev: "" }), input.tops ?? null).split(". A report")[0]}): the person makes it again at this code`);
    else if (r.kind !== "retract" && r.kind !== "review" && !known.has(String(r.target ?? ""))) stale.set(r.id, `names ${String(r.target)}, which is not an obligation or a kept case of this contract`);
  }
  const current = orderAttested(attested.filter((r) => !stale.has(r.id))).map((r) => /** @type {ChainRecord} */ ({ ...r, prev: "" }));
  // AT11 (V2R-1, R1): nothing in the file removes or replaces a ledger record; two records are one only when their ids are equal
  const ledgerIds = new Set(input.ledger.map((r) => r.id));
  const all = [...input.ledger, ...current.filter((r) => !ledgerIds.has(r.id))];
  const committed = input.attestedCommitted === undefined || input.attestedCommitted === null ? null : new Set(input.attestedCommitted);
  return {
    all,
    // AT8 (R6, V2R-9): "used" means the decision read the record; "unused", that it was current but nothing read it
    lines: (gone, used, unusedWhy) => attested.map((r) => {
      const takenBy = all.find((x) => x.kind === "retract" && x.retracts === r.id && !gone.has(x.id));
      /** @type {AttestedLine["status"]} */
      const status = !anchored ? "not anchored" : stale.has(r.id) ? "stale" : gone.has(r.id) ? "retracted" : used === null || used.has(r.id) ? "used" : "unused";
      const verdict = r.kind === "failfirst" ? ffHow(r) : r.kind === "judgement" ? String(r.verdict) : r.kind === "review" ? `${String(r.lens)} ${String(r.score)} @ ${String(r.confidence)}` : r.kind === "waiver" ? `"${String(r.marker)}" in ${String(r.path)}` : r.kind === "flake" ? `flaky: ${(/** @type {unknown[]} */ (Array.isArray(r.cases) ? r.cases : [])).map((c) => caseLabel(String(c))).join(", ")}` : r.kind === "retract" ? `takes back ${String(r.retracts).slice(0, 12)}` : "";
      return { id: r.id.slice(0, 12), kind: String(r.kind), target: String(r.target ?? (r.kind === "review" ? "(review)" : "")), verdict, by: String(r.by ?? "?"), on: String(r.on ?? ""), via: String(r.via ?? ""), status, why: stale.get(r.id) ?? (status === "retracted" ? `taken back by ${String(takenBy?.by ?? "?")} (record ${String(takenBy?.id ?? "").slice(0, 12)})` : status === "unused" && unusedWhy ? unusedWhy(r) : ""), committed: committed === null ? null : committed.has(r.id), copied: typeof r.copied_via === "string" || typeof r.from_ledger === "string" };
    }).sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.target < b.target ? -1 : a.target > b.target ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

/**
 * FF1 (R4): how a fail-first record is known, as every report says it.
 * @param {Record<string, unknown>} r
 */
function ffHow(r) {
  if (r.how === "observed") return `fail (observed: \`${(Array.isArray(r.command) ? r.command : []).join(" ")}\` failed on ${String(r.base_rev ?? "").slice(0, 12)})`;
  if (r.how === "attested") return `fail (attested by ${String(r.by ?? "?")}, not observed)`;
  return "fail (neither observed by harness run nor attested by a person: does not count)";
}

/**
 * G4, C14 (V2R-4, V3-9): a person's name as names are compared: Unicode NFKC (full-width and other compatibility forms
 * read as the plain letter), format characters removed (zero-width space, soft hyphen, word joiner), surrounding and
 * repeated spaces dropped, letter case ignored. A letter of another script stays another letter: a name is a statement,
 * and the tool cannot verify who a reviewer is (references/10-limits.md).
 * @param {string} n
 */
export const nameKey = (n) => n.normalize("NFKC").replace(/\p{Cf}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();

/** @param {string} name */
const caseLabel = (name) => (name === "" ? "(the whole check)" : name);

/** @param {string} iso @param {number} days @returns {string} */
function plusDays(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * W-8: name the top-level entries of the repository that differ between a record's revision and now.
 * @param {ChainRecord} then
 * @param {Record<string, string> | null} now
 * @returns {string}
 */
function whatChanged(then, now) {
  const was = /** @type {Record<string, string> | undefined} */ (then.rev_tops);
  if (!now || !was || typeof was !== "object") return "a file changed, appeared or disappeared since";
  const names = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => was[k] !== now[k]).sort();
  if (names.length === 0) return "a file changed, appeared or disappeared since";
  const shown = names.slice(0, 5).join(", ") + (names.length > 5 ? ` and ${names.length - 5} more` : "");
  return `changed, appeared or disappeared since, at the top of the repository: ${shown}. A report or output written inside the repository counts: keep such folders in .gitignore, and never redirect gate output into the checkout`;
}

/**
 * G3 determinism: how many runs these records are. One report file recorded twice is one run (its bytes are the
 * same); real reruns differ, because reports carry times. A record with no source file (`harness run` ran the
 * command itself) is one run each.
 * @param {ChainRecord[]} results
 * @returns {number}
 */
function distinctRuns(results) {
  return new Set(results.map((r) => {
    const sha = /** @type {{ sha256?: unknown } | undefined} */ (r.source)?.sha256;
    return typeof sha === "string" && sha !== "" ? `file:${sha}` : `record:${r.id}`;
  })).size;
}

/**
 * Judge the recorded results for one target at one revision.
 * @param {ChainRecord[]} results every result record for the target at this revision, in ledger order
 * @param {ChainRecord} [elsewhere] the latest result for this target at another revision, if any
 * @param {boolean} [latestOnly] true when the tree is unversioned
 * @param {Record<string, string> | null} [tops] the digest per top-level entry now
 * @returns {{ ok: boolean, detail: string, last: ChainRecord | null }}
 */
function judgeResults(results, elsewhere, latestOnly = false, tops = null) {
  // outside git every run shares one "revision", so a fix after a failure would read as a flake for ever: judge the latest run
  if (latestOnly && results.length > 1) results = [results[results.length - 1]];
  if (results.length === 0) return { ok: false, detail: elsewhere ? `no evidence for this code (last recorded for ${String(elsewhere.rev).slice(0, 17)}; ${whatChanged(elsewhere, tops)}: rerun the tests and record again)` : "no evidence for this code", last: null };
  const passes = results.filter((r) => r.verdict === "pass").length;
  // decision 6: a case that passed after retry is listed by name; it is not a clean pass, and not a flake by itself
  const retried = [...new Set(results.flatMap((r) => casesOf(r).filter((c) => c.passed_after_retry === true).map((c) => c.name)))];
  if (retried.length > 0 && passes < results.length) {
    const last = results[results.length - 1];
    // VA-14: a real failure in the same records is named first: the retry is not the only thing wrong
    const real = [...new Set(results.flatMap((r) => casesOf(r).filter((c) => c.status !== "pass" && c.passed_after_retry !== true && c.name !== "").map((c) => c.name)))];
    return { ok: false, detail: `${real.length ? `failed: ${real.slice(0, 3).join("; ")}${real.length > 3 ? ` and ${real.length - 3} more` : ""}. Also ` : ""}passed only after a retry, which is not a clean pass: ${retried.slice(0, 3).join("; ")}${retried.length > 3 ? ` and ${retried.length - 3} more` : ""}. Record a run with retries off; if the same case then passes in one run and fails in another, that is a flake a person may quarantine`, last };
  }
  if (passes > 0 && passes < results.length) {
    return sameCaseDisagrees(results)
      ? { ok: false, detail: "the same check both passed and failed at this revision (flaky): fix it, or have a person quarantine it with an owner and an expiry", last: results[results.length - 1] }
      : { ok: false, detail: "one recorded run at this revision passed and another, with different test cases, failed: that is a failure, not a flake (record all reports of one run in one command)", last: results[results.length - 1] };
  }
  const last = results[results.length - 1];
  if (last.verdict !== "pass") {
    const c = /** @type {Record<string, number> | undefined} */ (last.counts);
    const why = last.verdict === "skipped" ? "skipped is not a pass" : last.verdict === "unknown" ? "timed out or undecided: counted as a fail" : String(last.verdict);
    return { ok: false, detail: c ? `${why} (${c.fail ?? 0} failed, ${c.error ?? 0} errored, ${c.skipped ?? 0} skipped of ${c.total ?? 0})` : why, last };
  }
  return { ok: true, detail: "pass", last };
}

/**
 * @param {GateInput} input
 * @returns {Report}
 */
export function decide(input) {
  const { contract, config, kept, quarantine, rev, asOf } = input;
  const ENGINES = enginesOf(config); // CF3: built-in engines and those the settings declare
  const refusals = [...input.refusals];
  const hashNow = contractHash(contract);
  // AT5: a record of .harness/attested.jsonl counts exactly as the same record in the ledger would: from here on the
  // gate reads one list, so every law below (PJ1 veto, RT2, PF5 waivers, FF1, Q2) holds for it unchanged
  const knownEarly = new Set([...obligationsOf(contract).map((o) => o.id), ...kept.filter((k) => k.kind === "kept").map((k) => String(k.key))]);
  const merged = withAttested(input, hashNow, knownEarly);
  // AT1 (V2R-10): a record dated after the gate's day is refused, as a quarantine added after it is (Q1)
  for (const r of input.attestedAnchored === true ? input.attested ?? [] : []) if (typeof r.on === "string" && r.on > asOf) refusals.push(`.harness/attested.jsonl: ${String(r.kind)} ${String(r.target ?? "")} by ${String(r.by ?? "?")} (${r.id.slice(0, 12)}) says it was made on ${r.on}, after ${asOf}`);
  const inLedger = merged.all;
  // RT2: a failing result or judgement of a hard-stop obligation at this revision is not taken back by a retraction: a
  // person re-signs the contract instead (VA-6: judgements too). Only this revision counts (VA-5): a retraction made at
  // another revision, legal before RT2 existed, judges nothing now and does not strand the ledger.
  const hardStopIds = new Set(obligationsOf(contract).filter((o) => o.hard_stop).map((o) => o.id));
  const gone = retracted(inLedger);
  for (const r of inLedger) {
    if (!gone.has(r.id) || r.rev !== rev || (r.kind !== "result" && r.kind !== "judgement") || r.verdict === "pass" || !hardStopIds.has(String(r.target ?? ""))) continue;
    const by = inLedger.filter((x) => x.kind === "retract" && x.retracts === r.id && gone.has(x.id) === false).map((x) => x.id.slice(0, 12));
    const where = inLedger.some((x) => x.kind === "retract" && x.retracts === r.id && !gone.has(x.id) && (input.attested ?? []).some((y) => y.id === x.id)) ? ".harness/attested.jsonl" : "the ledger";
    refusals.push(`${where} retracts a failing ${r.kind} of ${String(r.target)}, a hard-stop obligation (record ${r.id.slice(0, 12)}): that is not undone by a retraction. A person changes and re-signs the contract instead, or takes the retraction back: ${by.map((id) => `harness record --format retract --id ${id} --reason ... --by ...`).join("; ")}`);
  }
  const ledger = live(inLedger);
  // the stale lines are known before the decision (a failing policy names them); "used" only after it
  const lines = merged.lines(gone, null);
  /** AT8 (R6): the ids of the records the decision read @type {Set<string>} */
  const used = new Set();
  for (const r of inLedger) if (r.kind === "retract" && !gone.has(r.id) && inLedger.some((x) => x.id === r.retracts)) used.add(r.id);
  const atRev = new Set(inLedger.filter((x) => x.rev === rev).map((x) => x.id));
  const retractions = inLedger.filter((r) => r.kind === "retract" && !gone.has(r.id) && atRev.has(String(r.retracts ?? "")));
  /** @type {string[]} */
  const failures = [];
  /** @type {string[]} */
  const notes = ["This gate read recorded results. It ran no test and called no model.", ...(input.notes ?? [])];
  const unversioned = rev === "unversioned";

  const sig = checkSignature(contract);
  if (!sig.ok) refusals.push(sig.message);
  if (sig.ok && contract.signature?.via === "no-terminal") notes.push("The contract was signed without a terminal (the test switch HARNESS_SIGN_NONINTERACTIVE). Outside demos and tests, treat it as unsigned.");
  if (unversioned) notes.push("HOLE: not a git repository, so evidence is not bound to a code revision; the latest recorded run of each check is the one judged.");


  const obligations = obligationsOf(contract);
  // EV11 (VA-9): `record --format exit --exit-code 0` runs nothing: the exit code is typed in. `harness run` runs the
  // command and keeps a digest of what it printed. By default a typed-in pass is not evidence (a typed-in fail still
  // fails); a person may relax that with evidence.require_run false, and then every report names what was typed in.
  const requireTestRun = config.evidence?.require_run !== false;
  const typedPass = (/** @type {ChainRecord} */ r) => r.format === "exit" && r.verdict === "pass" && typeof r.output_sha256 !== "string";
  // EV11 (V2A-8): a pass `harness run` observed names the command, so `-- true` is seen for what it is
  const ranBy = (/** @type {ChainRecord | undefined} */ r) => { const cmd = r && r.format === "exit" && typeof r.output_sha256 === "string" ? String(/** @type {any} */ (r.tool)?.command ?? "").trim() : ""; return cmd ? `pass (ran: ${cmd.length > 80 ? `${cmd.slice(0, 77)}...` : cmd})` : "pass"; };
  const typedTargets = new Set(at(ledger, "result", rev).filter(typedPass).map((r) => String(r.target ?? "")));
  const results = at(ledger, "result", rev).filter((r) => !(requireTestRun && typedPass(r)));
  /** @type {Map<string, ChainRecord[]>} */
  const byTarget = new Map();
  for (const r of results) {
    const t = String(r.target ?? "");
    const list = byTarget.get(t) ?? [];
    list.push(r);
    byTarget.set(t, list);
  }
  /** the latest revision, other than this one, at which each target has a result: used only to explain stale evidence */
  /** @type {Map<string, ChainRecord>} */
  const elsewhere = new Map();
  for (const r of ledger) if (r.kind === "result" && r.rev !== rev && typeof r.rev === "string") elsewhere.set(String(r.target ?? ""), r);
  const known = new Set([...obligations.map((o) => o.id), ...kept.filter((k) => k.kind === "kept").map((k) => String(k.key))]);
  /** EV11: why a target with only typed-in passes has no evidence @param {string} t @param {string} detail */
  const typedWhy = (t, detail) => (requireTestRun && typedTargets.has(t) && (byTarget.get(t) ?? []).length === 0 ? `exit code TYPED IN (record --format exit), nothing observed: evidence.require_run is true (the default). Run it with harness run --target ${t} -- <command>, or a person sets evidence.require_run to false in config.json, which every report then prints` : detail);
  for (const r of ledger) {
    // evidence recorded under an earlier version of the contract, for an obligation a person has since removed, is ignored
    const sameContract = r.contract_sha256 === undefined || r.contract_sha256 === hashNow;
    if ((r.kind === "result" || r.kind === "failfirst" || r.kind === "judgement") && r.rev === rev && sameContract && !known.has(String(r.target ?? ""))) {
      refusals.push(`the ledger holds evidence for "${String(r.target ?? "")}", which is not an obligation or a kept case in this contract`);
    }
  }

  /** @type {Map<string, Quarantine>} */
  const quarantined = new Map(quarantine.map((q) => [q.target, q]));
  for (const q of quarantine) {
    if (!known.has(q.target)) refusals.push(`quarantine names "${q.target}", which is not an obligation or a kept case`);
    // Q1: the 90-day cap holds in the gate, not only in `quarantine add`: a hand-written entry cannot outlast it
    if (q.expires > plusDays(q.added, 90)) refusals.push(`quarantine of ${q.target} runs from ${q.added} to ${q.expires}: more than 90 days. A check off for longer is a hole: a person writes it in the contract and signs it`);
    if (q.added > asOf) refusals.push(`quarantine of ${q.target} says it was added on ${q.added}, after ${asOf}`);
  }

  // determinism: a service or product check that ran once has not shown it gives the same answer twice
  const minRuns = Math.max(1, Math.floor(Number(config.calibration.min_runs ?? 1)));
  /** @type {string[]} */
  const onceOnly = [];
  /** @type {Map<string, ObligationStatus>} */
  const status = new Map();
  /** @param {ObligationStatus} s */
  const put = (s) => { status.set(s.id, s); };

  for (const o of obligations) {
    const base = { id: o.id, claim: o.claim, scope: o.scope, depth: o.depth };
    if (o.depth === "hole") {
      const expired = typeof o.expires === "string" && o.expires < asOf;
      put({ ...base, status: expired ? "fail" : "hole", detail: expired ? `hole expired on ${o.expires} (owner: ${o.owner})` : `hole until ${o.expires} (owner: ${o.owner}): ${o.reason}` });
      continue;
    }
    if (o.depth === "policy") {
      // PJ1: a recorded failing judgement is a veto, as a failing result is; it stands until a person retracts it
      const js = at(ledger, "judgement", rev).filter((r) => r.target === o.id);
      for (const r of js) used.add(r.id);
      const vetoes = js.filter((r) => r.verdict !== "pass");
      const last = js[js.length - 1];
      const terminal = (/** @type {ChainRecord} */ r) => (r.via === "no-terminal" ? " (recorded without a terminal)" : "");
      if (vetoes.length) {
        const v = vetoes[vetoes.length - 1];
        put({ ...base, status: "fail", detail: `judged fail by ${String(v.by ?? "?")}${terminal(v)}: ${o.hard_stop ? "hard-stop: a failing judgement stands until a person changes the contract and signs it again" : "a failing judgement stands until a person retracts it"} (judge: ${o.judge})` });
        continue;
      }
      const ok = last !== undefined && last.verdict === "pass" && typeof last.by === "string" && last.by.trim() !== "";
      // AT4: a judgement made for other code is listed as stale, and the failure says so
      const staleHere = lines.filter((l) => l.kind === "judgement" && l.target === o.id && (l.status === "stale" || l.status === "not anchored"));
      if (!ok) { put({ ...base, status: "fail", detail: `no judgement recorded at this revision (judge: ${o.judge}).${staleHere.length ? ` ${staleHere.length} judgement(s) in .harness/attested.jsonl do not count here: ${staleHere.map((l) => `by ${l.by} on ${l.on}, ${l.why}`).join("; ")}.` : ""} ${LOCAL_ONLY}` }); continue; }
      // PJ1: who judged is shown against the judge the contract names, every time
      const someoneElse = String(last.by).trim() !== String(o.judge ?? "").trim();
      if (someoneElse) notes.push(`${o.id} was judged by ${String(last.by)}, who is not the judge the contract names (${o.judge}).`);
      put({ ...base, status: "pass", detail: `judged by ${String(last.by)}${terminal(last)}${someoneElse ? `, who is not the judge the contract names (${o.judge})` : ""}` });
      continue;
    }
    const q = quarantined.get(o.id);
    if (q) {
      // Q2: the quarantine sets aside the cases seen flaky, not the obligation; any other case that fails still fails
      const flaky = new Set(flakyCases(ledger, o.id));
      for (const r of ledger) if (r.kind === "flake" && r.target === o.id) used.add(r.id);
      const unproven = q.cases.filter((c) => !flaky.has(c));
      const latest = new Map(/** @type {Array<[string, string]>} */ ([]));
      const here = byTarget.get(o.id) ?? [];
      for (const r of unversioned ? here.slice(-1) : here) for (const c of casesOf(r)) latest.set(c.name, latest.get(c.name) === "fail" ? "fail" : c.status === "pass" ? "pass" : "fail");
      const steady = [...latest.entries()].filter(([n, st]) => st !== "pass" && !q.cases.includes(n)).map(([n]) => caseLabel(n)).sort();
      const setAside = [...latest.entries()].filter(([n, st]) => st !== "pass" && q.cases.includes(n)).map(([n]) => caseLabel(n)).sort();
      // Q2 (VA-3): a quarantine is not a run. With nothing recorded at this code, the obligation has no evidence; and
      // when the ledger shows cases of it that are not set aside, at least one of them must have run at this code
      // AT6: the runs a flake record carries show cases of the obligation too
      const seenRuns = ledger.flatMap((r) => (r.kind === "flake" && Array.isArray(r.runs) ? /** @type {ChainRecord[]} */ (r.runs).filter((x) => x !== null && typeof x === "object") : [r]));
      const others = [...new Set(seenRuns.filter((r) => r.kind === "result" && String(r.target ?? "") === o.id).flatMap((r) => casesOf(r).map((c) => c.name)))].filter((n) => !q.cases.includes(n));
      const ranOthers = here.some((r) => casesOf(r).some((c) => !q.cases.includes(c.name)));
      if (o.hard_stop) put({ ...base, status: "fail", detail: "a hard-stop obligation cannot be quarantined" });
      else if (here.length === 0) put({ ...base, status: "fail", detail: `no evidence for this code: a quarantine sets aside failing cases, it does not stand in for a run. Rerun the tests and record again: at least one case not set aside must run at this code` });
      else if (others.length > 0 && !ranOthers) put({ ...base, status: "fail", detail: `no evidence for this code: a quarantine sets aside failing cases, it does not stand in for a run. Only the set-aside case(s) were recorded; did not run at this revision: ${others.map(caseLabel).sort().slice(0, 5).join(", ")}${others.length > 5 ? ` and ${others.length - 5} more` : ""}` });
      else if (unproven.length && lines.some((l) => l.kind === "flake" && l.target === o.id && l.status === "not anchored")) put({ ...base, status: "fail", detail: `quarantined, but its flake evidence in .harness/attested.jsonl is not anchored by the lock, so it does not count here: a person reads it (harness lock lists it) and runs harness lock in a terminal` });
      // V3-11: a flake record of this target that the loader refused (a hand edit) is the cause, not an older version
      else if (unproven.length && input.refusals.some((x) => x.startsWith(".harness/attested.jsonl line") && x.includes(`(flake ${o.id} `))) put({ ...base, status: "fail", detail: `quarantined, but its flake record in .harness/attested.jsonl was refused (the line is listed above): it was edited after it was made. Remove the line, lift the quarantine and add it again (harness quarantine lift, then add), and a person runs harness lock` });
      else if (unproven.length) put({ ...base, status: "fail", detail: `quarantined without evidence: neither the ledger nor .harness/attested.jsonl shows ${unproven.map(caseLabel).join(", ")} both passing and failing at one revision. \`harness quarantine add\` writes the runs it rested on to .harness/attested.jsonl, which goes into Git with the code; a quarantine added by an older version did not: a person runs \`harness attest --from-ledger\` where those runs are recorded, or lifts the quarantine and adds it again (references/09-ci-and-agents.md, Records that travel)` });
      else if (q.expires < asOf) put({ ...base, status: "fail", detail: `quarantine expired on ${q.expires} (owner: ${q.owner})` });
      else if (steady.length) put({ ...base, status: "fail", detail: `failed at this revision in case(s) the quarantine does not cover: ${steady.join(", ")}. The quarantine sets aside only ${q.cases.map(caseLabel).join(", ")}` });
      else put({ ...base, status: "quarantined", detail: `quarantined until ${q.expires} (owner: ${q.owner}): ${q.reason}. Set aside: ${q.cases.map(caseLabel).join(", ")}${setAside.length ? `; failing at this revision: ${setAside.join(", ")}` : ""}` });
      continue;
    }
    const j = judgeResults(byTarget.get(o.id) ?? [], elsewhere.get(o.id), unversioned, input.tops ?? null);
    if (!j.ok || !j.last) { put({ ...base, status: "fail", detail: typedWhy(o.id, j.detail) }); continue; }
    // outside git only the latest run is judged, so only the passing runs at the end agree with it (C9)
    const mine = byTarget.get(o.id) ?? [];
    let tail = mine.length;
    while (unversioned && tail > 0 && mine[tail - 1].verdict === "pass") tail--;
    const runs = distinctRuns(unversioned ? mine.slice(tail) : mine);
    if ((o.scope === "service" || o.scope === "product") && runs < minRuns) {
      put({ ...base, status: "fail", detail: `ran ${runs} time(s) at this revision; these settings need ${minRuns} agreeing runs before a ${o.scope} check counts (determinism)` });
      continue;
    }
    if ((o.scope === "service" || o.scope === "product") && runs === 1) onceOnly.push(o.id);
    if (o.depth === "generated" && config.generated.require_seed && !(typeof j.last.seed === "string" && j.last.seed !== "")) {
      put({ ...base, status: "fail", detail: "no seed recorded: a generated check must be replayable. Record it with --seed <n> (record --format junit, or run)" });
      continue;
    }
    if (o.depth === "proven") {
      const p = /** @type {Record<string, unknown> | undefined} */ (j.last.proof);
      // PF5: markers a person waived for this exact file content do not count; a record without per-file findings is read whole
      // PF5 (V2R-10): a waiver is for one marker in one file's exact content, at the path it names
      const waived = (/** @type {string} */ m, /** @type {unknown} */ sha, /** @type {unknown} */ path) => { const ws = ledger.filter((w) => w.kind === "waiver" && w.target === o.id && w.marker === m && w.sha256 === sha && w.path === path); for (const w of ws) used.add(w.id); return ws.length > 0; };
      const v = j.last.format !== "proof" || !p ? { status: "fail", detail: "a proven obligation needs a proof record, not a test result" } : judgeProof(o, p, config, ENGINES, waived, input.proofFiles);
      put({ ...base, .../** @type {{ status: "pass" | "fail", detail: string }} */ (v) });
      continue;
    }
    put({ ...base, status: "pass", detail: typedPass(j.last) ? "pass (exit code TYPED IN, nothing observed)" : ranBy(j.last) });
  }
  // a proof about a model only counts while its bridge to real code holds
  for (const o of obligations) {
    if (o.depth !== "proven" || o.proof?.subject !== "model") continue;
    const mine = status.get(o.id);
    // a missing bridge cannot happen for a valid contract (V13 refuses it), so "!bridge" below is a guard, not a rule
    const bridge = status.get(o.proof.bridge ?? "");
    if (mine && mine.status === "pass" && (!bridge || bridge.status !== "pass")) {
      put({ ...mine, status: "fail", detail: `proven for the model, but its bridge to real code (${o.proof.bridge}) does not pass` });
    }
  }

  // G3: "0 of N pass" must never read as a commit (the reason for V15): a contract held only by holes and quarantines checked nothing
  if (status.size > 0 && [...status.values()].every((s) => s.status === "hole" || s.status === "quarantined")) failures.push("nothing was checked: every obligation is a hole or quarantined. Add an obligation a check can pass, and record its result");
  const hardStop = new Set(obligations.filter((o) => o.hard_stop).map((o) => o.id));
  let halt = false;
  for (const s of status.values()) {
    if (s.status !== "fail") continue;
    failures.push(`${s.id}: ${s.detail}`);
    if (hardStop.has(s.id)) halt = true;
  }

  // rail: kept cases
  const retired = new Set(kept.filter((k) => k.kind === "retire").map((k) => String(k.key)));
  const quietRetire = kept.filter((k) => k.kind === "retire" && k.via === "no-terminal").map((k) => String(k.key));
  if (quietRetire.length) notes.push(`Kept case(s) retired without a terminal (test switch): ${quietRetire.join(", ")}.`);
  // G6 (W-7): a retired kept case is a regression check that no longer runs: it stays in every report
  /** @type {Report["kept_retired"]} */
  const keptRetired = kept.filter((k) => k.kind === "retire").map((k) => ({ key: String(k.key), title: String(kept.find((x) => x.kind === "kept" && x.key === k.key)?.title ?? ""), by: String(k.by ?? "?"), reason: String(k.reason ?? "") })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  if (keptRetired.length) notes.push(`Kept case(s) retired, no longer required to pass: ${keptRetired.map((k) => `${k.key} (by ${k.by}: ${k.reason})`).join("; ")}.`);
  /** @type {Report["kept"]} */
  const keptOut = [];
  for (const k of kept) {
    if (k.kind !== "kept") continue;
    const key = String(k.key);
    if (retired.has(key)) continue;
    const q = quarantined.get(key);
    if (q && q.cases.length > 0 && q.cases.every((c) => flakyCases(ledger, key).includes(c)) && q.expires >= asOf) { keptOut.push({ key, title: String(k.title ?? ""), status: "fail", detail: `quarantined until ${q.expires}: a kept case that is not running is not kept` }); failures.push(`${key}: kept case is quarantined`); continue; }
    const j = judgeResults(byTarget.get(key) ?? [], elsewhere.get(key), unversioned, input.tops ?? null);
    const kd = j.ok ? (j.last && typedPass(j.last) ? "pass (exit code TYPED IN, nothing observed)" : j.detail) : typedWhy(key, j.detail);
    keptOut.push({ key, title: String(k.title ?? ""), status: j.ok ? "pass" : "fail", detail: kd });
    if (!j.ok) failures.push(`${key} (kept): ${kd}`);
  }

  // rail: calibration
  const evidenceObs = obligations.filter((o) => needsEvidence(o.depth) && o.depth !== "proven" && o.scope !== "static");
  const muts = at(ledger, "mutation", rev);
  const mut = muts[muts.length - 1];
  /** @type {Report["calibration"]["mutation"]} */
  let mutation = null;
  if (mut) {
    const totals = /** @type {Record<string, number>} */ (mut.totals ?? {});
    const kills = /** @type {Record<string, number>} */ (mut.kills_by_target ?? {});
    const score = mutationScore(totals);
    const unkilled = Object.keys(kills).length > 0 ? evidenceObs.filter((o) => o.oracle !== "recorded" && !(kills[o.id] > 0)).map((o) => o.id) : [];
    mutation = { score, totals, survivors: (totals.survived ?? 0) + (totals.timeout ?? 0) + (totals.no_coverage ?? 0), unkilled_targets: unkilled };
    if (config.calibration.mutation.required && score < config.calibration.mutation.min_score) failures.push(`calibration: mutation score ${score.toFixed(2)} is below ${config.calibration.mutation.min_score.toFixed(2)} (timeouts and uncovered mutants count as not killed)`);
    if (unkilled.length) notes.push(`No planted bug was caught by a check citing: ${unkilled.join(", ")}.`);
  } else if (config.calibration.mutation.required) failures.push("calibration: no mutation run recorded at this revision");
  else notes.push("UNCALIBRATED: no mutation run at this revision. Green here does not show the suite can fail.");
  // a check has shown it can fail when it failed on the old code (fail-first) or killed a planted bug at this revision.
  // The second route exists because a check of behaviour the old code already had can never fail first.
  // FF1 (R4, V2R-3): a fail-first record counts only for the contract version and obligation it was made for, when the
  // harness observed the run (harness run --fail-first: output_sha256) or a named person attested it, and only while one
  // of the cases that failed is among the target's cases at this revision (the same check, not another test)
  const casesNow = (/** @type {string} */ t) => new Set((byTarget.get(t) ?? []).flatMap((r) => casesOf(r).map((c) => c.name)));
  // FF1 (V3-3): and only when it was made on other code than the code gated now: the same code both failing and passing
  // the same check means the command made it fail, not the code
  const ffCounts = (/** @type {ChainRecord} */ r) => r.kind === "failfirst" && String(r.base_rev ?? "") !== rev && r.contract_sha256 === hashNow && r.obligation_sha256 === obligationHash(contract, String(r.target ?? "")) && Array.isArray(r.cases) && r.cases.some((c) => casesNow(String(r.target)).has(String(c))) && ((r.how === "observed" && typeof r.output_sha256 === "string") || (r.how === "attested" && typeof r.by === "string" && r.by.trim() !== ""));
  const ffCounted = ledger.filter(ffCounts);
  const failFirstSeen = new Set(ffCounted.map((r) => String(r.target)));
  for (const r of ffCounted) used.add(r.id);
  /** @type {Map<string, Set<string>>} */
  const attestedFF = new Map();
  for (const r of ffCounted.filter((x) => x.how === "attested")) attestedFF.set(String(r.by), new Set([...(attestedFF.get(String(r.by)) ?? []), String(r.target)]));
  for (const [by, ts] of [...attestedFF.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) notes.push(`Fail-first attested by ${by}, not observed: ${[...ts].sort().join(", ")}. A person says the check failed on the old code; the harness did not see it fail (harness run --fail-first does).`);
  const killsNow = /** @type {Record<string, number>} */ (mut?.kills_by_target ?? {});
  const failFirstMissing = evidenceObs.filter((o) => !failFirstSeen.has(o.id) && !(killsNow[o.id] > 0)).map((o) => o.id);
  if (failFirstMissing.length && config.calibration.fail_first === "require") failures.push(`calibration: never seen failing: ${failFirstMissing.join(", ")}. Run the check on the old code with \`harness run --fail-first\` (observed), have a person attest a failing run (\`harness record --format failfirst\`, at a terminal), or record a mutation report in which a check citing each of them kills a planted bug. A fail-first run is ${LOCAL_ONLY.slice(LOCAL_ONLY.indexOf("made"))}`);
  else if (failFirstMissing.length && config.calibration.fail_first === "warn") notes.push(`Never seen failing (no fail-first record, no planted bug killed): ${failFirstMissing.join(", ")}.`);

  // uncited failures: a failing test that names no obligation gates nothing, so it must at least be seen
  /** @type {Map<string, ChainRecord>} */
  const uncitedBySource = new Map();
  for (const r of at(ledger, "uncited", rev)) uncitedBySource.set(String(r.source_key ?? ""), r);
  const uncitedFailed = [...uncitedBySource.values()].reduce((n, r) => n + Number(r.failed ?? 0), 0);
  const uncitedMode = config.evidence?.uncited_failures ?? "warn";
  if (uncitedFailed > 0 && uncitedMode === "require") failures.push(`${uncitedFailed} test case(s) that cite no obligation failed or errored at this revision`);
  else if (uncitedFailed > 0 && uncitedMode === "warn") notes.push(`${uncitedFailed} test case(s) that cite no obligation FAILED or errored at this revision. They gate nothing: cite an obligation in their names, or fix them.`);

  // soft lenses: independent review
  const reviews = at(ledger, "review", rev);
  for (const r of reviews) used.add(r.id);
  // C14: "Alice" and "alice " are one person: names are compared without case or surrounding space
  const who = nameKey;
  // C14 (V2R-4): so they are one reviewer too: "Bob" and "bob " do not meet min_reviewers 2
  /** @type {Map<string, string>} */
  const byWho = new Map();
  for (const r of reviews) { const n = String(r.reviewer ?? "").trim().replace(/\s+/g, " "); if (n !== "" && (!byWho.has(who(n)) || n < String(byWho.get(who(n))))) byWho.set(who(n), n); }
  const reviewers = [...byWho.values()].sort();
  const authors = new Set(results.map((r) => who(String(r.author ?? ""))).filter((x) => x !== ""));
  let num = 0;
  let den = 0;
  for (const r of reviews) {
    const s = Number(r.score);
    const c = Number(r.confidence);
    const w = config.review.weights[String(r.lens ?? "")] ?? 1;
    if (!Number.isFinite(s) || !Number.isFinite(c) || s < 0 || s > 1 || c < 0 || c > 1 || w < 0) { refusals.push(`review record ${r.id.slice(0, 12)} has a score, confidence or weight outside 0..1`); continue; }
    num += w * c * s;
    den += w * c;
  }
  const softScore = den > 0 ? num / den : null;
  const selfReview = reviewers.filter((r) => authors.has(who(r)));
  if (selfReview.length) failures.push(`review: ${selfReview.join(", ")} reviewed checks they wrote`);
  // independence can only be checked when results say who wrote the checks
  const anonymous = results.filter((r) => String(r.author ?? "") === "").length;
  if (reviews.length > 0 && anonymous > 0) {
    if (config.review.required) failures.push(`review: ${anonymous} result(s) do not say who wrote the checks (--author), so the reviewer's independence cannot be shown`);
    else notes.push(`Review recorded, but ${anonymous} result(s) do not say who wrote the checks (--author): independence unknown.`);
  }
  if (config.review.required) {
    if (reviewers.length < config.review.min_reviewers) failures.push(`review: ${reviewers.length} reviewer(s) recorded, ${config.review.min_reviewers} required. ${LOCAL_ONLY}`);
    if (softScore === null) failures.push("review: no review carries any confidence, so there is no evidence to weigh");
    else if (softScore < config.review.tau) failures.push(`review: score ${softScore.toFixed(3)} is below tau ${config.review.tau}`);
  } else if (reviews.length === 0) notes.push("No independent review recorded at this revision.");

  // reuse: was existing work used, and is new work on its way to being shared?
  const reuseObs = obligations.filter((o) => needsEvidence(o.depth));
  const undeclared = reuseObs.filter((o) => o.uses === undefined && o.novel === undefined).map((o) => o.id);
  for (const o of reuseObs) {
    if (o.uses !== undefined && input.packItems !== null && !input.packItems.has(o.uses)) refusals.push(`${o.id} uses ${o.uses}, which is not in any installed pack`);
  }
  if (undeclared.length && config.reuse.require === "require") failures.push(`reuse: no "uses" or "novel" on ${undeclared.join(", ")}`);
  else if (undeclared.length && config.reuse.require === "warn") notes.push(`Reuse not declared for ${undeclared.join(", ")}: search the packs before writing something new.`);

  /** @type {Report["grid"]} */
  const grid = {};
  for (const sc of SCOPES) { grid[sc] = {}; for (const d of DEPTHS) grid[sc][d] = { pass: 0, fail: 0, hole: 0 }; }
  for (const s of status.values()) {
    const cell = grid[s.scope]?.[s.depth];
    if (!cell) continue;
    if (s.status === "pass") cell.pass++;
    else if (s.status === "fail") cell.fail++;
    else cell.hole++;
  }
  // G6: every setting is printed, so relaxing any one of them shows in the report (W-5)
  // G6 (VA-16): a weight for a lens no review at this revision uses is named: a misspelt lens would keep weight 1
  const lensesHere = new Set(at(ledger, "review", rev).map((r) => String(r.lens ?? "")));
  const unusedWeights = Object.keys(config.review.weights).filter((k) => !lensesHere.has(k)).sort();
  if (unusedWeights.length) notes.push(`review.weights names ${unusedWeights.join(", ")}, which no review at this revision uses${lensesHere.size ? ` (reviews here use: ${[...lensesHere].sort().join(", ")})` : ""}. A misspelt lens keeps weight 1.`);
  const weights = Object.entries(config.review.weights).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k} ${v}`).join(", ");
  // CF3: an engine the settings declare is printed whole: its markers, its success line, what it proves
  const declared = Object.entries(config.proof?.engines ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k} (markers ${[...(v.forbid ?? []), ...(v.patterns ?? []).map((/** @type {[string, string]} */ x) => `${x[0]}=/${x[1]}/`)].join(", ")}; exit 0 means proved: ${v.exit_means_proved ? "yes" : "no"}; success line ${v.expect_all !== undefined ? `every line ${JSON.stringify(v.expect_all)}` : v.expect !== undefined ? JSON.stringify(v.expect) : "none"}; bounded: ${v.bounded ? "yes" : "no"}; subjects ${(v.subjects ?? []).join("/")}; files ${(v.extensions ?? []).join(" ")}; checkers ${(Array.isArray(v.checkers) ? v.checkers : []).join(", ") || "none"})`).join("; ");
  const forbid = Object.entries(config.proof?.forbid ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}: ${v.join(", ")}`).join("; ");
  notes.push(`Gate settings: reuse ${config.reuse.require} · fail-first ${config.calibration.fail_first} · mutation ${config.calibration.mutation.required ? "required" : "not required"}, min score ${config.calibration.mutation.min_score} · review ${config.review.required ? "required" : "not required"}, ${config.review.min_reviewers} reviewer(s), tau ${config.review.tau}, weights ${weights || "all 1"} · seeds for generated checks ${config.generated.require_seed ? "required" : "NOT required"} · uncited failures ${uncitedMode} · runs needed for service and product checks ${minRuns} · extra proof markers ${forbid || "none"} · declared proof engines ${declared || "none"} · typed-in exit codes ${requireTestRun ? "refused (evidence.require_run)" : "ALLOWED (evidence.require_run false)"} · typed-in proofs and Lean 4 without its own check ${config.proof?.require_run === false ? "ALLOWED (proof.require_run false)" : "refused (proof.require_run)"} · proofs not pinned ${config.proof?.unpinned === "refuse" ? "REFUSED" : "listed"} (proof.unpinned) · checkers of engine other ${Array.isArray(config.proof?.other_checkers) && config.proof.other_checkers.length ? config.proof.other_checkers.join(", ") : "none"}.`);
  if (onceOnly.length) notes.push(`Run once only: ${onceOnly.join(", ")}. One run cannot show a service or product check is deterministic; record a second run.`);
  const local = results.filter((r) => r.recorded_in_ci !== true).length;
  if (local > 0) notes.push(`${local} of ${results.length} result(s) at this revision were recorded outside CI: they are as trustworthy as whoever ran them. The gate that counts is the one CI runs from its own test run.`);
  const overridden = ledger.filter((r) => r.rev === rev && r.rev_override === true).length;
  if (overridden > 0) notes.push(`${overridden} record(s) at this revision were recorded with an explicit --rev instead of the revision of the code that was run.`);
  const quietQ = quarantine.filter((q) => q.via === "no-terminal").map((q) => q.target);
  if (quietQ.length) notes.push(`Quarantined without a terminal (test switch): ${quietQ.join(", ")}.`);
  // RT1 (VA-6): every report says what each retraction took back: kind, target, verdict and record
  for (const r of retractions) {
    const x = inLedger.find((y) => y.id === r.retracts);
    const what = x ? `${String(x.kind)} ${String(x.target ?? x.lens ?? x.retracts?.toString().slice(0, 12) ?? "")} ${String(x.verdict ?? (x.kind === "retract" ? "retraction" : ""))}`.replace(/\s+/g, " ").trim() : "a record";
    notes.push(`Retracted by ${String(r.by ?? "?")}${r.via === "no-terminal" ? " (without a terminal: test switch)" : ""}: ${what} (record ${String(r.retracts ?? "").slice(0, 12)}): ${String(r.reason ?? "")}`);
  }
  if (!ledger.some((r) => r.kind === "result")) notes.push("Nothing has been recorded yet: run your tests, then `harness record --format junit --file <report>`.");
  const holes = [...status.values()].filter((s) => s.status === "hole" || s.status === "quarantined");
  if (holes.length) notes.push(`${holes.length} obligation(s) are open holes or quarantined: ${holes.map((h) => h.id).join(", ")}.`);
  // PF5: every waiver standing in the ledger is listed, used or not, in every report
  const provenIds = new Set(obligations.filter((o) => o.depth === "proven").map((o) => o.id));
  for (const w of ledger.filter((r) => r.kind === "waiver" && provenIds.has(String(r.target)))) notes.push(`Scan marker waived by ${String(w.by ?? "?")}${w.via === "no-terminal" ? " (without a terminal: test switch)" : ""}: ${String(w.target)}, "${String(w.marker)}" in ${String(w.path)} (content ${String(w.sha256).slice(0, 12)}): ${String(w.reason ?? "")}`);
  // PF2: an exit code someone typed in is never by itself a checker run; every report says which proofs rest on one
  const typed = [...status.values()].filter((s) => s.depth === "proven" && /TYPED IN/.test(s.detail)).map((s) => s.id);
  if (typed.length) notes.push(`Proof exit code typed in, not observed: ${typed.join(", ")}. \`record --format proof\` stores the number it is given, in CI or not; \`harness run --engine\` runs the checker and records what it did.`);
  // EV11: relaxing evidence.require_run is printed in every report, with what was typed in at this revision
  if (!requireTestRun) notes.push(`evidence.require_run is FALSE (relaxed by a person in config.json): an exit code typed in with record --format exit counts as a pass. Typed in at this revision: ${[...typedTargets].sort().join(", ") || "nothing"}.`);
  // PF8: relaxing proof.require_run is printed in every report
  if (config.proof?.require_run === false) notes.push("proof.require_run is FALSE (relaxed by a person in config.json): a proof exit code typed in counts, and a Lean 4 proof counts without Lean's own check of what it means (text markers are then the only guard against a file that changes what the statement says).");
  // PF10 (D4): every proof no checker was asked about is named, in every report, with what a person must read
  for (const o of obligations.filter((x) => x.depth === "proven" && x.proof)) {
    const rec = /** @type {import("./types.mjs").ProofView | undefined} */ (results.filter((r) => r.target === o.id && r.format === "proof").pop()?.proof);
    // PF14: build-time code no person waived makes a Lean 4 proof not pinned, said with the files it was found in
    const tripOpen = (Array.isArray(rec?.pin?.tripwire) ? rec.pin.tripwire : []).filter((t) => !ledger.some((w) => w.kind === "waiver" && w.target === o.id && w.marker === t.marker && w.sha256 === t.sha256 && w.path === t.path));
    const notPinned = Array.isArray(rec?.pin?.not_pinned) ? rec.pin.not_pinned.map(String) : [];
    if (o.proof?.engine === "lean4" && rec?.pin?.ok === true && notPinned.length) {
      notes.push(`${o.id} (lean4): NOT PINNED, and no waiver changes that: ${notPinned.join("; ")}. A pass rests on a person reading the proof module, the context and what they import in full.${config.proof?.unpinned === "refuse" ? " proof.unpinned is \"refuse\": the gate fails it." : ""}`);
      if (tripOpen.length === 0) continue;
    }
    if (o.proof?.engine === "lean4" && (config.proof?.require_run !== false || rec?.pin?.ok === true) && tripOpen.length === 0) continue;
    const files = [...new Set([...(Array.isArray(rec?.files) ? rec.files : []), ...(Array.isArray(rec?.pin?.build_files) ? rec.pin.build_files : [])].map((f) => String(f.path)))].join(", ");
    notes.push(tripOpen.length && rec?.pin?.ok === true ? `${o.id} (lean4): NOT PINNED. Code that runs while the project is built was found and no person waived it: ${tripOpen.map((t) => `${String(t.marker).replace(/^build:/, "")} in ${String(t.path)}:${String(t.line)}`).join(", ")}. That code ran before and while Lean was asked, and can change what Lean reads, so Lean's answer does not count; a pass rests on a person reading ${files} in full. A person who has read a file can waive a marker for its exact content (record --format waiver --marker build:...).${config.proof?.unpinned === "refuse" ? " proof.unpinned is \"refuse\": the gate fails it." : ""}` : `${o.id} (${o.proof?.engine}): NOT PINNED. Its checker is not asked what the proof means, so a pass is "accepted by the checker" and rests on a person reading ${files ? `the proof file(s) ${files}` : "the proof files"} in full${o.proof?.engine === "lean4" ? " (proof.require_run is false)" : ""}.${config.proof?.unpinned === "refuse" ? " proof.unpinned is \"refuse\": the gate fails it." : ""}`);
  }
  // PF8: what a Lean 4 statement means rests on its context modules; and every axiom a person accepted, in every report
  for (const o of obligations.filter((x) => x.depth === "proven" && x.proof?.engine === "lean4")) {
    const ctx = o.proof?.context ?? [];
    const rec = /** @type {import("./types.mjs").ProofView | undefined} */ (results.filter((r) => r.target === o.id && r.format === "proof").pop()?.proof);
    const files = Array.isArray(rec?.pin?.context_files) ? rec.pin.context_files.map((f) => `${String(f.path)} (${String(f.sha256).slice(0, 12)})`) : [];
    notes.push(`${o.id} (lean4): the statement means what ${ctx.length ? `its context modules (${ctx.join(", ")}${files.length ? `; files a person must read in full: ${files.join(", ")}` : ""})` : "Lean's own library"} say${ctx.length ? "" : "s"}.${ctx.length ? " Their notation, macros, elaborators and printers run inside Lean's check while it reads the statement: a person who signs the contract signs for them as its vocabulary." : ""} Lean checks that the theorem has exactly that meaning; it cannot check that the words mean what the claim needs.`);
    // PF15: what the pin does not cover: code that runs while the project is built; the files where it could be
    const built = Array.isArray(rec?.pin?.build_files) ? rec.pin.build_files.map((f) => String(f.path)) : [];
    if (built.length) notes.push(`${o.id} (lean4): building the project runs its code before Lean is asked. The pin holds against a careless or corner-cutting author, not against a project that attacks the check while it is built. A person reads the lakefile and the project's modules this proof rests on (found from the import lines of the proof module and the context, never from what the build or the check reports): ${built.join(", ")}${Array.isArray(rec?.pin?.packages) && rec.pin.packages.length ? `; and ${rec.pin.packages.length} module(s) from dependency packages pinned by the lakefile and lake-manifest.json` : ""}. The other defences are the tripwire for build-time code (PF14) and an isolating judge such as Lean FRO's Comparator (references/10-limits.md, About proofs, item 1). The tripwire looks for known spellings of such code in those files; it is a tripwire, not a guarantee.`);
    if (Array.isArray(o.proof?.axioms) && o.proof.axioms.length) notes.push(`${o.id} (lean4): axioms ACCEPTED by the signed contract, beyond the standard three: ${o.proof.axioms.join(", ")}.`);
  }
  const engines = [...new Set(obligations.filter((o) => o.depth === "proven" && o.proof).map((o) => String(o.proof?.engine)))];
  for (const e of engines) if (ENGINES[e]) notes.push(`Proof engine ${e}: ${ENGINES[e].note}`);
  // AT8, D5: what came from .harness/attested.jsonl is listed in one place (report.attested); the notes say how much,
  // what does not count, and what was made through the test switch
  const policyIds = new Set(obligations.filter((o) => o.depth === "policy").map((o) => o.id));
  const finalLines = merged.lines(gone, used, (r) => r.kind === "judgement" ? (policyIds.has(String(r.target)) ? "a later record decided it" : `${String(r.target)} is not a policy obligation: nothing reads a judgement of it`) : r.kind === "flake" ? `no quarantine of ${String(r.target)} rests on it` : r.kind === "waiver" ? "no proof recorded at this revision has this marker in this exact file content" : r.kind === "failfirst" ? (String(r.base_rev ?? "") === rev ? "made at the code gated now, which passes the same check: fail-first is evidence that the check fails on other code (the old code, or the code with the bug put back), so it does not count. Put the old code in place, run harness run --fail-first, then restore the code" : "none of the cases it names ran at this revision, or it is neither observed nor attested") : "nothing read it");
  if (finalLines.length) {
    const n = (/** @type {AttestedLine["status"]} */ st) => finalLines.filter((l) => l.status === st).length;
    const quiet = finalLines.filter((l) => l.via === "no-terminal");
    const uncommitted = finalLines.filter((l) => l.committed === false);
    const copiedLines = finalLines.filter((l) => l.copied);
    notes.push(`From .harness/attested.jsonl (records made by a person or a reviewer, committed with the code): ${n("used")} used here, ${n("unused")} unused, ${n("stale")} stale, ${n("retracted")} retracted, ${n("not anchored")} not anchored by the lock; each is listed under "Records that travel".${quiet.length ? ` Made without a terminal (for a judgement, retraction, waiver or quarantine: the test switch; outside demos and tests, treat it as not made by a person): ${quiet.map((l) => `${l.kind} ${l.target} by ${l.by}`).join("; ")}.` : ""}${uncommitted.length ? ` NOT COMMITTED yet (they will not reach CI until they are): ${uncommitted.map((l) => `${l.kind} ${l.target}`).join("; ")}.` : ""}${copiedLines.length ? ` Copied from a local ledger by \`harness attest --from-ledger\` (what that ledger said, read by the person who copied them; the ledger is not anchored): ${copiedLines.map((l) => `${l.kind} ${l.target} by ${l.by}`).join("; ")}.` : ""}`);
  }
  const candidates = contract.claims.filter((c) => c.status === "candidate").map((c) => c.id);
  if (candidates.length) notes.push(`${candidates.length} candidate claim(s) are not gated and not signed: ${candidates.join(", ")}.`);

  /** @type {Report["decision"]} */
  const decision = refusals.length ? "invalid" : halt ? "halt" : failures.length ? "reject" : "commit";
  return {
    format: "ath-gate/v1",
    decision,
    exit: EXIT[decision],
    rev,
    as_of: asOf,
    contract_sha256: contractHash(contract),
    signed_by: sig.ok && contract.signature ? contract.signature.signed_by : "",
    refusals: [...new Set(refusals)].sort(),
    failures: [...new Set(failures)].sort(),
    obligations: [...status.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    kept: keptOut.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)),
    kept_retired: keptRetired,
    calibration: { mutation, fail_first_missing: failFirstMissing },
    soft: { reviews: reviews.length, reviewers, score: softScore, tau: config.review.tau, required: config.review.required },
    reuse: { uses: reuseObs.filter((o) => o.uses !== undefined).length, novel: reuseObs.filter((o) => o.novel !== undefined).length, undeclared },
    grid,
    candidates,
    attested: finalLines,
    notes,
  };
}
