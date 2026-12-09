// @ts-check
// Global laws G1-G7 of the gate, and the fail-open traps: every way a gate can say "commit" without being entitled to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canon } from "../skills/test-harness/scripts/lib/canon.mjs";
import { statementHash } from "../skills/test-harness/scripts/lib/contract.mjs";
import { scanListHash } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { decide, hasFlakeEvidence } from "../skills/test-harness/scripts/lib/gate.mjs";
import { PIN_VERSION } from "../skills/test-harness/scripts/lib/leanpin.mjs";
import { REV, baseContract, chainOf, gateInput, greenLedger, lenient, result, rng, shuffled, signed, strict, failFirst } from "./helpers.mjs";

/** @param {import("../skills/test-harness/scripts/lib/gate.mjs").Report} r @param {string} id */
const ob = (r, id) => r.obligations.find((o) => o.id === id);

test("baseline: signed contract, passing evidence at this revision, open hole listed -> commit", () => {
  const r = decide(gateInput());
  assert.equal(r.decision, "commit");
  assert.equal(r.exit, 0);
  assert.equal(ob(r, "C1.h")?.status, "hole");
  assert.ok(r.notes.some((n) => n.includes("C1.h")), "G6: the hole is named in the notes");
  assert.ok(r.notes.some((n) => n.startsWith("UNCALIBRATED")), "G6: missing calibration is said out loud");
});

test("G1 determinism: same inputs, same report, byte for byte", () => {
  assert.equal(canon(decide(gateInput())), canon(decide(gateInput())));
});

test("G2 veto dominance: one failing obligation rejects, whatever else is green", () => {
  const r = decide(gateInput({ bodies: [result("C1.a"), result("C1.b", "pass", { seed: "1" }), result("C2.a", "fail")] }));
  assert.equal(r.decision, "reject");
  assert.equal(r.exit, 2);
  assert.equal(ob(r, "C2.a")?.status, "fail");
});

test("G2: no amount of glowing review outvotes a failure", () => {
  const bodies = [...greenLedger().slice(0, 2), result("C2.a", "fail"), ...["r1", "r2", "r3"].map((reviewer) => ({ kind: "review", rev: REV, lens: "claim-coverage", score: 1, confidence: 1, reviewer }))];
  assert.equal(decide(gateInput({ bodies })).decision, "reject");
});

test("G3 evidence or hole: missing evidence fails", () => {
  const r = decide(gateInput({ bodies: [result("C1.a"), result("C1.b", "pass", { seed: "1" })] }));
  assert.equal(r.decision, "reject");
  assert.match(ob(r, "C2.a")?.detail ?? "", /no evidence for this code/);
});

test("G3: evidence from another revision does not count (stale green), and the report says where it was last seen", () => {
  const bodies = greenLedger().map((b) => ({ ...b, rev: "b".repeat(40) }));
  const r = decide(gateInput({ bodies }));
  assert.equal(r.decision, "reject");
  assert.equal(r.failures.length, 3);
  assert.match(ob(r, "C1.a")?.detail ?? "", /last recorded for bbbbbbbbbbbb/);
});

test("G3: skipped, errored and timed-out results are not passes", () => {
  for (const v of ["skipped", "error", "unknown"]) {
    const r = decide(gateInput({ bodies: [result("C1.a", v), result("C1.b", "pass", { seed: "1" }), result("C2.a")] }));
    assert.equal(r.decision, "reject", v);
  }
});

test("G3: an expired hole fails closed", () => {
  const r = decide(gateInput({ asOf: "2027-02-01" }));
  assert.equal(r.decision, "reject");
  assert.match(ob(r, "C1.h")?.detail ?? "", /expired/);
});

test("G3: a generated check without a seed is not replayable, so it fails", () => {
  const r = decide(gateInput({ bodies: [result("C1.a"), result("C1.b"), result("C2.a")] }));
  assert.equal(r.decision, "reject");
  assert.match(ob(r, "C1.b")?.detail ?? "", /seed/);
});

test("G3: a result that both passed and failed at one revision is flaky, and flaky is a fail", () => {
  const r = decide(gateInput({ bodies: [result("C1.a", "fail"), ...greenLedger()] }));
  assert.equal(r.decision, "reject");
  assert.match(ob(r, "C1.a")?.detail ?? "", /flaky/);
});

test("G3: retrying until green does not launder a failure", () => {
  const r = decide(gateInput({ bodies: [result("C1.a", "fail"), result("C1.a", "fail"), ...greenLedger(), result("C1.a")] }));
  assert.equal(ob(r, "C1.a")?.status, "fail");
});

test("G4 no self-approval: an unsigned contract is invalid", () => {
  const r = decide(gateInput({ contract: baseContract() }));
  assert.equal(r.decision, "invalid");
  assert.equal(r.exit, 3);
});

test("G4: weakening the contract after signing is invalid (remove an obligation, lower a depth, extend a hole)", () => {
  for (const edit of [
    (/** @type {any} */ c) => { c.claims[1].obligations[0] = { id: "C2.a", scope: "logic", depth: "hole", reason: "later", owner: "agent", expires: "2030-01-01" }; },
    (/** @type {any} */ c) => { c.claims[0].obligations[1].depth = "example"; },
    (/** @type {any} */ c) => { c.claims[0].obligations[2].expires = "2030-01-01"; },
    (/** @type {any} */ c) => { c.claims.pop(); },
  ]) {
    const c = signed(baseContract());
    edit(c);
    assert.equal(decide(gateInput({ contract: c })).decision, "invalid");
  }
});

test("G4: moving a failing claim to candidate status to dodge the gate voids the signature", () => {
  const c = signed(baseContract());
  c.claims[1].status = "candidate";
  const r = decide(gateInput({ contract: c, bodies: [result("C1.a"), result("C1.b", "pass", { seed: "1" })] }));
  assert.equal(r.decision, "invalid");
});

test("G4: refusals found while loading (broken chain, rollback) make the decision invalid, and outrank failures", () => {
  const r = decide(gateInput({ refusals: ["ledger: record 3 does not link to record 2"], bodies: [result("C1.a", "fail")] }));
  assert.equal(r.decision, "invalid");
  assert.ok(r.failures.length > 0, "failures are still listed");
});

test("G4: evidence for something that is not in the contract is refused", () => {
  const r = decide(gateInput({ bodies: [...greenLedger(), result("C7.a")] }));
  assert.equal(r.decision, "invalid");
});

test("G4: a reviewer who wrote the checks does not count as independent", () => {
  const bodies = [result("C1.a", "pass", { author: "agent-7" }), result("C1.b", "pass", { seed: "1" }), result("C2.a"), { kind: "review", rev: REV, lens: "claim-coverage", score: 1, confidence: 1, reviewer: "agent-7" }];
  const r = decide(gateInput({ bodies }));
  assert.equal(r.decision, "reject");
  assert.ok(r.failures.some((f) => f.includes("reviewed checks they wrote")));
});

test("G4, I4: 'uses' pointing at a pack item that is not installed is refused", () => {
  assert.equal(decide(gateInput({ packItems: new Set() })).decision, "invalid");
  assert.equal(decide(gateInput({ packItems: null })).decision, "commit", "no pack roots to check against");
});

test("G5 kept stays kept: a kept case with no passing result at this revision rejects", () => {
  const keptBodies = [{ kind: "kept", key: "K1", title: "back-to-back slots", target: "C1.a", oracle: "specified" }];
  assert.equal(decide(gateInput({ keptBodies })).decision, "reject");
  assert.equal(decide(gateInput({ keptBodies, bodies: [...greenLedger(), result("K1", "skipped")] })).decision, "reject", "a disabled kept case is not kept");
  const ok = decide(gateInput({ keptBodies, bodies: [...greenLedger(), result("K1")] }));
  assert.equal(ok.decision, "commit");
  assert.deepEqual(ok.kept.map((k) => [k.key, k.status]), [["K1", "pass"]]);
});

test("G5: a retired kept case stops being required but stays in the chain; a quarantined kept case fails", () => {
  const keptBodies = [{ kind: "kept", key: "K1", title: "t" }, { kind: "retire", key: "K1", reason: "feature removed", by: "ana" }];
  assert.equal(decide(gateInput({ keptBodies })).decision, "commit");
  const flaky = [...greenLedger(), result("K1"), result("K1", "fail")];
  const r = decide(gateInput({ keptBodies: [keptBodies[0]], bodies: flaky, quarantine: [{ target: "K1", reason: "r", owner: "o", expires: "2027-01-01", added: "2026-12-07", via: "terminal", cases: [""] }] }));
  assert.equal(r.decision, "reject");
});

test("G6 weaker is louder: quarantine needs recorded disagreement, shows as open, and fails after expiry", () => {
  const q = [{ target: "C2.a", reason: "timing", owner: "ana", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }];
  const none = decide(gateInput({ quarantine: q }));
  assert.equal(none.decision, "reject", "quarantine without flake evidence is refused");
  const bodies = [...greenLedger(), result("C2.a", "fail")];
  assert.equal(hasFlakeEvidence(chainOf(bodies), "C2.a"), true);
  const open = decide(gateInput({ quarantine: q, bodies }));
  assert.equal(open.decision, "commit");
  assert.equal(ob(open, "C2.a")?.status, "quarantined");
  assert.ok(open.notes.some((n) => n.includes("C2.a")));
  assert.equal(decide(gateInput({ quarantine: q, bodies, asOf: "2027-01-01" })).decision, "reject");
});

test("G6: a hard-stop obligation cannot be quarantined, and its failure halts", () => {
  const c = baseContract();
  c.claims[1].hard_stop = true;
  const bodies = [...greenLedger(), result("C2.a", "fail")];
  const halted = decide(gateInput({ contract: signed(c), bodies: [result("C1.a"), result("C1.b", "pass", { seed: "1" }), result("C2.a", "fail")] }));
  assert.equal(halted.decision, "halt");
  assert.equal(halted.exit, 5);
  const q = decide(gateInput({ contract: signed(c), bodies, quarantine: [{ target: "C2.a", reason: "r", owner: "o", expires: "2027-01-01", added: "2026-12-07", via: "terminal", cases: [""] }] }));
  assert.equal(q.decision, "halt");
});

test("G7 order: shuffling the ledger records of different targets never changes the decision or the statuses", () => {
  const base = [...greenLedger(), result("K1"), { kind: "review", rev: REV, lens: "claim-coverage", score: 0.9, confidence: 0.8, reviewer: "r1" }, { kind: "review", rev: REV, lens: "oracle-honesty", score: 0.7, confidence: 0.5, reviewer: "r2" }, failFirst("C1.a")];
  const keptBodies = [{ kind: "kept", key: "K1", title: "t" }];
  const want = decide(gateInput({ bodies: base, keptBodies }));
  const r = rng(20261207);
  for (let i = 0; i < 200; i++) {
    const got = decide(gateInput({ bodies: shuffled(base, r), keptBodies }));
    assert.equal(got.decision, want.decision);
    assert.equal(canon(got.obligations), canon(want.obligations));
    assert.ok(Math.abs((got.soft.score ?? 0) - (want.soft.score ?? 0)) < 1e-12, "the review score is order independent");
  }
  // C12: order must not matter when a record fails either: a failing result, a mutation run and an uncited count in the mix
  const red = [...base, result("C2.a", "fail"), result("K1", "fail"), { kind: "mutation", rev: REV, totals: { killed: 3, survived: 1, timeout: 0, no_coverage: 0 }, kills_by_target: { "C1.a": 2, "C2.a": 1 } }, { kind: "uncited", rev: REV, source_key: "pytest:r.xml", total: 2, failed: 1, names: ["x"] }];
  const wantRed = decide(gateInput({ bodies: red, keptBodies }));
  assert.equal(wantRed.decision, "reject");
  for (let i = 0; i < 200; i++) {
    const got = decide(gateInput({ bodies: shuffled(red, r), keptBodies }));
    assert.equal(got.decision, wantRed.decision);
    assert.equal(canon(got.obligations), canon(wantRed.obligations));
    assert.equal(canon(got.kept), canon(wantRed.kept));
    assert.equal(canon(got.failures), canon(wantRed.failures));
  }
});

test("G2 (generated): adding a failing result for any evidence obligation never yields commit (seed 7, 300 runs)", () => {
  const r = rng(7);
  const ids = ["C1.a", "C1.b", "C2.a"];
  for (let i = 0; i < 300; i++) {
    const victim = ids[Math.floor(r() * ids.length)];
    const verdict = ["fail", "error", "unknown", "skipped"][Math.floor(r() * 4)];
    const bodies = shuffled([...greenLedger(), result(victim, verdict, { seed: "9" })], r);
    assert.notEqual(decide(gateInput({ bodies })).decision, "commit", `${victim} ${verdict}`);
  }
});

test("policy: only a recorded passing judgement with a named judge passes", () => {
  const c = baseContract();
  c.claims[0].obligations[2] = { id: "C1.h", scope: "product", depth: "policy", judge: "release manager" };
  const s = signed(c);
  assert.equal(decide(gateInput({ contract: s })).decision, "reject");
  assert.equal(decide(gateInput({ contract: s, bodies: [...greenLedger(), { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "" }] })).decision, "reject");
  assert.equal(decide(gateInput({ contract: s, bodies: [...greenLedger(), { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "dana" }] })).decision, "commit");
});

/** @param {Record<string, unknown>} proof @param {any} [contractEdit] */
function proven(proof, contractEdit) {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "code", statement: "theorem no_overlap : P", theorem: "no_overlap", module: "Proofs.A", context: [] } });
  if (contractEdit) contractEdit(c);
  const rec = result("C1.p", "pass", { format: "proof", proof });
  return decide(gateInput({ contract: signed(c), bodies: [...greenLedger(), rec] }));
}
// a complete proof record part; scan_list_sha256 (PF4) says which marker list it was scanned with; via, command (PF9)
// and pin (PF8: what Lean said when the harness asked it; PF13: its version) and the program that ran (PF16) make it a
// record the default settings count
const goodProof = { engine: "lean4", via: "run", command: ["lake", "env", "lean", "Proofs/A.lean"], checker_path: "/opt/lean/bin/lake", checker_version: "Lake version 5.0.0", statement_sha256: statementHash("theorem no_overlap : P"), statement_found: true, forbidden: [], scan_list_sha256: scanListHash("lean4"), pin: { v: PIN_VERSION, ok: true, why: "", theorem: "no_overlap", module: "Proofs.A", context: [], axioms: ["propext"], replayed: 1, context_files: [], build_files: [], packages: [], tripwire: [] } };

test("proof: accepted only when it is a proof record, of the contract's statement, by the named engine, with a clean scan", () => {
  assert.equal(proven(goodProof).decision, "commit");
  assert.equal(proven({ ...goodProof, statement_sha256: statementHash("theorem no_overlap : True") }).decision, "reject", "a weaker theorem");
  assert.equal(proven({ ...goodProof, forbidden: ["sorry"] }).decision, "reject", "sorry is a hole");
  assert.equal(proven({ ...goodProof, engine: "verus" }).decision, "reject", "another engine");
  assert.equal(proven({ engine: "lean4", statement_sha256: goodProof.statement_sha256, statement_found: true }).decision, "reject", "never scanned");
  // EV9: without Lean's own check counting (here: build-time code no person waived, PF14), the text tie is required
  const notPinned = { ...goodProof, pin: { ...goodProof.pin, tripwire: [{ path: "lakefile.toml", sha256: "x", marker: "build:buildDir", line: 4 }] } };
  assert.equal(proven(notPinned).decision, "commit", "not pinned is listed, not refused, by default");
  assert.equal(proven({ ...notPinned, statement_found: false }).decision, "reject", "EV9: the proof files do not contain the contract's statement");
  // V2P-6: once Lean's own check counts, it ties the theorem to the statement (a variable block declares it in other words)
  assert.equal(proven({ ...goodProof, statement_found: false }).decision, "commit", "V2P-6: Lean compared the types");
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "code", statement: "theorem no_overlap : P", theorem: "no_overlap", module: "Proofs.A", context: [] } });
  assert.equal(decide(gateInput({ contract: signed(c), bodies: [...greenLedger(), result("C1.p")] })).decision, "reject", "a passing test is not a proof");
});

test("proof: a proof about a model holds only while its bridge to real code passes", () => {
  const model = (/** @type {any} */ c) => { c.claims[0].obligations[3].proof.subject = "model"; c.claims[0].obligations[3].proof.bridge = "C1.b"; };
  assert.equal(proven(goodProof, model).decision, "commit");
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "model", statement: "theorem no_overlap : P", bridge: "C1.b", theorem: "no_overlap", module: "Proofs.A", context: [] } });
  const r = decide(gateInput({ contract: signed(c), bodies: [result("C1.a"), result("C1.b", "fail", { seed: "1" }), result("C2.a"), result("C1.p", "pass", { format: "proof", proof: goodProof })] }));
  assert.match(ob(r, "C1.p")?.detail ?? "", /bridge/);
});

test("strict profile: calibration, review and reuse become gates", () => {
  const cfg = strict();
  const bare = decide(gateInput({ config: cfg }));
  assert.equal(bare.decision, "reject");
  assert.ok(bare.failures.some((f) => f.includes("no mutation run")));
  assert.ok(bare.failures.some((f) => f.includes("fail-first")));
  assert.ok(bare.failures.some((f) => f.includes("reviewer")));
  const full = [
    ...greenLedger().map((b) => ({ ...b, author: "author-1" })),
    ...["C1.a", "C1.b", "C2.a"].map((target) => failFirst(target)),
    { kind: "mutation", rev: REV, totals: { killed: 8, survived: 1, timeout: 0, no_coverage: 1 }, kills_by_target: { "C1.a": 3, "C1.b": 3, "C2.a": 2 } },
    { kind: "review", rev: REV, lens: "claim-coverage", score: 0.9, confidence: 0.9, reviewer: "reviewer-1" },
  ];
  assert.equal(decide(gateInput({ config: cfg, bodies: full })).decision, "commit");
  const weak = full.map((b) => (b.kind === "mutation" ? { ...b, totals: { killed: 2, survived: 2, timeout: 3, no_coverage: 3 } } : b));
  assert.equal(decide(gateInput({ config: cfg, bodies: weak })).decision, "reject", "timeouts and uncovered mutants count as not killed");
  const lowReview = full.map((b) => (b.kind === "review" ? { ...b, score: 0.5 } : b));
  assert.equal(decide(gateInput({ config: cfg, bodies: lowReview })).decision, "reject");
  const anonymous = full.map((b) => (b.kind === "result" ? { ...b, author: "" } : b));
  assert.equal(decide(gateInput({ config: cfg, bodies: anonymous })).decision, "reject", "G4: independence cannot be shown when results do not say who wrote the checks");
  const noConfidence = full.map((b) => (b.kind === "review" ? { ...b, confidence: 0 } : b));
  assert.equal(decide(gateInput({ config: cfg, bodies: noConfidence })).decision, "reject", "a review with no confidence is no evidence");
});

test("calibration: obligations no planted bug ever hit are named", () => {
  const bodies = [...greenLedger(), { kind: "mutation", rev: REV, totals: { killed: 3, survived: 0, timeout: 0, no_coverage: 0 }, kills_by_target: { "C1.a": 3 } }];
  const r = decide(gateInput({ bodies }));
  assert.deepEqual(r.calibration.mutation?.unkilled_targets, ["C1.b", "C2.a"]);
});

test("reuse: undeclared work is a warning by default and a failure when required", () => {
  const c = baseContract();
  delete c.claims[1].obligations[0].novel;
  const s = signed(c);
  const warn = decide(gateInput({ contract: s }));
  assert.equal(warn.decision, "commit");
  assert.deepEqual(warn.reuse.undeclared, ["C2.a"]);
  const cfg = strict();
  cfg.calibration = { fail_first: "off", mutation: { required: false, min_score: 0 } };
  cfg.review.required = false;
  assert.equal(decide(gateInput({ contract: s, config: cfg })).decision, "reject");
});

test("G3 outside git: there is one shared revision, so the latest run of each check is the one judged", () => {
  const bodies = [result("C1.a", "fail"), ...greenLedger()].map((b) => ({ ...b, rev: "unversioned" }));
  const r = decide(gateInput({ bodies, rev: "unversioned" }));
  assert.equal(r.decision, "commit", "fail, fix, pass is not a flake when nothing can tell the runs apart");
  assert.ok(r.notes.some((n) => n.startsWith("HOLE: not a git repository")));
  const stillRed = [...greenLedger(), result("C1.a", "fail")].map((b) => ({ ...b, rev: "unversioned" }));
  assert.equal(decide(gateInput({ bodies: stillRed, rev: "unversioned" })).decision, "reject", "the latest run failed");
});

test("G4: evidence for a removed obligation is refused under the same contract, and ignored once a person re-signs a new one", () => {
  const input = gateInput();
  const hashNow = decide(input).contract_sha256;
  const stray = (/** @type {string} */ sha) => [...greenLedger(), result("C7.a", "pass", { contract_sha256: sha })];
  assert.equal(decide(gateInput({ bodies: stray(hashNow) })).decision, "invalid");
  assert.equal(decide(gateInput({ bodies: stray("f".repeat(64)) })).decision, "commit");
});

test("G6: what weakens the result is said out loud: settings, missing lock, switch-signed contract, uncited failures", () => {
  const c = signed(baseContract());
  c.signature.via = "no-terminal";
  const bodies = [...greenLedger(), { kind: "uncited", rev: REV, source_key: "pytest:r.xml", total: 3, failed: 2, names: ["a", "b"] }];
  const r = decide(gateInput({ contract: c, bodies, notes: ["NO LOCK: .harness/lock.json is missing"] }));
  assert.equal(r.decision, "commit");
  for (const needle of ["Gate settings:", "NO LOCK", "signed without a terminal", "2 test case(s) that cite no obligation FAILED"]) assert.ok(r.notes.some((n) => n.includes(needle)), needle);
  const cfg = strict();
  cfg.calibration = { fail_first: "off", mutation: { required: false, min_score: 0 } };
  cfg.review.required = false;
  cfg.evidence = { uncited_failures: "require" };
  assert.equal(decide(gateInput({ bodies, config: cfg })).decision, "reject", "in the strict profile an uncited failure fails the gate");
  const later = [...bodies, { kind: "uncited", rev: REV, source_key: "pytest:r.xml", total: 3, failed: 0, names: [] }];
  assert.equal(decide(gateInput({ bodies: later, config: cfg })).decision, "commit", "the latest report from the same source replaces the earlier count");
});

test("G3 determinism: a service or product check that ran once is named; with min_runs 2 it does not count until it has run twice and agreed", () => {
  const c = baseContract();
  c.claims[1].obligations[0].scope = "service";
  const s = signed(c);
  const once = decide(gateInput({ contract: s }));
  assert.equal(once.decision, "commit");
  assert.ok(once.notes.some((n) => n.startsWith("Run once only: C2.a")));
  const cfg = lenient();
  cfg.calibration.min_runs = 2;
  assert.equal(decide(gateInput({ contract: s, config: cfg })).decision, "reject");
  assert.equal(decide(gateInput({ contract: s, config: cfg, bodies: [...greenLedger(), result("C2.a")] })).decision, "commit");
  assert.equal(decide(gateInput({ contract: s, config: cfg, bodies: [...greenLedger(), result("C2.a", "fail")] })).decision, "reject", "two runs that disagree are a flake");
});

test("G6: results recorded outside CI, and records made with an explicit --rev, are said out loud; an invented revision is not flake evidence", () => {
  const r = decide(gateInput({ bodies: [...greenLedger(), result("C2.a", "pass", { rev_override: true })] }));
  assert.ok(r.notes.some((n) => n.includes("recorded outside CI")));
  assert.ok(r.notes.some((n) => n.includes("explicit --rev")));
  const ci = decide(gateInput({ bodies: greenLedger().map((b) => ({ ...b, recorded_in_ci: true })) }));
  assert.equal(ci.notes.some((n) => n.includes("recorded outside CI")), false);
  const junk = [result("C2.a", "pass", { rev: "junk", rev_override: true }), result("C2.a", "fail", { rev: "junk", rev_override: true })];
  assert.equal(hasFlakeEvidence(chainOf(junk), "C2.a"), false);
  assert.equal(decide(gateInput({ bodies: [...greenLedger().slice(0, 2), result("C2.a", "fail"), ...junk], quarantine: [{ target: "C2.a", reason: "r", owner: "o", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }] })).decision, "reject");
});

test("proof: an engine with no assumption scan passes only with that said in the detail", () => {
  const p = proven({ ...goodProof, scanned: 0 });
  assert.match(ob(p, "C1.p")?.detail ?? "", /NO assumption scan/);
  assert.match(ob(proven({ ...goodProof, scanned: 9 }), "C1.p")?.detail ?? "", /scan clean/);
});

test("a flake is the SAME case passing and failing; two different tests of one obligation, one red, are a failure and cannot be quarantined", () => {
  const sure = result("C2.a", "pass", { cases: [{ name: "SlotsTest › C2_a__unit", status: "pass" }] });
  const fail = result("C2.a", "fail", { cases: [{ name: "SlotsIT › C2_a__integration", status: "fail" }] });
  const bodies = [...greenLedger().slice(0, 2), sure, fail];
  const r = decide(gateInput({ bodies }));
  assert.match(ob(r, "C2.a")?.detail ?? "", /a failure, not a flake/);
  assert.equal(hasFlakeEvidence(chainOf(bodies), "C2.a"), false);
  assert.equal(decide(gateInput({ bodies, quarantine: [{ target: "C2.a", reason: "r", owner: "o", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: ["SlotsIT › C2_a__integration"] }] })).decision, "reject");
  const same = [...greenLedger().slice(0, 2), sure, result("C2.a", "fail", { cases: [{ name: "SlotsTest › C2_a__unit", status: "fail" }] })];
  assert.equal(hasFlakeEvidence(chainOf(same), "C2.a"), true);
});

test("calibration: a check has shown it can fail when it failed first OR killed a planted bug; a retracted record is ignored and named", () => {
  const cfg = strict();
  cfg.review.required = false;
  cfg.calibration.mutation.required = false;
  const kills = { kind: "mutation", rev: REV, totals: { killed: 3, survived: 0, timeout: 0, no_coverage: 0 }, kills_by_target: { "C1.a": 1, "C1.b": 1 } };
  const ff = failFirst("C2.a");
  assert.equal(decide(gateInput({ config: cfg, bodies: [...greenLedger(), kills] })).decision, "reject", "C2.a has neither");
  assert.equal(decide(gateInput({ config: cfg, bodies: [...greenLedger(), kills, ff] })).decision, "commit");
  const ledger = chainOf([...greenLedger(), result("C1.a", "fail")]);
  const bad = ledger[ledger.length - 1];
  const input = gateInput();
  const withRetract = chainOf([...greenLedger(), result("C1.a", "fail"), { kind: "retract", rev: REV, retracts: bad.id, reason: "wrong flag", by: "Ana" }]);
  const r = decide({ ...input, ledger: withRetract });
  assert.equal(r.decision, "commit");
  assert.ok(r.notes.some((n) => n.includes("Retracted by Ana: result C1.a fail")));
});

test("G3 determinism (C2): one report recorded twice is one run, not two agreeing runs", () => {
  const c = baseContract();
  c.claims[1].obligations[0].scope = "service";
  const s = signed(c);
  const cfg = lenient();
  cfg.calibration.min_runs = 2;
  const same = { source: { path: "r.xml", sha256: "1".repeat(64) } };
  const twice = decide(gateInput({ contract: s, config: cfg, bodies: [...greenLedger().slice(0, 2), result("C2.a", "pass", same), result("C2.a", "pass", same)] }));
  assert.equal(twice.decision, "reject");
  assert.match(ob(twice, "C2.a")?.detail ?? "", /ran 1 time\(s\)/);
  const two = decide(gateInput({ contract: s, config: cfg, bodies: [...greenLedger().slice(0, 2), result("C2.a", "pass", same), result("C2.a", "pass", { source: { path: "r.xml", sha256: "2".repeat(64) } })] }));
  assert.equal(two.decision, "commit", "two different report files are two runs");
});

test("PJ1: a recorded failing judgement vetoes until a person retracts it; a judgement by someone other than the named judge is said out loud", () => {
  const c = baseContract();
  c.claims[0].obligations[2] = { id: "C1.h", scope: "product", depth: "policy", judge: "Security lead (Maria)" };
  const s = signed(c);
  const fail = { kind: "judgement", rev: REV, target: "C1.h", verdict: "fail", by: "Security lead (Maria)" };
  const laterPass = { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "the agent" };
  const vetoed = decide(gateInput({ contract: s, bodies: [...greenLedger(), fail, laterPass] }));
  assert.equal(vetoed.decision, "reject", "a later pass does not erase a recorded fail");
  assert.match(ob(vetoed, "C1.h")?.detail ?? "", /judged fail by Security lead \(Maria\)/);
  const failOnly = decide(gateInput({ contract: s, bodies: [...greenLedger(), fail] }));
  assert.doesNotMatch(ob(failOnly, "C1.h")?.detail ?? "", /no passing judgement/, "C14: a failing judgement is reported as one");
  const ledger = chainOf([...greenLedger(), fail]);
  const retracted = chainOf([...greenLedger(), fail, { kind: "retract", rev: REV, retracts: ledger[ledger.length - 1].id, reason: "judged the wrong build", by: "Security lead (Maria)" }, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Security lead (Maria)" }]);
  const ok = decide({ ...gateInput({ contract: s }), ledger: retracted });
  assert.equal(ok.decision, "commit", "retracted by a person, the fail no longer stands");
  const other = decide(gateInput({ contract: s, bodies: [...greenLedger(), laterPass] }));
  assert.match(ob(other, "C1.h")?.detail ?? "", /not the judge the contract names \(Security lead \(Maria\)\)/);
  assert.ok(other.notes.some((n) => n.includes("C1.h") && n.includes("the agent") && n.includes("Security lead (Maria)")), "named in the notes too");
  const named = decide(gateInput({ contract: s, bodies: [...greenLedger(), { ...laterPass, by: "Security lead (Maria)" }] }));
  assert.equal(named.notes.some((n) => n.includes("not the judge")), false);
});

test("Q2 (W-1): a quarantine sets aside the cases seen flaky, not the obligation: another case failing at a later revision still fails", () => {
  const r1 = "b".repeat(40);
  const A = "t › [C2.a] wall clock";
  const B = "t › [C2.a] discount above 100 is refused";
  const run = (/** @type {string} */ rev, /** @type {string} */ a, /** @type {string} */ b) => result("C2.a", a === "pass" && b === "pass" ? "pass" : "fail", { rev, cases: [{ name: A, status: a }, { name: B, status: b }] });
  const flakyAtR1 = [run(r1, "pass", "pass"), run(r1, "fail", "pass")];
  const q = [{ target: "C2.a", reason: "wall clock", owner: "ana", expires: "2027-01-15", added: "2026-12-07", via: "terminal", cases: [A] }];
  const steady = decide(gateInput({ quarantine: q, bodies: [...greenLedger().slice(0, 2), ...flakyAtR1, run(REV, "pass", "fail")] }));
  assert.equal(steady.decision, "reject");
  assert.match(ob(steady, "C2.a")?.detail ?? "", /does not cover: t › \[C2\.a\] discount above 100 is refused/);
  const onlyFlaky = decide(gateInput({ quarantine: q, bodies: [...greenLedger().slice(0, 2), ...flakyAtR1, run(REV, "fail", "pass")] }));
  assert.equal(onlyFlaky.decision, "commit", "the case set aside may fail");
  assert.match(ob(onlyFlaky, "C2.a")?.detail ?? "", /failing at this revision: t › \[C2\.a\] wall clock/, "and the report says it did");
  const lie = decide(gateInput({ quarantine: [{ ...q[0], cases: [B] }], bodies: [...greenLedger().slice(0, 2), ...flakyAtR1, run(REV, "pass", "fail")] }));
  assert.equal(lie.decision, "reject", "a case the ledger never shows flaky cannot be set aside");
});

test("Q2 (VA-3): a quarantine does not stand in for evidence: nothing recorded at this code, or only the set-aside case, fails", () => {
  const r1 = "b".repeat(40);
  const A = "t › [C2.a] wall clock";
  const B = "t › [C2.a] discount above 100 is refused";
  const run = (/** @type {string} */ rev, /** @type {Array<[string, string]>} */ cs) => result("C2.a", cs.every(([, st]) => st === "pass") ? "pass" : "fail", { rev, cases: cs.map(([name, status]) => ({ name, status })) });
  const flakyAtR1 = [run(r1, [[A, "pass"], [B, "pass"]]), run(r1, [[A, "fail"], [B, "pass"]])];
  const q = [{ target: "C2.a", reason: "wall clock", owner: "ana", expires: "2027-01-15", added: "2026-12-07", via: "terminal", cases: [A] }];
  // the verifier's replay: flake evidence at r1, the code changed, nothing recorded for C2.a at the new code
  const nothing = decide(gateInput({ quarantine: q, bodies: [...greenLedger().slice(0, 2), ...flakyAtR1] }));
  assert.equal(nothing.decision, "reject", "a quarantine is not a run");
  assert.equal(ob(nothing, "C2.a")?.status, "fail");
  assert.match(ob(nothing, "C2.a")?.detail ?? "", /no evidence for this code: a quarantine sets aside failing cases, it does not stand in for a run/);
  // the next-nearest spelling: a run at this code that holds only the set-aside case; B, run before, did not run here
  const onlyA = decide(gateInput({ quarantine: q, bodies: [...greenLedger().slice(0, 2), ...flakyAtR1, run(REV, [[A, "fail"]])] }));
  assert.equal(onlyA.decision, "reject", "the cases not set aside must run at this code");
  assert.match(ob(onlyA, "C2.a")?.detail ?? "", /did not run at this revision: t › \[C2\.a\] discount above 100 is refused/);
  // and it is not the order of records: B passing at this code makes it quarantined again
  const both = decide(gateInput({ quarantine: q, bodies: [...greenLedger().slice(0, 2), ...flakyAtR1, run(REV, [[A, "fail"], [B, "pass"]])] }));
  assert.equal(both.decision, "commit");
  assert.equal(ob(both, "C2.a")?.status, "quarantined");
  // a quarantine of an obligation whose only case is the flaky one stays quarantined (listed), never a pass
  const solo = [{ ...q[0], cases: [A] }];
  const soloRun = (/** @type {string} */ rev, /** @type {string} */ st) => run(rev, [[A, st]]);
  const s = decide(gateInput({ quarantine: solo, bodies: [...greenLedger().slice(0, 2), soloRun(r1, "pass"), soloRun(r1, "fail"), soloRun(REV, "fail")] }));
  assert.equal(ob(s, "C2.a")?.status, "quarantined");
});

test("Q2 (V2A-5, mutant M7): a single-case obligation, all of it quarantined, with nothing recorded at the new code fails \"no evidence for this code\"; the message says at least one case not set aside must run", () => {
  const r1 = "b".repeat(40);
  const A = "t › [C2.a] wall clock";
  const run = (/** @type {string} */ rev, /** @type {string} */ st) => result("C2.a", st, { rev, cases: [{ name: A, status: st }] });
  const q = [{ target: "C2.a", reason: "wall clock", owner: "ana", expires: "2027-01-15", added: "2026-12-07", via: "terminal", cases: [A] }];
  const r = decide(gateInput({ quarantine: q, bodies: [...greenLedger().slice(0, 2), run(r1, "pass"), run(r1, "fail")] }));
  assert.equal(r.decision, "reject", "no other case exists, so only the 'nothing recorded here' rule stops this");
  assert.equal(ob(r, "C2.a")?.status, "fail");
  assert.match(ob(r, "C2.a")?.detail ?? "", /^no evidence for this code: .*at least one case not set aside must run at this code/);
});

test("PJ1 (V2A-7): a hard-stop obligation's failing judgement does not tell the reader to retract it (the CLI refuses that); it says to change and re-sign the contract", () => {
  const c = baseContract();
  c.claims[1].hard_stop = true;
  c.claims[1].obligations.push(/** @type {any} */ ({ id: "C2.h", scope: "product", depth: "policy", judge: "legal" }));
  const r = decide(gateInput({ contract: signed(c), bodies: [...greenLedger(), { kind: "judgement", rev: REV, target: "C2.h", verdict: "fail", by: "legal" }] }));
  assert.equal(r.decision, "halt");
  const d = ob(r, "C2.h")?.detail ?? "";
  assert.doesNotMatch(d, /retract/);
  assert.match(d, /hard-stop: a failing judgement stands until a person changes the contract and signs it again/);
  const plain = decide(gateInput({ contract: signed({ ...baseContract(), claims: [{ ...c.claims[1], hard_stop: false }, c.claims[0]] }), bodies: [...greenLedger(), { kind: "judgement", rev: REV, target: "C2.h", verdict: "fail", by: "legal" }] }));
  assert.match(ob(plain, "C2.h")?.detail ?? "", /stands until a person retracts it/, "an ordinary obligation keeps the retraction advice");
});

test("EV11 (V2A-8): a pass from `harness run` names the command it ran, so a reader sees `true` for what it is", () => {
  const ran = result("C2.a", "pass", { format: "exit", tool: { name: "true", version: "", command: "true" }, exit_code: 0, output_sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" });
  const r = decide(gateInput({ bodies: [...greenLedger().slice(0, 2), ran] }));
  assert.equal(ob(r, "C2.a")?.detail, "pass (ran: true)");
  const junit = decide(gateInput({ bodies: greenLedger() }));
  assert.equal(ob(junit, "C2.a")?.detail, "pass", "a JUnit pass is unchanged");
});

test("Q1: the gate itself holds the 90-day cap, and refuses a quarantine dated after today", () => {
  const bodies = [...greenLedger(), result("C2.a", "fail")];
  const q = { target: "C2.a", reason: "timing", owner: "ana", added: "2026-12-07", via: "terminal", cases: [""] };
  assert.equal(decide(gateInput({ bodies, quarantine: [{ ...q, expires: "2027-03-07" }] })).decision, "commit", "90 days");
  const long = decide(gateInput({ bodies, quarantine: [{ ...q, expires: "2099-12-31" }] }));
  assert.equal(long.decision, "invalid");
  assert.ok(long.refusals.some((x) => x.includes("more than 90 days")));
  assert.equal(decide(gateInput({ bodies, quarantine: [{ ...q, expires: "2027-03-08" }] })).decision, "invalid", "91 days");
  assert.equal(decide(gateInput({ bodies, quarantine: [{ ...q, added: "2027-01-01", expires: "2027-02-01" }] })).decision, "invalid", "added after the as-of date");
});

test("G3 (C7): a contract held only by holes checked nothing, so it does not commit, and the report says why", () => {
  const c = { ...baseContract(), claims: [{ id: "C1", statement: "No two confirmed bookings of one room overlap.", hard_stop: true, obligations: [{ id: "C1.h", scope: "product", depth: "hole", reason: "no check yet", owner: "ana", expires: "2027-01-31" }] }] };
  const r = decide(gateInput({ contract: signed(c), bodies: [] }));
  assert.equal(r.decision, "reject");
  assert.ok(r.failures.some((f) => f.includes("nothing was checked")), r.failures.join("; "));
  const q = decide(gateInput({ bodies: [...greenLedger(), result("C2.a", "fail")], quarantine: [{ target: "C2.a", reason: "t", owner: "ana", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }] }));
  assert.equal(q.decision, "commit", "one obligation passed: something was checked");
});

test("RT2, RT3: the gate refuses a retraction of a failing hard-stop result; a retraction that was itself retracted no longer applies", () => {
  const c = baseContract();
  c.claims[1].hard_stop = true;
  const base = [...greenLedger().slice(0, 2), result("C2.a", "fail")];
  const ids = chainOf(base);
  const forged = chainOf([...base, { kind: "retract", rev: REV, retracts: ids[2].id, reason: "blip", by: "agent" }, result("C2.a")]);
  const r = decide({ ...gateInput({ contract: signed(c) }), ledger: forged });
  assert.equal(r.decision, "invalid");
  assert.ok(r.refusals.some((x) => x.includes("hard-stop")));
  const plain = chainOf([...greenLedger(), result("C1.a", "fail")]);
  const rt = chainOf([...greenLedger(), result("C1.a", "fail"), { kind: "retract", rev: REV, retracts: plain[3].id, reason: "wrong", by: "Ana" }]);
  const undone = chainOf([...greenLedger(), result("C1.a", "fail"), { kind: "retract", rev: REV, retracts: plain[3].id, reason: "wrong", by: "Ana" }, { kind: "retract", rev: REV, retracts: rt[4].id, reason: "it was right", by: "Ana" }]);
  assert.equal(decide({ ...gateInput(), ledger: rt }).decision, "commit");
  assert.equal(decide({ ...gateInput(), ledger: undone }).decision, "reject");
});

test("RT2 (VA-5): only a retraction of a failing hard-stop result at this revision is refused, and the refusal says how to take the retraction back", () => {
  const c = baseContract();
  c.claims[1].hard_stop = true;
  const old = "b".repeat(40);
  // a ledger written before RT2: a failing result at an older revision, retracted then; the code changed and passes now
  const base = [...greenLedger().slice(0, 2), result("C2.a", "fail", { rev: old })];
  const ids = chainOf(base);
  const then = chainOf([...base, { kind: "retract", rev: old, retracts: ids[2].id, reason: "blip", by: "Ana" }, result("C2.a")]);
  assert.equal(decide({ ...gateInput({ contract: signed(c) }), ledger: then }).decision, "commit", "an old retraction at another revision does not strand the ledger");
  const here = [...greenLedger().slice(0, 2), result("C2.a", "fail")];
  const hids = chainOf(here);
  const now = chainOf([...here, { kind: "retract", rev: REV, retracts: hids[2].id, reason: "blip", by: "Ana" }, result("C2.a")]);
  const r = decide({ ...gateInput({ contract: signed(c) }), ledger: now });
  assert.equal(r.decision, "invalid");
  const msg = r.refusals.find((x) => x.includes("hard-stop")) ?? "";
  assert.match(msg, new RegExp(`harness record --format retract --id ${now[3].id.slice(0, 12)}`), "names the retraction to take back");
});

test("RT2 (VA-6): a failing judgement of a hard-stop obligation cannot be retracted; every report says what each retraction took back", () => {
  const c = baseContract();
  c.claims[0].obligations[2] = { id: "C1.h", scope: "product", depth: "policy", judge: "Security lead (Maria)" };
  c.claims[0].hard_stop = true;
  const fail = { kind: "judgement", rev: REV, target: "C1.h", verdict: "fail", by: "Security lead (Maria)" };
  const base = chainOf([...greenLedger(), fail]);
  const forged = chainOf([...greenLedger(), fail, { kind: "retract", rev: REV, retracts: base[base.length - 1].id, reason: "changed my mind", by: "P" }, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "the agent" }]);
  const r = decide({ ...gateInput({ contract: signed(c) }), ledger: forged });
  assert.equal(r.decision, "invalid", "a hard-stop veto stays");
  assert.ok(r.refusals.some((x) => /failing judgement of C1\.h/.test(x) && /hard-stop/.test(x)), r.refusals.join(" | "));
  // a retraction elsewhere is allowed, and the report names its kind, target, verdict and record
  const plain = chainOf([...greenLedger(), result("C1.a", "fail")]);
  const rt = decide({ ...gateInput(), ledger: chainOf([...greenLedger(), result("C1.a", "fail"), { kind: "retract", rev: REV, retracts: plain[3].id, reason: "wrong report", by: "Ana" }]) });
  assert.ok(rt.notes.some((n) => n.includes(`Retracted by Ana: result C1.a fail (record ${plain[3].id.slice(0, 12)}): wrong report`)), rt.notes.join(" | "));
});

test("EV11 (VA-9): a typed-in exit code is not evidence by default; harness run is; a person may relax it, and then every report says so", () => {
  const typed = (/** @type {string} */ t, /** @type {Record<string, unknown>} */ extra = {}) => result(t, "pass", { format: "exit", tool: { name: "exit", version: "" }, exit_code: 0, ...extra });
  const bodies = [result("C1.a"), result("C1.b", "pass", { seed: "42" }), typed("C2.a")];
  const r = decide(gateInput({ bodies }));
  assert.equal(r.decision, "reject", "the verifier's replay: a typed exit 0 committed");
  assert.match(ob(r, "C2.a")?.detail ?? "", /exit code TYPED IN.*evidence\.require_run/);
  assert.match(ob(r, "C2.a")?.detail ?? "", /harness run --target C2\.a/);
  // the next-nearest spelling: typed with an output file and --expect is still a typed exit code
  const withOut = decide(gateInput({ bodies: [...bodies.slice(0, 2), typed("C2.a", { source: { path: "out.txt", sha256: "f".repeat(64) } })] }));
  assert.equal(withOut.decision, "reject");
  // a kept case cannot be held green by typing either
  const keptTyped = decide(gateInput({ keptBodies: [{ kind: "kept", key: "K1", title: "t", target: "C1.a", oracle: "specified", approved_by: "", origin: "", bin: "product-bug", rev: REV }], bodies: [...greenLedger(), typed("K1")] }));
  assert.equal(keptTyped.decision, "reject");
  // a typed FAIL still fails (fail closed); a record harness run made is evidence
  assert.equal(decide(gateInput({ bodies: [...bodies.slice(0, 2), result("C2.a", "fail", { format: "exit" })] })).decision, "reject");
  const ran = decide(gateInput({ bodies: [...bodies.slice(0, 2), typed("C2.a", { output_sha256: "e".repeat(64), tool: { name: "npm", version: "", command: "npm test" } })] }));
  assert.equal(ran.decision, "commit");
  // relaxed by a person: it passes, marked, and named in the notes and the settings line
  const cfg = lenient(); /** @type {any} */ (cfg).evidence = { ...cfg.evidence, require_run: false };
  const relaxed = decide(gateInput({ config: cfg, bodies }));
  assert.equal(relaxed.decision, "commit");
  assert.match(ob(relaxed, "C2.a")?.detail ?? "", /pass \(exit code TYPED IN, nothing observed\)/);
  assert.ok(relaxed.notes.some((n) => /evidence\.require_run is FALSE/.test(n) && n.includes("C2.a")), relaxed.notes.join(" | "));
  assert.ok(r.notes.some((n) => /typed-in exit codes refused \(evidence\.require_run\)/.test(n)));
});

test("G3 outside git (C9): min_runs counts only the agreeing runs at the end, not a failure before them", () => {
  const c = baseContract();
  c.claims[1].obligations[0].scope = "service";
  const cfg = lenient();
  cfg.calibration.min_runs = 2;
  const u = (/** @type {Record<string, unknown>[]} */ bs) => bs.map((b) => ({ ...b, rev: "unversioned" }));
  const failThenPass = decide(gateInput({ contract: signed(c), config: cfg, rev: "unversioned", bodies: u([...greenLedger().slice(0, 2), result("C2.a", "fail"), result("C2.a")]) }));
  assert.equal(failThenPass.decision, "reject");
  assert.match(ob(failThenPass, "C2.a")?.detail ?? "", /ran 1 time\(s\)/);
  const twoPasses = decide(gateInput({ contract: signed(c), config: cfg, rev: "unversioned", bodies: u([...greenLedger().slice(0, 2), result("C2.a", "fail"), result("C2.a"), result("C2.a")]) }));
  assert.equal(twoPasses.decision, "commit");
});

test("G6 (W-5): every setting is printed: changing any one of them from its default changes the settings line", async () => {
  const { readFileSync } = await import("node:fs");
  const { defaultConfig } = await import("../skills/test-harness/scripts/harness.mjs");
  const schema = JSON.parse(readFileSync(new URL("../skills/test-harness/schemas/config.schema.json", import.meta.url), "utf8"));
  const line = (/** @type {any} */ cfg) => decide(gateInput({ config: cfg })).notes.find((n) => n.startsWith("Gate settings:")) ?? "";
  const base = line(defaultConfig(false));
  /** @type {string[]} */
  const seen = [];
  /** @param {any} node @param {string[]} path */
  const leaves = (node, path) => {
    for (const [k, v] of Object.entries(node.properties ?? {})) {
      const here = [...path, k];
      if (k === "format" || k === "$schema") continue; // not settings: the format tag and an editor's schema pointer
      if (/** @type {any} */ (v).properties) { leaves(v, here); continue; }
      const cfg = defaultConfig(false);
      /** @type {any} */
      let at = cfg;
      for (const p of here.slice(0, -1)) at = at[p];
      const now = at[k];
      const sv = /** @type {any} */ (v);
      at[k] = k === "require_run" ? false : sv.enum ? sv.enum.find((/** @type {unknown} */ e) => e !== (now ?? sv.enum[0])) : sv.type === "boolean" ? !now : sv.type === "integer" ? now + 1 : sv.type === "number" ? 0.5 : k === "forbid" ? { lean4: ["native_decide"] } : k === "engines" ? { rocq: { forbid: ["Admitted"], exit_means_proved: true, bounded: false, subjects: ["model"], extensions: [".v"], checkers: ["coqc"] } } : k === "other_checkers" ? ["cvc5"] : { "claim-coverage": 2 };
      assert.notEqual(line(cfg), base, `changing config.${here.join(".")} must show in the report`);
      seen.push(here.join("."));
    }
  };
  leaves(schema, []);
  assert.ok(seen.length >= 11, seen.join(", "));
});

test("G6 (VA-16): a review weight for a lens no review at this revision uses is named, so a misspelt lens is seen", () => {
  const cfg = lenient(); cfg.review = { ...cfg.review, weights: { "self-asessment": 0 } };
  const r = decide(gateInput({ config: cfg, bodies: [...greenLedger(), { kind: "review", rev: REV, lens: "self-assessment", score: 0.9, confidence: 0.9, reviewer: "r" }] }));
  assert.ok(r.notes.some((n) => /review\.weights names self-asessment/.test(n) && /self-assessment/.test(n)), r.notes.join(" | "));
});

test("G5, G6 (W-7): a retired kept case stays in the report, with who retired it and why", async () => {
  const { renderGate } = await import("../skills/test-harness/scripts/lib/report.mjs");
  const keptBodies = [{ kind: "kept", key: "K1", title: "touching slots" }, { kind: "retire", key: "K1", reason: "feature removed", by: "Dana", via: "terminal" }];
  const r = decide(gateInput({ keptBodies }));
  assert.equal(r.decision, "commit");
  assert.deepEqual(r.kept_retired, [{ key: "K1", title: "touching slots", by: "Dana", reason: "feature removed" }]);
  const md = renderGate(r);
  assert.match(md, /retired: K1 touching slots \(by Dana: feature removed\)/);
  assert.ok(r.notes.some((n) => n.includes("K1") && n.includes("Dana") && n.includes("feature removed")));
});

test("G3 (X-6): one skipped case among passing ones fails its obligation (decision 2: any skip rejects)", () => {
  const mixed = result("C2.a", "skipped", { counts: { total: 3, pass: 2, fail: 0, error: 0, skipped: 1 }, cases: [{ name: "a", status: "pass" }, { name: "b", status: "pass" }, { name: "c", status: "skipped" }] });
  const r = decide(gateInput({ bodies: [...greenLedger().slice(0, 2), mixed] }));
  assert.equal(r.decision, "reject");
  assert.match(ob(r, "C2.a")?.detail ?? "", /skipped is not a pass \(0 failed, 0 errored, 1 skipped of 3\)/);
});

test("GD1, MU1, FF1, UC1, EC1 (C13): the rules that had no law, pinned", () => {
  // GD1: refusal over halt over reject over commit
  const c = baseContract();
  c.claims[1].hard_stop = true;
  const both = decide(gateInput({ contract: signed(c), refusals: ["ledger: broken"], bodies: [...greenLedger().slice(0, 2), result("C2.a", "fail")] }));
  assert.equal(both.decision, "invalid", "a refusal outranks a halt");
  assert.equal(decide(gateInput({ contract: signed(c), bodies: [...greenLedger().slice(0, 2), result("C2.a", "fail"), result("C1.a", "fail")] })).decision, "halt", "a halt outranks a reject");
  // MU1: the latest mutation run at this revision is the one counted; its scope is shown, not read
  const cfg = lenient();
  cfg.calibration.mutation.required = true;
  const full = { kind: "mutation", rev: REV, totals: { killed: 9, survived: 1, timeout: 0, no_coverage: 0 }, kills_by_target: {}, mutation_scope: "all" };
  const partial = { kind: "mutation", rev: REV, totals: { killed: 1, survived: 3, timeout: 0, no_coverage: 0 }, kills_by_target: {}, mutation_scope: "src/a.py" };
  assert.equal(decide(gateInput({ config: cfg, bodies: [...greenLedger(), partial, full] })).decision, "commit");
  assert.equal(decide(gateInput({ config: cfg, bodies: [...greenLedger(), full, partial] })).decision, "reject", "a later partial run replaces a full one");
  // FF1: a fail-first record counts from any revision of the code: it is about the old code (R4: for the contract
  // version and obligation it was made for, observed or attested; tests/attested.test.mjs holds the rest)
  const ff = strict();
  ff.review.required = false; ff.calibration.mutation.required = false; ff.reuse.require = "off";
  const ffs = ["C1.a", "C1.b", "C2.a"].map((target) => failFirst(target));
  assert.equal(decide(gateInput({ config: ff, bodies: [...greenLedger(), ...ffs] })).decision, "commit");
  // UC1: the latest uncited count per report source replaces the earlier one
  const req = lenient();
  req.evidence = { uncited_failures: "require" };
  const u = (/** @type {number} */ failed) => ({ kind: "uncited", rev: REV, source_key: "pytest:r.xml", total: 2, failed, names: [] });
  assert.equal(decide(gateInput({ config: req, bodies: [...greenLedger(), u(1), u(0)] })).decision, "commit");
  assert.equal(decide(gateInput({ config: req, bodies: [...greenLedger(), u(0), u(1)] })).decision, "reject");
  // EC1: evidence for an obligation that still exists counts across contract versions
  assert.equal(decide(gateInput({ bodies: greenLedger().map((b) => ({ ...b, contract_sha256: "f".repeat(64) })) })).decision, "commit");
});

test("G4 (C14): self-review is caught whatever the letter case or spacing of the name", () => {
  const bodies = [result("C1.a", "pass", { author: "Alice" }), result("C1.b", "pass", { seed: "1" }), result("C2.a"), { kind: "review", rev: REV, lens: "claim-coverage", score: 1, confidence: 1, reviewer: " alice " }];
  const r = decide(gateInput({ bodies }));
  assert.equal(r.decision, "reject");
  assert.ok(r.failures.some((f) => f.includes("reviewed checks they wrote")));
});

test("R-13: boundaries the mutants found: expiry days, product determinism, exactly one uncited or anonymous result, a negative weight", () => {
  // G3: a hole is open on its expiry date and fails the day after
  assert.equal(ob(decide(gateInput({ asOf: "2027-01-31" })), "C1.h")?.status, "hole");
  assert.equal(ob(decide(gateInput({ asOf: "2027-02-01" })), "C1.h")?.status, "fail");
  // Q1: a quarantine holds on its expiry date and fails the day after
  const q = [{ target: "C2.a", reason: "t", owner: "ana", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }];
  const flaky = [...greenLedger(), result("C2.a", "fail")];
  assert.equal(ob(decide(gateInput({ quarantine: q, bodies: flaky, asOf: "2026-12-31" })), "C2.a")?.status, "quarantined");
  assert.equal(ob(decide(gateInput({ quarantine: q, bodies: flaky, asOf: "2027-01-01" })), "C2.a")?.status, "fail");
  // G3 determinism holds for product checks as for service checks
  const c = baseContract();
  c.claims[1].obligations[0].scope = "product";
  const cfg = lenient();
  cfg.calibration.min_runs = 2;
  assert.equal(decide(gateInput({ contract: signed(c), config: cfg })).decision, "reject");
  // exactly one uncited failure under require; exactly one anonymous result under required review
  const req = lenient();
  req.evidence = { uncited_failures: "require" };
  assert.equal(decide(gateInput({ config: req, bodies: [...greenLedger(), { kind: "uncited", rev: REV, source_key: "s", total: 1, failed: 1, names: ["x"] }] })).decision, "reject");
  const rv = lenient();
  rv.review.required = true;
  const one = [result("C1.a", "pass", { author: "a1" }), result("C1.b", "pass", { seed: "1", author: "a1" }), result("C2.a"), { kind: "review", rev: REV, lens: "claim-coverage", score: 1, confidence: 1, reviewer: "r1" }];
  assert.ok(decide(gateInput({ config: rv, bodies: one })).failures.some((f) => f.includes("1 result(s) do not say who wrote")));
  // a negative weight is refused
  const w = lenient();
  w.review.weights = { "claim-coverage": -0.5 };
  assert.equal(decide(gateInput({ config: w, bodies: [...greenLedger(), { kind: "review", rev: REV, lens: "claim-coverage", score: 1, confidence: 1, reviewer: "r1" }] })).decision, "invalid");
});

test("G6, AT9 what only a person or a reviewer records is named as such when it is missing, with the committed file it comes from: judgement, review, fail-first, flake evidence (W-2)", () => {
  const c = baseContract();
  c.claims.push({ id: "C3", statement: "The page reads well.", obligations: [{ id: "C3.a", scope: "product", depth: "policy", judge: "Dana" }] });
  // CI's own run: C2.a failed once; the run in which it passed was recorded on a laptop and never reached this ledger
  const ci = greenLedger().slice(0, 2).map((b) => ({ ...b, recorded_in_ci: true, author: "agent" }));
  const g = decide(gateInput({ contract: signed(c), config: strict(), bodies: [...ci, result("C2.a", "fail", { recorded_in_ci: true })], quarantine: [{ target: "C2.a", reason: "r", owner: "o", expires: "2027-01-01", added: "2026-12-07", via: "terminal", cases: [""] }] }));
  assert.equal(g.decision, "reject");
  const why = g.failures.join("\n");
  for (const what of ["C3.a: no judgement", "review: 0 reviewer", "calibration: never seen failing", "C2.a: quarantined without evidence"]) {
    const line = g.failures.find((f) => f.startsWith(what)) ?? "";
    assert.match(line, /attested\.jsonl.*Records that travel/, `${what}: ${line}`);
  }
  assert.doesNotMatch(why, /commit/i, "nothing here suggests the gate could commit");
});

test("G5 (R-14): a kept case quarantined until today is still a kept case that is not running, on the expiry day itself", () => {
  const kept = [{ kind: "kept", key: "K1", title: "t" }];
  const flaky = [...greenLedger(), result("K1"), result("K1", "fail"), result("K1")];
  const q = [{ target: "K1", reason: "r", owner: "o", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }];
  const on = decide(gateInput({ keptBodies: kept, bodies: flaky, quarantine: q, asOf: "2026-12-31" }));
  assert.equal(on.decision, "reject");
  assert.match(JSON.stringify(on.kept), /quarantined until 2026-12-31/, "on its last day the quarantine still holds, so the kept case is named as not running");
});

test("FF1 (V3-3): a fail-first record made at the code being gated does not count: fail-first is evidence that the check fails on other code", () => {
  const cfg = lenient();
  cfg.calibration.fail_first = "require";
  const at = (/** @type {string} */ t, /** @type {string} */ base) => ({ ...failFirst(t), rev: base, base_rev: base });
  // the same three records, made on other code: they count
  const other = decide(gateInput({ config: cfg, bodies: [...greenLedger(), ...["C1.a", "C1.b", "C2.a"].map((t) => at(t, "c".repeat(40)))] }));
  assert.equal(other.decision, "commit", other.failures.join("\n"));
  // C1.a's made at REV, the code gated now: the command made it fail, not the code
  const here = decide(gateInput({ config: cfg, bodies: [...greenLedger(), at("C1.a", REV), ...["C1.b", "C2.a"].map((t) => at(t, "c".repeat(40)))] }));
  assert.equal(here.decision, "reject");
  assert.match(here.failures.join("\n"), /never seen failing: C1\.a/);
  // the same for one a person attested: the old code is other code
  const att = decide(gateInput({ config: cfg, bodies: [...greenLedger(), { ...at("C1.a", REV), how: "attested", by: "Ana" }, ...["C1.b", "C2.a"].map((t) => at(t, "c".repeat(40)))] }));
  assert.match(att.failures.join("\n"), /never seen failing: C1\.a/);
});
