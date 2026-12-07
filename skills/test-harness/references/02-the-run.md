# The run, step by step

`harness` below means `node <skill-folder>/scripts/harness.mjs`. State lives in `.harness/` in the repository under test.

| File | What it is | Who writes it |
|---|---|---|
| `contract.json` | The story, its claims and their obligations. Signed. | A person and the planner; signed by a person |
| `config.json` | How strict the gate is. | A person |
| `ledger.jsonl` | Every recorded result. A hash chain: each line names the one before. | `harness record`, `harness run` only |
| `kept.jsonl` | Kept (regression) cases. A hash chain. | `harness keep` only |
| `quarantine.json` | Flaky checks set aside, each with an owner and an expiry. | `harness quarantine` only |
| `lock.json` | An anchor: the contract hash and the heads of both chains. Commit it. | `harness lock` |
| `GATE.md`, `gate.json`, `MAP.md`, `INDEX.md` | Generated reports. | the CLI |
| `packs/` | Reusable pieces captured in or added to this repository. | `harness capture`, `harness pack add` |

Commit all of `.harness/`. The reports are small, and reviewers read them in pull requests.

## 1. Frame the story

```bash
harness init            # or: harness init --strict
```

Then rewrite `.harness/contract.json`:

```json
{
  "format": "ath-contract/v1",
  "story": {
    "id": "S-1", "title": "Book a room",
    "as": "a member", "want": "to reserve a free slot in a room", "so": "nobody else can take it",
    "acceptance": ["Given a booking 9:00-10:00, when I ask for 9:30-10:30, then I am refused."]
  },
  "claims": [
    {
      "id": "C1",
      "statement": "No two confirmed bookings of one room overlap.",
      "obligations": [
        { "id": "C1.a", "scope": "logic",   "depth": "example",   "oracle": "specified",  "uses": "core/no-double-allocation" },
        { "id": "C1.b", "scope": "logic",   "depth": "generated", "oracle": "relational", "uses": "core/symmetry" },
        { "id": "C1.d", "scope": "service", "depth": "hole", "reason": "No concurrent-request check yet.", "owner": "booking-team", "expires": "2027-03-31" }
      ]
    }
  ]
}
```

Rules the validator enforces (`harness check` names every problem, with the rule id):

1. Unknown or misspelt fields are refused, not ignored.
2. Claim ids are capital letters then digits (`C1`, `REQ12`). `K<n>` is reserved for kept cases.
   Obligation ids are the claim id, a dot, then lowercase letters or digits (`C1.a`).
3. `scope` is `static`, `logic`, `service` or `product`. `depth` is `hole`, `policy`, `example`, `generated` or `proven`.
   Common words are accepted and normalised: `unit`, `api`, `backend`, `ui`, `e2e`, `property`, `fuzz`, `formal`.
4. A `hole` needs `reason`, `owner`, `expires`. A `policy` needs `judge`.
5. `example`, `generated` and `proven` need an `oracle`. A `recorded` oracle needs `approved_by`.
6. Give `uses` (a pack item) or `novel` (one line on why nothing fit), not both.
7. A `proven` obligation needs `proof: { engine, subject, statement }`. `subject` is `code` or `model`.
   A proof about a `model` needs `bridge`: an `example` or `generated` obligation of the same claim that runs real code.
8. Optional per claim: `quality`, `hard_stop` (a failure halts instead of rejecting), `status: "candidate"`
   (mined by an agent, not yet accepted by a person, not gated).

Then:

```bash
harness check
harness map
```

## 2. Search before you write

```bash
harness reuse search overlap booking
harness reuse search review --kind rubric
harness reuse show core/symmetry
```

## 3. A person signs

```bash
harness sign --by "Ana Souza"
```

The command prints every claim and hole and asks for the word `sign`. It refuses when there is no terminal, which
is how an agent finds out it is not the one who signs. The signature covers the story and every active claim.

## 4-5. Write, run, record

```bash
# Python
pytest --junitxml=reports/pytest.xml --hypothesis-seed=20261207
harness record --format junit --file reports/pytest.xml --seed 20261207 --tool pytest

# Java (Maven; for Gradle use build/test-results/test)
mvn -q test
harness record --format junit --file target/surefire-reports --seed 20261207 --tool maven-surefire
```

`--file` takes a report or a directory of `.xml` reports, and may be repeated. Each test case is evidence for the
obligations its name cites. The command refuses a report with no cases, a report where nothing cites an obligation,
a report it cannot read completely, and a leading `[X9.a]` citation of an id that is not in the contract.

A failing test that cites no obligation gates nothing. The command names such tests, and the gate reports them
(under `"evidence": { "uncited_failures": "require" }`, which `init --strict` sets, they fail the gate).

Other ways to record:

```bash
# any command: its exit code becomes the verdict (a timeout is "unknown", which is not a pass)
harness run --target C3.a --expect "0 errors" --timeout-ms 600000 -- mypy src/

# a result you already have
harness record --format exit --target C3.a --exit-code 0 --output-file mypy.txt --expect "Success"

# a proof (see 06-proof-lanes.md)
harness record --format proof --target C1.p --engine lean4 --exit-code 0 --proof-file proofs/NoOverlap.lean

# a person's judgement, for a policy obligation
harness record --format judgement --target C4.a --verdict pass --by "Dana (release manager)" --note "walked the story on Safari"
```

## 6. Calibrate

```bash
# fail-first: run the NEW checks against the code BEFORE the change, and record that they failed
git stash            # or check out the base commit in a worktree
pytest --junitxml=reports/base.xml ; git stash pop
harness record --format failfirst --target C1.a --base-rev <base commit> --file reports/base.xml

# mutation
harness record --format mutation-pit --file target/pit-reports/mutations.xml --tool pitest --scope changed-lines
harness record --format mutation-summary --killed 41 --survived 6 --timeout 1 --no-coverage 2 --tool mutmut
harness record --format mutation-elements --file reports/mutation/mutation.json --tool stryker
```

A fail-first record is refused when the check passed on the base revision, and when it crashed instead of failing
an assertion.

## 7. Review

```bash
harness record --format review --lens claim-coverage --score 0.85 --confidence 0.8 --reviewer "reviewer-agent" --note "C2 has no generated depth"
```

Scores and confidences are between 0 and 1. The gate combines reviews as a confidence-weighted mean, so the order
they arrive in does not matter. Lenses shipped in the core pack: `claim-coverage`, `can-the-test-fail`,
`evidence-complete`, `oracle-honesty`.

## 8. Gate

```bash
harness gate            # add --json for machines, --as-of YYYY-MM-DD to fix the date
```

| Exit | Decision | Meaning |
|---|---|---|
| 0 | commit | Every obligation passes at this revision or is a signed, unexpired hole; every kept case passes. |
| 2 | reject | Something failed, is missing, is stale, is flaky, or a required rail is not met. |
| 3 | invalid | The inputs cannot be trusted: unsigned or edited contract, broken chain, rollback, unknown evidence. |
| 5 | halt | A `hard_stop` claim failed. Stop the pipeline and tell a person. |
| 1 | error | The tool itself failed. Treat as not passing. |

Evidence counts only for the exact code it was recorded against: the commit plus a digest of uncommitted changes
outside `.harness/`. Edit a file and yesterday's green stops counting.

## 9. Keep, quarantine, capture, lock

```bash
harness keep add --title "touching slots are not a double booking" --target C1.a --origin <ledger id of the failure>
harness keep list
harness keep retire --key K1 --reason "feature removed" --by "Ana Souza"

harness quarantine add --target C5.a --reason "depends on wall-clock time" --owner "ana" --expires 2027-01-15   # 90 days at most

harness capture --kind lesson --id touching-intervals --title "Touching intervals are not overlaps" \
  --summary "Half-open slots that touch do not overlap; test the boundary." --tags interval,boundary --from notes/touching.md
harness index

harness lock            # write the anchor; commit it
harness lock --check    # in CI: fail when the contract or a pack drifted since the lock
```

## Strictness

`.harness/config.json`:

```json
{
  "format": "ath-config/v1",
  "reuse": { "require": "warn" },
  "calibration": { "fail_first": "warn", "mutation": { "required": false, "min_score": 0.6 } },
  "review": { "required": false, "min_reviewers": 1, "tau": 0.75, "weights": {} },
  "generated": { "require_seed": true },
  "evidence": { "uncited_failures": "warn" },
  "proof": { "forbid": {} }
}
```

`off` says nothing, `warn` lists it under "did not establish", `require` makes it a failure. `harness init --strict`
starts with everything required. Start lenient on an existing codebase and tighten one line at a time; the report
shows what each setting is letting through.
