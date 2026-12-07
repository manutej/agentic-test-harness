---
name: test-harness
description: Plans, writes and gates tests as recorded evidence for claims. Use when asked to test a feature or user story, add regression, backend/API, UI (Selenium, Playwright), property-based or formal-verification (Lean 4, Verus, Bend) checks, decide whether a change is safe to merge, explain the testing pyramid or which layer a test belongs to, triage a failing or flaky test, measure mutation score, or reuse shared test patterns. Built for Java (JUnit 5, jqwik, PIT) and Python (pytest, Hypothesis); any runner that writes JUnit XML works.
license: MIT
---

# Test harness

You write claims, checks, proofs and planted bugs. Test tools run them. One small CLI records what the tools
printed and decides. **Never tell the user something passes unless `harness gate` printed it.**

```
harness = node <this-skill-folder>/scripts/harness.mjs      # Node 18+, no install, no network, calls no model
```

Run `harness help` once. Every command accepts `--root <repo>`.

## The picture: one solid, two rails

A *claim* is one sentence that could be shown false. Each claim gets *obligations*. An obligation says **where** the
claim is checked and **how strongly**.

| Where (scope) | What runs | Classic name |
|---|---|---|
| `static` | nothing: types, lints, scans | static analysis |
| `logic` | one function or module, in-process | unit |
| `service` | one deployable with its real database, queue, API | backend, API, integration, contract |
| `product` | the whole system through the user interface | UI, UX, end-to-end |

| How strongly (depth) | Evidence | Classic name |
|---|---|---|
| `hole` | none: a signed gap with a reason, an owner and an expiry date | "not tested yet" |
| `policy` | a named person judged it | exploratory, review |
| `example` | one input, one expected result | example test |
| `generated` | a rule checked on many generated inputs, seed recorded | property-based, metamorphic, fuzz |
| `proven` | a checker verified the rule for all inputs of a named subject | formal verification |

Two rails run alongside every cell:

1. **Kept** (regression): every confirmed failure becomes a kept case `K<n>` and must pass on every later change.
2. **Calibration**: a new check must fail before the change (fail-first), and planted bugs must be caught (mutation).

The testing pyramid is this solid seen from the front: many `logic` checks, fewer `service`, fewest `product`.
Depth is the axis the pyramid leaves out. `harness guide <word>` defines any term in plain language.

## The loop

1. **Frame.** Read the story. `harness init` if `.harness/` is missing. Write the story and its claims in
   `.harness/contract.json`: one claim per promise, each with obligations. `harness check` until it is valid, then
   `harness map` and read the "Worth a look" list. Details: `references/02-the-run.md`.
2. **Search before you write.** `harness reuse search <words>` for a pattern, relation, generator or recipe that
   already exists. Cite it in the obligation as `"uses": "<pack>/<item>"`, or say `"novel": "<why nothing fit>"`.
3. **Stop for a person.** A person reads the contract and runs `harness sign --by "<name>"`. You do not sign and you
   do not ask for a way around it. After signing, any edit to a claim, obligation, hole date or proof statement
   voids the signature.
4. **Write the checks.** Name each test after the obligation it holds: `test_C1_b__overlap_is_symmetric` (Python),
   `C1_b__overlapIsSymmetric` (Java), or `[C1.b] overlap is symmetric` where the runner reports free text.
   Expected values come from the contract, never from output you just observed.
   Python: `references/04-python.md`. Java: `references/05-java.md`. Browser and API: `references/07-ui-and-service.md`.
   Proofs: `references/06-proof-lanes.md`.
5. **Run and record.** Run the team's own test command, then
   `harness record --format junit --file <report or directory> --seed <seed>`. Record failures too. Never edit
   `.harness/ledger.jsonl` or `kept.jsonl`.
6. **Calibrate.** Show the suite can fail: record a fail-first run for new checks and a mutation run
   (`--format mutation-pit` for PIT, `mutation-elements` for Stryker, `mutation-summary` for anything else).
7. **Review, by someone else.** A different agent or person scores the work with the review lenses
   (`harness reuse search review`) and records `harness record --format review ...`. A reviewer who wrote the
   checks does not count.
8. **Gate.** `harness gate`. Exit 0 commit, 2 reject, 3 invalid input, 5 halt. Read `.harness/GATE.md` and report
   its decision, its failures and its "did not establish" list to the user, in that order.
9. **Capture.** When a failure is confirmed, `harness keep add`. When you wrote something another story could
   reuse, or learned something the hard way, `harness capture ...` so the next person finds it with step 2.
   Then `harness index`. Details: `references/08-reuse-and-packs.md`.

## Rules that are easy to break

1. A red gate is information. Fix the code or the check; never weaken the contract, delete a kept case, or loosen
   `.harness/config.json` to turn it green. Those edits are visible and make the gate invalid or louder.
2. Zero tests, skipped tests, timeouts and crashes are not passes.
3. "Flaky" is a recorded fact: the same check passing and failing at one revision. Only then may it be quarantined,
   with an owner and an expiry date. It stays listed as open and fails the gate when the date passes.
4. A golden file, snapshot or baseline detects change, not correctness. It needs a person's approval (`approved_by`).
5. Repairing a broken locator may change locators and waits only. Assertions stay byte-identical.
6. A proof is about the statement in the contract, written by a person. If the proof needs `sorry`, `assume` or a
   new axiom, the obligation is a hole. Say so.
7. The author of a check does not review it, plant its mutants, or approve its goldens. Roles: `references/03-roles.md`.
8. When a claim cannot be decided from the story, stop and ask. Add it as a claim with `"status": "candidate"`; do
   not guess an expected value.

## What to read when

| You need | Read |
|---|---|
| Every layer, what a pass means and what it cannot see | `references/01-layers.md` |
| The contract format and each command with an example | `references/02-the-run.md` |
| Who may edit what; planner, author, prover, breaker, reviewer | `references/03-roles.md` |
| pytest, Hypothesis, mutmut, Selenium for Python | `references/04-python.md` |
| JUnit 5, jqwik, PIT, Selenium, REST Assured | `references/05-java.md` |
| Lean 4, Verus, Bend and the other proof lanes | `references/06-proof-lanes.md` |
| User stories to browser checks; form and API field checks | `references/07-ui-and-service.md` |
| Packs: reuse, capture, share across repositories | `references/08-reuse-and-packs.md` |
| CI, GitHub Copilot, Claude, other agents | `references/09-ci-and-agents.md` |
| What this harness cannot guarantee | `references/10-limits.md` |
| A word you do not know | `references/glossary.md` or `harness guide <word>` |

## Reporting to the user

Lead with the decision. Then list, numbered and one per line: what failed and why; what is open (holes,
quarantines) with owner and date; what the gate did not establish. Quote `GATE.md`; do not paraphrase a failure
into a success. If you did not run something, say that you did not run it.
