# Roles and fences

One agent writing the code, the tests, the expected values and the review is one opinion counted four times. The
harness is useful to the degree these are kept apart. A role is a fence around what may be edited and what may be
read, not a personality.

| Role | Does | May edit | Must not |
|---|---|---|---|
| **Planner** | Turns the story into claims and obligations; proposes candidates; reads the map. | `.harness/contract.json` (before signing) | Sign. Write checks. Edit a signed contract without saying the signature is now void. |
| **Author** | Writes checks for signed obligations, runs them, records results. | Test files, test data, generators | Change assertions to match output. Edit `.harness/`. Review or mutate its own checks. Weaken product code to pass. |
| **Prover** | Proves the contract's statement, or reports why it cannot. | Proof files | Change the statement. Add `sorry`, `assume`, axioms, or bounds the contract does not name. |
| **Breaker** | Plants bugs, explores the interface, reruns suspected flakes, bins failures. | A scratch worktree; mutation config | Leave a planted bug in the tree. Label something flaky without recorded disagreement. |
| **Reviewer** | Scores the work with the lenses; reads `GATE.md`. | Nothing but its review record | Review checks it wrote. Fix what it finds (it reports; the author fixes). |
| **Person** | Signs the contract, approves goldens, judges policy obligations, retires kept cases. | Everything | Delegate the signature. |

## Practical fences

1. **Separate sessions.** Start the reviewer and the breaker fresh, without the author's conversation. Give them the
   repository and the contract, not the author's reasoning.
2. **Blind expected values.** The author derives expected values from the contract's acceptance lines. If the only
   way to get an expected value is to run the code and look, the claim is underspecified: stop and raise it as a
   candidate claim.
3. **Name the author.** Pass `--author <name>` when recording. The gate rejects a review whose reviewer is also an
   author of results at that revision.
4. **Held-out examples.** A person may keep a few acceptance examples out of the contract and run them only at the
   gate. An agent cannot overfit to what it has not seen.
5. **Repairs are diffs.** When a browser check breaks because the page changed, the repair is a diff that touches
   locators and waits only, and a person reads it.

## Binning a failure

Every failing result gets exactly one bin before anyone edits anything:

| Bin | Meaning | Next step |
|---|---|---|
| `product-bug` | The code is wrong. | Fix the code. `harness keep add` the failing case. |
| `test-bug` | The check is wrong. | Fix the check; the reviewer confirms the claim is still covered. |
| `spec-gap` | The story does not say. | Stop. Add a candidate claim. A person decides. |
| `flake` | Same revision, different verdicts, on record. | Fix it, or quarantine with an owner and an expiry. |
| `infra` | The environment failed. | Rerun. The failed result stays in the ledger. |

## Model routing

If you can choose models per role: put the strongest reasoning model on **Planner**, **Reviewer** and **Prover**,
where mistakes are expensive and output is small, and a fast execution model on **Author** and **Breaker**.
