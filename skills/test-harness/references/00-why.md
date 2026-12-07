# Why this exists: engineer away the slop

Writing software has become nearly free. Verifying it, and understanding it, has not. An agent can produce a
change, and a hundred tests for it, in minutes; whether any of it is right is still as expensive to know as it
ever was. Code and tests that look like work and carry no evidence have a name: slop. The engineer's job now is to
engineer it away.

That framing is Geoffrey Huntley's, in "engineer away the slop" (July 2026, https://ghuntley.com/slop/). This
harness is one way to act on it. The table says what each idea becomes here.

| The idea | What the harness does about it |
|---|---|
| Creation is cheap; verification is the scarce thing. | Nothing counts as done until there is recorded evidence for a stated claim, tied to the exact code. Only `harness gate` says pass. |
| Engineers treat failure as unacceptable. | The gate fails closed. Zero tests, skips, timeouts, stale results and unreadable reports are not passes. A gap is a signed hole with an owner and a date, never a silence. |
| Review is breaking down under the volume of change. | A person reads and signs the *contract*: a page of claims, not ten thousand lines. Machines hold the rest. An adversarial reviewer who did not write the checks scores them (`core/adversarial-review`), and the gate rejects self-review. |
| Deterministic testing is going mainstream. | Seeds are required for generated checks. A check that both passed and failed on the same code is a recorded flake, not an opinion. `calibration.min_runs` asks service and product checks to agree with themselves twice. Deterministic simulation is a pattern in the pack (`core/deterministic-simulation`). |
| Formal verification is going mainstream. | `proven` is an ordinary column of the map, next to `example` and `generated`. The statement is locked by the signature, the proof must contain it, and assumptions that skip the work are looked for (`06-proof-lanes.md`). |
| Few people know these techniques. | The knowledge goes into packs once: which relation fits, how to generate valid inputs, what to plant, how to state a proof. A colleague cites `core/symmetry`; they do not need to have invented it (`08-reuse-and-packs.md`). |
| Language analyzers belong in pre-commit hooks. | `static` is a scope. `assets/pre-commit-config.yaml` runs the analyzers and `harness check` before each commit, and the same analyzers are obligations the gate holds (`core/static-analyzers-pre-commit`). |
| Old codebases are about to receive a flood of change. | Start lenient and tighten one setting at a time; the report prints what each setting lets through. Every confirmed bug becomes a kept case. The map shows where a codebase is thin before the flood arrives. |

## What slop looks like in tests

1. A test with no assertion, or one that only checks nothing was thrown.
2. An expected value computed by the code under test, or pasted from its output.
3. Assertions on mocks the test set up itself.
4. A snapshot nobody approved.
5. Green results nobody can replay: no seed, no revision, no report.
6. A failing test relabelled "flaky" and retried until it passed.
7. A proof of a weaker statement, or one resting on `sorry`.
8. Coverage that went up while a planted bug changes nothing.

Each has a rule in `SKILL.md` and a refusal in the gate. `core/slop-tests` is the short version to hand to a colleague.

## The working rules that follow

1. Claims before code. If you cannot say what must be true, you cannot check it.
2. Evidence before "done". Say what was run, against what, and what was not run.
3. Prefer a few claims held deeply to many tests held by nothing.
4. Make checks deterministic: inject the clock, the dice and the scheduler.
5. Let someone else try to break it.
6. When you learn something, capture it, so the next person starts ahead.
