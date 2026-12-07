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
| **Revision** | The commit, plus a digest of uncommitted changes outside `.harness/`. |
| **Kept case** | A confirmed past failure that must pass on every later change. The regression rail. `K1`, `K2`, ... |
| **Calibration** | Evidence that the tests can fail: fail-first runs and mutation runs. |
| **Fail-first** | A new check failing on the code before the change. |
| **Mutant** | A small planted bug. *Killed* when a check fails on it. |
| **Flake** | A check that both passed and failed at one revision, on record. |
| **Quarantine** | A flake set aside with an owner and an expiry. Listed as open in every report. |
| **Bridge** | The check that connects a proof about a model to the real code. |
| **Candidate** | A claim an agent proposed and no person has accepted. Not gated. |
| **Hard stop** | A claim whose failure halts the pipeline instead of rejecting the change. |
| **Gate** | The pure function from recorded facts to commit, reject, invalid or halt. |
| **Lock** | An anchor of the contract and both chains, committed, so rollback and drift are visible. |
| **Pack** | A folder of reusable items: patterns, relations, generators, operators, rubrics, adapters, lessons. |
| **Capture** | Lifting something written for one story into a pack so the next story can cite it. |
| **Lens** | One named angle of review, scored 0 to 1 with a confidence. |
| **Metamorphic relation** | A rule relating two runs, needing no expected value: swap the arguments, same answer. |
