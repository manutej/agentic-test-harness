## Testing with the test harness

This repository gates changes on recorded evidence. The rules for any agent working here:

1. Claims live in `.harness/contract.json`. A person signs it. Do not edit a signed contract to make a gate pass;
   if a claim is wrong, say so and stop.
2. Name each test for the obligation it checks: `test_C1_a__...` (Python), `C1_a__...` (Java) or `[C1.a] ...`.
3. Before writing a new property, generator or recipe, run `harness reuse search <words>` and cite what you use.
4. After running tests, record them: `harness record --format junit --file <report or directory> --seed <seed> --author <who wrote the checks>`.
   Never edit `.harness/ledger.jsonl`, `.harness/kept.jsonl`, `.harness/lock.json` or `.harness/quarantine.json` by hand.
   Signing, retiring a kept case, quarantining and retracting are a person's acts.
5. Only `harness gate` decides. Report its decision, its failures and its "did not establish" list as printed.
6. Expected values come from the contract, not from output you observed. Zero tests, skips and timeouts are not passes.
   A test that cannot fail is slop: delete it or make it able to fail.
7. A confirmed bug becomes a kept case (`harness keep add`). Something reusable becomes a pack item (`harness capture`).

`harness` = `node .github/skills/test-harness/scripts/harness.mjs` (or the same path under `.claude/skills/` or
`.agents/skills/`). Full instructions: the `test-harness` skill's `SKILL.md`.
