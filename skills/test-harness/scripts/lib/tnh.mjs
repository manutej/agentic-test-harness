// @ts-check
/**
 * Export to tnh (github.com/manutej/triple-noether-harness), the deterministic commit decider.
 * This harness's own gate is the critical conjunction. tnh adds soft lenses with tolerances, a progress signal,
 * an escape policy and a provenance chain. The export maps: every gated obligation and kept case -> one recorded
 * critical lens; every review lens -> one soft lens. What cannot be mapped is listed, never guessed.
 */

/** @typedef {import("./gate.mjs").Report} Report */
/** @typedef {import("./types.mjs").Contract} Contract */
/** @typedef {import("./chain.mjs").ChainRecord} ChainRecord */

/**
 * A YAML scalar that every YAML 1.2 parser reads back as the same string.
 * @param {string} s
 * @returns {string}
 */
function y(s) {
  return JSON.stringify(s);
}

/**
 * TN1 every gated obligation and kept case is one critical lens · TN2 an invalid gate or one with no review is not exported ·
 * TN3 holes and quarantines are listed, never exported as passing · TN4 the export is never greener than the gate:
 * a critical lens `harness_gate` carries the gate's own decision, so calibration, review, reuse and expired holes all count.
 * @param {{ contract: Contract, report: Report, ledger: ChainRecord[], hardStop: Set<string>, before: number, tau: number, weights?: Record<string, number> }} a
 * @returns {{ ok: true, lensYaml: string, bundle: Record<string, unknown>, unmapped: string[] } | { ok: false, message: string }}
 */
export function exportTnh(a) {
  const { contract, report, ledger } = a;
  if (report.decision === "invalid") return { ok: false, message: "the gate refused these inputs; fix the refusals before exporting" };
  if (!Number.isInteger(a.before) || a.before < 0) return { ok: false, message: "--before must be a whole number, 0 or more: the count of failing obligations before this change" };
  const reviews = ledger.filter((r) => r.kind === "review" && r.rev === report.rev);
  if (reviews.length === 0) return { ok: false, message: "tnh needs at least one soft lens: record an independent review first (`harness record --format review ...`)" };
  /** @type {string[]} */
  const unmapped = [];
  // an open hole or a quarantine has no lens; an EXPIRED hole is a failure and is exported as one
  const open = (/** @type {Report["obligations"][number]} */ o) => o.status === "hole" || o.status === "quarantined";
  const crit = report.obligations.filter((o) => !open(o));
  for (const o of report.obligations) if (open(o)) unmapped.push(`${o.id}: ${o.status} — tnh has no lens for an open gap; it stays visible in GATE.md only`);
  const after = report.obligations.filter((o) => o.status === "fail").length + report.kept.filter((k) => k.status === "fail").length;
  if (!(a.before > after)) unmapped.push(`progress: before=${a.before}, after=${after}. tnh commits only on positive progress (fewer failing obligations than before).`);

  // One soft entry per lens, combined the way the gate combines reviews: a confidence-weighted mean.
  // Confidences are summed per lens and scaled by one common factor, so tnh's weighted mean equals the gate's.
  /** @type {Map<string, { cs: number, c: number, notes: string[] }>} */
  const acc = new Map();
  for (const r of reviews) {
    const e = acc.get(String(r.lens)) ?? { cs: 0, c: 0, notes: [] };
    e.cs += Number(r.confidence) * Number(r.score);
    e.c += Number(r.confidence);
    if (r.note) e.notes.push(String(r.note));
    acc.set(String(r.lens), e);
  }
  const scale = Math.max(1, ...[...acc.values()].map((e) => e.c));
  const lenses = [...acc.keys()].sort();
  /** @type {Record<string, { score: number, confidence: number, diagnosis: string }>} */
  const soft = {};
  for (const lens of lenses) { const e = /** @type {{ cs: number, c: number, notes: string[] }} */ (acc.get(lens)); soft[lens] = { score: e.c > 0 ? e.cs / e.c : 0, confidence: e.c / scale, diagnosis: e.notes.join(" | ") }; }

  const L = [];
  L.push(`meta: { domain: ${y("agentic-test-harness: " + contract.story.title)}, languages: [], soft_hard_balance: 0.3 }`, "critical:");
  L.push(`  - id: "harness_gate"`, `    tool: { cmd: "harness gate", pass_when: "exit_code == 0", kind: "read_ctx" }`, `    on_fail: { action: ${report.decision === "halt" ? "hard_stop" : "reject_proposal"}, surface: ${y("see .harness/GATE.md")} }`);
  for (const o of crit) {
    L.push(`  - id: ${y(o.id)}`, `    tool: { cmd: ${y("recorded: " + o.scope + "/" + o.depth + " evidence for " + o.id)}, pass_when: "exit_code == 0", kind: "read_ctx" }`, `    on_fail: { action: ${a.hardStop.has(o.id) ? "hard_stop" : "reject_proposal"}, surface: ${y("see .harness/GATE.md")} }`);
  }
  for (const k of report.kept) {
    L.push(`  - id: ${y(k.key)}`, `    tool: { cmd: ${y("recorded: kept case " + k.key)}, pass_when: "exit_code == 0", kind: "read_ctx" }`, `    on_fail: { action: reject_proposal, surface: ${y("kept case regressed")} }`);
  }
  L.push("soft:");
  for (const lens of lenses) {
    const w = a.weights?.[lens] ?? 1;
    L.push(`  - { id: ${y(lens)}, weight: ${Number.isInteger(w) ? w.toFixed(1) : String(w)}, tolerance: 0.15, judge_ref: ${y("independent review lens: " + lens)} }`);
  }
  L.push(
    "product:", "  critical: { combine: logical_and }", "  soft: { combine: weighted_confidence_mean }", "  unit: { score: 1.0, confidence: 1.0 }",
    `thresholds: { tau: ${a.tau}, m_bounds: { lower_reject_rate: 0.05, upper_reject_rate: 0.85 } }`,
    "inner_budget: 3", "budget_saturation_action: commit_best_or_reflect",
    'progress_proxy: { signal: "failing-obligations-count", positive_when: "delta < 0" }',
    "escape:", "  allowed: true", '  guards: ["all critical lenses currently pass", "progress_proxy is positive", "hard-stop lenses untouched"]',
    "  effect: { tolerance_bump: 0.15, ttl_commits: 2, ttl_cycles: 4 }", "  logging: { required: true, record: [lens, why, evidence, expiry] }",
    "zero_retrain: { enforce: true, forbidden: [fine_tune, lora, gradient_update, weight_write, rlhf, dpo] }",
  );

  /** @type {Record<string, { exit_code: number, stdout: string }>} */
  const critical = { harness_gate: { exit_code: report.decision === "commit" ? 0 : 1, stdout: report.decision === "commit" ? "commit" : `${report.decision}: ${report.failures.join(" | ")}` } };
  for (const o of crit) critical[o.id] = { exit_code: o.status === "pass" ? 0 : 1, stdout: o.detail };
  for (const k of report.kept) critical[k.key] = { exit_code: k.status === "pass" ? 0 : 1, stdout: k.detail };
  const bundle = { task: contract.story.title, proposal_id: report.rev, critical, soft, progress: { kind: "cost", before: a.before, after }, actions: [], tailor_distances: [], meta: { eta: [], epsilon: [] } };
  return { ok: true, lensYaml: L.join("\n") + "\n", bundle, unmapped };
}
