// @ts-check
// Local laws of the export element: TN1-TN3. The export was also run by hand through the tnh binary (see docs/ONTOLOGY.md, HOLE-TNH).
import { test } from "node:test";
import assert from "node:assert/strict";
import { decide } from "../skills/test-harness/scripts/lib/gate.mjs";
import { exportTnh } from "../skills/test-harness/scripts/lib/tnh.mjs";
import { REV, baseContract, gateInput, greenLedger, result } from "./helpers.mjs";

const review = (/** @type {string} */ lens, score = 0.9, confidence = 0.8) => ({ kind: "review", rev: REV, lens, score, confidence, reviewer: "reviewer-1" });
/** @param {Array<Record<string, unknown>>} bodies @param {Array<Record<string, unknown>>} [keptBodies] */
function exported(bodies, keptBodies = []) {
  const input = gateInput({ bodies, keptBodies });
  const report = decide(input);
  return { report, x: exportTnh({ contract: input.contract, report, ledger: input.ledger, hardStop: new Set(), before: 1, tau: 0.75 }) };
}

test("TN1: every gated obligation and kept case is one critical lens; every review lens is one soft lens", () => {
  const { report, x } = exported([...greenLedger(), result("K1"), review("claim-coverage"), review("oracle-honesty", 0.7, 0.5)], [{ kind: "kept", key: "K1", title: "t" }]);
  assert.equal(report.decision, "commit");
  assert.ok(x.ok);
  if (!x.ok) return;
  for (const id of ["C1.a", "C1.b", "C2.a", "K1"]) {
    assert.ok(x.lensYaml.includes(`id: "${id}"`), id);
    assert.equal(/** @type {any} */ (x.bundle).critical[id].exit_code, 0);
  }
  assert.deepEqual(Object.keys(/** @type {any} */ (x.bundle).soft).sort(), ["claim-coverage", "oracle-honesty"]);
  assert.deepEqual(/** @type {any} */ (x.bundle).progress, { kind: "cost", before: 1, after: 0 });
});

test("TN1: a failing obligation is exported with a non-zero exit code", () => {
  const { report, x } = exported([result("C1.a", "fail"), result("C1.b", "pass", { seed: "1" }), result("C2.a"), review("claim-coverage")]);
  assert.equal(report.decision, "reject");
  assert.ok(x.ok);
  if (x.ok) assert.notEqual(/** @type {any} */ (x.bundle).critical["C1.a"].exit_code, 0);
});

test("TN2: no review, or an invalid gate, is not exported", () => {
  assert.equal(exported(greenLedger()).x.ok, false, "tnh needs at least one soft lens");
  const input = gateInput({ contract: baseContract(), bodies: [...greenLedger(), review("claim-coverage")] });
  const report = decide(input);
  assert.equal(report.decision, "invalid");
  assert.equal(exportTnh({ contract: input.contract, report, ledger: input.ledger, hardStop: new Set(), before: 0, tau: 0.75 }).ok, false);
});

test("TN3: a hole is listed as not mapped and is never exported as a passing lens", () => {
  const { x } = exported([...greenLedger(), review("claim-coverage")]);
  assert.ok(x.ok);
  if (!x.ok) return;
  assert.ok(x.unmapped.some((u) => u.startsWith("C1.h")));
  assert.equal(x.lensYaml.includes('id: "C1.h"'), false);
  assert.equal("C1.h" in /** @type {any} */ (x.bundle).critical, false);
});
