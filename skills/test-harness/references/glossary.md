# Glossary

| Word | Meaning |
|---|---|
| **Claim** | One sentence that could be shown false. "No two confirmed bookings of one room overlap." |
| **Obligation** | One place and strength at which a claim is checked: `C1.b` = logic / generated. |
| **Contract** | The story, its claims and their obligations, in `.harness/contract.json`. Signed by a person. |
| **Scope** | Where a claim is checked: `static`, `logic`, `service`, `product`. |
| **Depth** | How strong the evidence is: `hole`, `policy`, `example`, `generated`, `proven`. |
| **Oracle** | Where the expected answer comes from: `specified`, `recorded`, `relational`, `reference`, `implicit`, `judged`. |
| **Quality** | The kind of promise: functional, performance, security, accessibility, compatibility, resilience. |
| **Hole** | A gap someone signed for: a reason, an owner, an expiry date. Fails the gate when the date passes. |
| **Evidence** | A recorded result for an obligation at one exact revision of the code. |
| **Ledger** | The append-only list of recorded results. Each line carries the hash of the one before. |
| **Revision** | A fingerprint of the content of the code (every file Git tracks or would track, outside `.harness/`). |
| **Kept case** | A confirmed past failure that must pass on every later change. The regression rail. `K1`, `K2`, ... |
| **Calibration** | Evidence that the tests can fail: fail-first runs and mutation runs. |
| **Fail-first** | A new check failing on the code before the change. |
| **Mutant** | A small planted bug. *Killed* when a check fails on it. |
| **Flake** | A check that both passed and failed at one revision, on record. |
| **Quarantine** | A flake a person set aside, with an owner and an expiry of at most 90 days. Only the test cases seen flaky are set aside; another case that fails still fails the gate. Listed as open in every report. It ends with `harness quarantine lift`, or fails the gate when it expires. |
| **Bridge** | The check that connects a proof about a model to the real code. |
| **Candidate** | A claim an agent proposed and no person has accepted. Not gated. |
| **Hard stop** | A claim whose failure halts the pipeline instead of rejecting the change. |
| **Gate** | The decision: commit, reject, invalid input or halt, computed from recorded facts only. |
| **Grid** | The picture of the layers: scope down the side, depth across, with the two rails beside every cell. The design plates draw it as a solid. |
| **Rail** | A rule that applies to every cell of the grid: *kept* (regression) and *calibration*. |
| **Story** | The user story the contract is about: who wants what, and why, with acceptance lines. |
| **Seed** | The number a generated test starts from. With it, the same inputs can be generated again. |
| **Shrinking** | A property-testing tool reducing a failing input to the smallest one that still fails. |
| **Signature** | A person's name and the hash of the story and active claims, written by `harness sign`. |
| **Tau** | The review score a change must reach when review is required (0 to 1). |
| **Bin** | The kind of a failure: product-bug, test-bug, spec-gap, flake or infra. |
| **Drift** | A difference between what the lock anchored and what is there now. |
| **Mutation score** | Killed mutants divided by all real mutants. Timeouts and unreached mutants count as not killed. |
| **Retract** | A person taking back a mistaken record. It stays in the ledger and the gate names it. |
| **Deterministic** | Same code, same seed, same result, every time. |
| **Slop** | Output that looks like work and carries no evidence: unverified code, a test that cannot fail, a green nobody can replay. |
| **Lock** | An anchor of the contract and both chains, committed, so rollback and drift are visible. |
| **Pack** | A folder of reusable items: patterns, relations, generators, operators, rubrics, adapters, lessons. |
| **Capture** | Lifting something written for one story into a pack so the next story can cite it. |
| **Lens** | One named angle of review, scored 0 to 1 with a confidence. |
| **Metamorphic relation** | A rule relating two runs, needing no expected value: swap the arguments, same answer. |
