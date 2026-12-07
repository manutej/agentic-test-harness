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
 * @param {{ contract: Contract, report: Report, ledger: ChainRecord[], hardStop: Set<string>, before: number, tau: number }} a
 * @returns {{ ok: true, lensYaml: string, bundle: Record<string, unknown>, unmapped: string[] } | { ok: false, message: string }}
 */
export function exportTnh(a) {
  const { contract, report, ledger } = a;
  if (report.decision === "invalid") return { ok: false, message: "the gate refused these inputs; fix the refusals before exporting" };
  const reviews = ledger.filter((r) => r.kind === "review" && r.rev === report.rev);
  if (reviews.length === 0) return { ok: false, message: "tnh needs at least one soft lens: record an independent review first (`harness record --format review ...`)" };
  /** @type {string[]} */
  const unmapped = [];
  const crit = report.obligations.filter((o) => o.depth !== "hole" && o.status !== "quarantined");
  for (const o of report.obligations) if (o.depth === "hole" || o.status === "quarantined") unmapped.push(`${o.id}: ${o.status === "quarantined" ? "quarantined" : "hole"} — tnh has no lens for an open gap; it stays visible in GATE.md only`);
  const after = report.obligations.filter((o) => o.status === "fail").length + report.kept.filter((k) => k.status === "fail").length;
  if (!(a.before > after)) unmapped.push(`progress: before=${a.before}, after=${after}. tnh commits only on positive progress (fewer failing obligations than before).`);

  /** @type {Map<string, { score: number, confidence: number, diagnosis: string }>} */
  const soft = new Map();
  for (const r of reviews) soft.set(String(r.lens), { score: Number(r.score), confidence: Number(r.confidence), diagnosis: String(r.note ?? "") });

  const L = [];
  L.push(`meta: { domain: ${y("agentic-test-harness: " + contract.story.title)}, languages: [], soft_hard_balance: 0.3 }`, "critical:");
  for (const o of crit) {
    L.push(`  - id: ${y(o.id)}`, `    tool: { cmd: ${y("recorded: " + o.scope + "/" + o.depth + " evidence for " + o.id)}, pass_when: "exit_code == 0", kind: "read_ctx" }`, `    on_fail: { action: ${a.hardStop.has(o.id) ? "hard_stop" : "reject_proposal"}, surface: ${y("see .harness/GATE.md")} }`);
  }
  for (const k of report.kept) {
    L.push(`  - id: ${y(k.key)}`, `    tool: { cmd: ${y("recorded: kept case " + k.key)}, pass_when: "exit_code == 0", kind: "read_ctx" }`, `    on_fail: { action: reject_proposal, surface: ${y("kept case regressed")} }`);
  }
  L.push("soft:");
  for (const lens of [...soft.keys()].sort()) L.push(`  - { id: ${y(lens)}, weight: 1.0, tolerance: 0.15, judge_ref: ${y("independent review lens: " + lens)} }`);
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
  const critical = {};
  for (const o of crit) critical[o.id] = { exit_code: o.status === "pass" ? 0 : 1, stdout: o.detail };
  for (const k of report.kept) critical[k.key] = { exit_code: k.status === "pass" ? 0 : 1, stdout: k.detail };
  const bundle = {
    task: contract.story.title,
    proposal_id: report.rev,
    critical,
    soft: Object.fromEntries([...soft.entries()].sort(([x], [z]) => (x < z ? -1 : 1))),
    progress: { kind: "cost", before: a.before, after },
    actions: [],
    tailor_distances: [],
    meta: { eta: [], epsilon: [] },
  };
  return { ok: true, lensYaml: L.join("\n") + "\n", bundle, unmapped };
}
