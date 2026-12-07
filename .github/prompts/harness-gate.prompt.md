---
agent: 'agent'
description: 'Run the tests, record the results, and report the gate decision with everything it did not establish'
---

Run the gate for this repository, following the test-harness skill. Use `node <skill-folder>/scripts/harness.mjs` as `harness`.

1. Run the project's own test command so that it writes JUnit XML (pytest `--junitxml`, Maven `target/surefire-reports`,
   Gradle `build/test-results/test`). Use a fixed seed for generated tests.
2. Record the results, failures included: `harness record --format junit --file <report or directory> --seed <seed> --author <who wrote the checks>`.
3. Run `harness gate`.
4. Report, in this order and numbered: the decision; each failure with its reason; open holes and quarantines with
   owner and date; the "What this gate did not establish" list. Quote `.harness/GATE.md`.

Do not edit the contract, the config, the ledger or the kept cases to change the outcome. If the gate is invalid
because the contract is unsigned or changed, say so and stop.
