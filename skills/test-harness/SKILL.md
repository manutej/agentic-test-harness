---
name: test-harness
description: Plans, writes and gates tests as recorded evidence for claims. Use when asked to test a feature or user story, add unit, integration, end-to-end, regression, backend/API, UI (Selenium, Playwright), property-based or formal-verification (Lean 4, Verus, Dafny, SMT) or bounded (Kani, TLA+, Bend) checks, decide whether a change is safe to merge, explain the testing pyramid or which layer a test belongs to, triage a failing or flaky test, measure mutation score, or reuse shared test patterns. Built for Java (JUnit 5, jqwik, PIT) and Python (pytest, Hypothesis); any runner that writes JUnit XML works.
license: MIT
compatibility: Needs Node.js 18 or later to run the bundled CLI. No install, no network access, no model calls.
metadata:
  version: "0.2.0"
  homepage: https://github.com/manutej/agentic-test-harness
---

# Test harness

Writing code is cheap now. Verifying it is the work. You write claims, checks, proofs and planted bugs; test tools
run them; one small CLI records what the tools printed and decides. **Never tell the user something passes unless
`harness gate` printed it.** Why: `references/00-why.md`.

```
harness = node <this-skill-folder>/scripts/harness.mjs      # Node 18+, no install, no network, calls no model
```

Run `harness help` once. Commands find the project from any folder inside it, or take `--root <repo>`.

## The picture: one grid, two rails

A *claim* is one sentence that could be shown false. Each claim gets *obligations*. An obligation says **where** the
claim is checked and **how strongly**.

| Where (scope) | What runs | You may know it as |
|---|---|---|
| `static` | nothing: types, lints, scans | static analysis |
| `logic` | one function or module, in-process | unit test |
| `service` | one deployable with its real database, queue, API | backend, API, integration, contract test |
| `product` | the whole system through the user interface | UI, UX, end-to-end test |

| How strongly (depth) | Evidence | You may know it as |
|---|---|---|
| `hole` | none: a signed gap with a reason, an owner and an expiry date | "not tested yet" |
| `policy` | a named person judged it | exploratory testing, review |
| `example` | one input, one expected result | example test |
| `generated` | a rule checked on many generated inputs, seed recorded | property-based, metamorphic, fuzz |
| `proven` | a checker accepted the rule for a named subject: for all inputs, or within stated bounds (Kani, TLA+, Bend) | formal verification, or a bounded exhaustive check |

Two rails run beside every cell:

1. **Kept** (regression): every confirmed failure becomes a kept case `K<n>` and must pass on every later change.
2. **Calibration**: the checks must be able to fail. A new check fails before the change (fail-first), or kills a
   planted bug (mutation).

The testing pyramid is this grid seen from the front: many `logic` checks, fewer `service`, fewest `product`.
Depth is the axis the pyramid leaves out. `harness guide <word>` explains a word in plain language (`unit`,
`regression`, `flaky`, `seed`, `generated` ...); the rest are in `references/glossary.md`.

## The loop

1. **Frame.** Read the story. `harness init` if `.harness/` is missing. Write the story and its claims in
   `.harness/contract.json`: one claim per promise, each with obligations. `harness check` until it is valid, then
   `harness map` and read the "Worth a look" list. Format and examples: `references/02-the-run.md`.
2. **Search before you write.** `harness reuse search <words>` for a pattern, relation, generator or recipe that
   already exists. Cite it in the obligation as `"uses": "<pack>/<item>"`, or say `"novel": "<why nothing fit>"`.
3. **Stop for a person.** A person reads the contract and runs `harness sign --by "<name>"`. You do not sign and you
   do not look for a way around it. After signing, any edit to a claim, obligation, hole date or proof statement
   voids the signature.
4. **Write the checks.** Name each test for the obligation it holds: `test_C1_b__overlap_is_symmetric` (Python),
   `C1_b__overlapIsSymmetric` (Java), `TestC1_b__OverlapIsSymmetric` (Go), `testC1_b__overlapIsSymmetric` (PHPUnit),
   or `[C1.b] overlap is symmetric` where the runner reports free text (JavaScript: `references/12-javascript.md`).
   A `describe` or parent test whose title starts with `[C1.b]` cites it for the tests inside it.
   Right before the id comes exactly `Test` or `test`, or an underscore: `UnitTestC1_b__` cites nothing
   (`UnitTest_C1_b__` does).
   Expected values come from the contract, never from output you just observed. Make checks deterministic: inject
   the clock, the random source and the scheduler.
   Python: `references/04-python.md`. Java: `references/05-java.md`. Browser and API: `references/07-ui-and-service.md`.
   Proofs: `references/06-proof-lanes.md`.
5. **Run and record.** Run the team's own test command into an empty report folder, then
   `harness record --format junit --file <report or folder> --seed <seed> --author <who wrote the checks>`.
   Record failures too. Record all reports of one run in one command.
6. **Calibrate.** Show the checks can fail: a fail-first run for new checks (`harness run --fail-first` on the old
   code, so the harness sees it fail) or a mutation
   report (`--format mutation-pit` for PIT, `mutation-elements` for Stryker, `mutation-summary` for anything else).
7. **Review, by someone else.** A different agent or person, started fresh, scores the work with the review lenses
   (`harness reuse search review --kind rubric`) and records `harness record --format review ...`. A reviewer who
   wrote the checks does not count.
8. **Lock, by a person.** Every record of `.harness/attested.jsonl` (your review, your fail-first run, a person's
   judgement, waiver, retraction or quarantine) and a retired kept case count only after a person runs
   `harness lock` in a terminal, reads every change it lists, types how many there are, and commits `lock.json`.
   No other command moves the lock. Do not run `harness lock` yourself, even when you have a terminal: tell the
   person what is waiting. Before `.harness/` is first committed, the person locks once anyway: CI's
   `harness lock --check` refuses to run without a lock.
9. **Gate.** `harness gate`. Exit 0 commit, 2 reject, 3 invalid input, 5 halt. Read `.harness/GATE.md` and report
   its decision, its failures and its "did not establish" list to the user, in that order.
10. **Capture.** When a failure is confirmed, `harness keep add`. When you wrote something another story could
   reuse, or learned something the hard way, `harness capture ...` so the next person finds it at step 2.
   Then `harness index`. Details: `references/08-reuse-and-packs.md`.
   Commit `.harness/attested.jsonl` and `lock.json` with the code: reviews, fail-first records, a person's
   judgements, waivers and the flake evidence of quarantines are written there, and CI's gate reads them from it
   (`references/09-ci-and-agents.md`).

## Rules that are easy to break

1. A red gate is information. Fix the code or the check. Never weaken the contract, delete a kept case, or loosen
   `.harness/config.json` to turn it green; if a setting is wrong for this codebase, say so and let a person change it.
2. Zero tests, skipped tests, timeouts and crashes are not passes. A test that cannot fail is not a test.
3. "Flaky" is a recorded fact: the same check passing and failing on the same code. Only a person may quarantine
   it, with an owner and an expiry. A quarantine sets aside the cases that were seen flaky, not the obligation: any
   other case of it that fails still fails the gate, and it is not a run: with nothing recorded at the current code,
   or only the set-aside cases, the obligation fails. It stays listed as open and fails the gate when the date passes.
4. A golden file, snapshot or baseline detects change, not correctness. It needs a person's approval (`approved_by`).
5. Repairing a broken locator may change locators and waits only. Assertions stay byte-identical.
6. A proof is about the statement in the contract, written by a person. If the proof needs `sorry`, `assume` or a
   new axiom, the obligation has failed. Say so.
7. The author of a check does not review it, plant its mutants, or approve its goldens. Roles: `references/03-roles.md`.
8. Signing, retiring a kept case, judging a policy obligation, quarantining and retracting a record are a person's
   acts. The CLI refuses them without a terminal. Do not use the test switch to get past that.
9. Never edit `.harness/ledger.jsonl`, `kept.jsonl`, `attested.jsonl`, `lock.json` or `quarantine.json` by hand,
   and put nothing else in `.harness/`.
10. When a claim cannot be decided from the story, stop and ask. Add it as a claim with `"status": "candidate"`; do
    not guess an expected value.

## What to read when

| You need | Read |
|---|---|
| Why the harness works this way | `references/00-why.md` |
| Every layer, what a pass means and what it cannot see | `references/01-layers.md` |
| The contract format and each command with an example | `references/02-the-run.md` |
| Who may edit what; planner, author, prover, breaker, reviewer | `references/03-roles.md` |
| pytest, Hypothesis, mutmut, Selenium for Python | `references/04-python.md` |
| JUnit 5, jqwik, PIT, Selenium, REST Assured | `references/05-java.md` |
| node:test, jest, vitest, mocha, Playwright: reports, citing, todo and retries | `references/12-javascript.md` |
| Lean 4, Verus, Bend and the other proof lanes | `references/06-proof-lanes.md` |
| User stories to browser checks; form and API field checks | `references/07-ui-and-service.md` |
| Packs: reuse, capture, share across repositories | `references/08-reuse-and-packs.md` |
| CI, GitHub Copilot, Claude, other agents, pre-commit hooks | `references/09-ci-and-agents.md` |
| What this harness cannot guarantee | `references/10-limits.md` |
| A codebase with no tests at all: where to begin | `references/11-starting-from-zero.md` |
| A word you do not know | `references/glossary.md` |

## Reporting to the user

Lead with the decision. Then list, numbered and one per line: what failed and why; what is open (holes,
quarantines) with owner and date; what the gate did not establish. Quote `GATE.md`; do not paraphrase a failure
into a success. If you did not run something, say that you did not run it.
