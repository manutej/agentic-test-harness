# The run, step by step

`harness` below means `node <skill-folder>/scripts/harness.mjs`. State lives in `.harness/` in the repository under test.

| File | What it is | Who writes it |
|---|---|---|
| `contract.json` | The story, its claims and their obligations. Signed. | A person and the planner; signed by a person |
| `config.json` | How strict the gate is. | A person |
| `ledger.jsonl` | Every recorded result of this run. A hash chain: each line names the one before. | `harness record`, `harness run` only |
| `kept.jsonl` | Kept (regression) cases. A hash chain. | `harness keep` only |
| `quarantine.json` | Flaky checks a person set aside, each with an owner and an expiry. | `harness quarantine add` and `lift` only |
| `attested.jsonl` | The records only a person or a reviewer makes: judgements, reviews, fail-first records, waivers, retractions of those, and the flake evidence of each quarantine. Committed, so CI's gate reads them. A set: each record's id is its content hash. | `record --format judgement`, `review`, `failfirst`, `waiver`, `retract`; `quarantine add`; `attest --from-ledger` |
| `.gitattributes` | `attested.jsonl merge=union`: two branches that each add a record merge without a conflict. | `harness init` |
| `lock.json` | An anchor: the contract, the settings, the kept cases, the quarantine, `attested.jsonl` and the packs. | `harness lock`, by a person at a terminal; it then follows every `keep`, `record` and `quarantine` made from the state it knew |
| `GATE.md`, `gate.json`, `MAP.md`, `INDEX.md` | Generated reports. | the CLI |
| `packs/` | Reusable pieces captured in or added to this repository. | `harness capture`, `harness pack add` |

Put nothing else in `.harness/`: the gate refuses a folder with strangers in it, because that folder is outside the
code's revision.

### What to commit

| Commit | Do not commit (`harness init` writes a `.gitignore` for these) |
|---|---|
| `contract.json`, `config.json`, `kept.jsonl`, `quarantine.json`, `attested.jsonl`, `.gitattributes`, `lock.json`, `packs/`, `MAP.md`, `INDEX.md` | `ledger.jsonl`, `GATE.md`, `gate.json`, `tnh/` |

The ledger is a per-run file. Two branches that both committed it would conflict on the first merge, and what
counts is the run CI makes anyway. What a run cannot make, a person's or a reviewer's record, goes to
`attested.jsonl` instead, which is committed: see `09-ci-and-agents.md`, "Records that travel". Two branches that each
add a record merge it by union; the lock anchors neither side's new records until a person runs `harness lock`,
which lists them all. Kept cases are committed: if two branches each add one, Git reports a conflict
in `kept.jsonl`; rebase, add yours again with `harness keep add`, and a person runs `harness lock`.

A team that wants the ledger in Git (one long-lived branch, or an audit trail) removes it from
`.harness/.gitignore` and a person runs `harness lock --with-ledger`, which anchors it too.

Writing the lock is a person's act: it accepts the contract, the settings, the kept cases and the quarantine as
they are. Without a terminal it is refused (the test switch `HARNESS_SIGN_NONINTERACTIVE=1` is for tests and demos,
and every report then says the lock was written that way). `harness lock --check` only reads, and anyone may run it.
Only `harness lock` moves the lock over a record of `attested.jsonl`, a quarantine added or a kept case retired,
whoever made it: the person reads every change it lists and types how many there are. Three commands that only make
the gate stricter still move it: `record` (with `--with-ledger`), `keep add` and `quarantine lift`, and only from
the state the lock knew: if a file was edited by hand first, the lock stays, the command says so, and the gate
refuses the edit until a person reads it and writes the lock.

## 1. Frame the story

```bash
harness init            # or: harness init --strict
```

`init` creates `.harness/` at the top of the repository, from any folder. `init --here` gives one package of a larger
repository a harness of its own. Its revision still covers the whole repository: an edit anywhere makes every
package's evidence stale. Another package's harness files (its contract, map, lock, packs) do not count as code;
anything else written under a `.harness/` folder does.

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
4. A `hole` needs `reason`, `owner`, `expires`. A `policy` needs `judge`. A field that belongs to another depth is
   refused: `expires` on an example would read as if it expired, and the gate would never check it.
5. `example`, `generated` and `proven` need an `oracle`. A `recorded` or `judged` oracle needs `approved_by`.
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
harness record --format junit --file reports/pytest.xml --seed 20261207 --tool pytest --author "test-author"

# Java (Maven; for Gradle use build/test-results/test)
mvn -q clean test
harness record --format junit --file target/surefire-reports --seed 20261207 --tool maven-surefire --author "test-author"
```

`--file` takes a report or a directory of `.xml` reports, and may be repeated: record all reports of one run in
**one** command, or a failure in one report and a pass in another will read as two runs that disagree. `--author`
says who wrote the checks; without it the gate cannot tell a review from a self-review. The same report file is
refused for different code, so start each run from an empty report folder (`mvn clean test`). Each test case is evidence for the
obligations its name cites. The command refuses a report with no cases, a report where nothing cites an obligation,
a report it cannot read completely, and a leading `[X9.a]` citation of an id that is not in the contract.

**Retries off for the recorded run.** A test that passed only on a retry is not a clean pass. Some runners show the
retry in the report: pytest-rerunfailures writes each attempt, and Surefire, Gradle and cargo-nextest write
`flakyFailure` or `rerunFailure`. The harness reads such a case as passed after retry, which fails its obligation and
is not evidence of a flake. Other runners write it as a plain pass, and nobody can tell from the report: vitest
`retry`, Playwright `retries` and jest `jest.retryTimes`. So record a run with retries off: pytest without `--reruns`,
`npx playwright test --retries=0`, `npx vitest run --retry=0`, jest without `jest.retryTimes`.

A failing test that cites no obligation gates nothing. The command names such tests, and the gate reports them
(under `"evidence": { "uncited_failures": "require" }`, which `init --strict` sets, they fail the gate).

Other ways to record:

```bash
# any command: its exit code becomes the verdict (a timeout is "unknown", which is not a pass);
# when it does not pass, the end of its output is printed. A generated check gives its seed with --seed.
harness run --target C3.a --expect "0 errors" --timeout-ms 600000 -- mypy src/

# a result you already have: the exit code is typed in, so a pass counts only if a person set
# evidence.require_run to false in config.json, and every gate report then names it. A fail always counts.
harness record --format exit --target C3.a --exit-code 0 --output-file mypy.txt --expect "Success"

# a proof (see 06-proof-lanes.md): the harness runs the engine's own checker, which must read each proof file;
# for Lean 4 it then asks Lean what the theorem means
harness run --target C1.p --engine lean4 --proof-file Proofs/NoOverlap.lean -- lake build
# a checker run you already have: the exit code is typed in, so it counts only if a person set
# proof.require_run to false in config.json, and every gate report then says so
harness record --format proof --target C1.p --engine lean4 --exit-code $? --proof-file Proofs/NoOverlap.lean

# a person's judgement, for a policy obligation (needs a terminal: an agent cannot record it). It is written to
# .harness/attested.jsonl: commit it, and CI's gate reads it. It is about this code: after a code change, judge again
harness record --format judgement --target C4.a --verdict pass --by "Dana (release manager)" --note "walked the story on Safari"
```

A judgement of `fail` is a veto: a later `pass` does not erase it. It stands until a person retracts it
(`record --format retract`); on a hard-stop obligation it cannot be retracted, only changed with the contract. Write `--by` as the contract's `judge` is written: when someone else judges, every gate
report says so.

## 6. Calibrate

```bash
# fail-first: run the NEW checks against the code BEFORE the change, and have the harness see them fail
git stash            # or check out the base commit in a worktree
harness run --fail-first --target C1.a --by "test-author" --file reports/base.xml -- pytest --junitxml=reports/base.xml
git stash pop        # to .harness/attested.jsonl, observed: the harness ran it and kept a digest of its output
# or a person at a terminal attests a report the harness did not see made (every report says "not observed"):
# harness record --format failfirst --target C1.a --base-rev <base commit> --file reports/base.xml --by "Ana Souza"
# (a commit with the code being gated is refused: it would not count)

# mutation
harness record --format mutation-pit --file target/pit-reports/mutations.xml --tool pitest --scope changed-lines
harness record --format mutation-summary --killed 41 --survived 6 --timeout 1 --no-coverage 2 --tool mutmut --killing C1.a,C1.b
harness record --format mutation-elements --file reports/mutation/mutation.json --tool stryker
```

A fail-first record is refused when the check passed on the base revision, and when it crashed instead of failing
an assertion. With `--file`, the report must be one the command wrote during that run. The record keeps the names of
the cases that failed and the claim it was made for: it counts only while one of those cases is among the
obligation's cases recorded at the current code, and only for the contract as it was signed (a re-signed claim is
seen failing again). Without `--file` the whole command is the case, so it counts for a check recorded with
`harness run`. Made without a terminal, it counts once a person has run `harness lock`, which lists it. A check of behaviour the old code already had can never fail first; it shows it can fail by killing
a planted bug instead. With `"fail_first": "require"` each obligation needs one or the other: a fail-first record,
or a mutation report in which a check citing it killed a mutant. PIT and Stryker reports name the killing test.
A tool that reports counts only (mutmut) does not, so name the obligations yourself with `--killing`, or plant
one bug by hand in a scratch copy and run the check there with `harness run --fail-first` (or a person records that
failing report with `--format failfirst --base-rev "planted: < became <="`).

## 7. Review

```bash
harness record --format review --lens claim-coverage --score 0.85 --confidence 0.8 --reviewer "reviewer-agent" --note "C2 has no generated depth"
```

Scores and confidences are between 0 and 1. The gate combines reviews as a confidence-weighted mean, so the order
they arrive in does not matter. A lens is a rubric item in an installed pack; anything else is refused. The core
pack ships `claim-coverage`, `can-the-test-fail`, `evidence-complete`, `oracle-honesty` and `adversarial-review`.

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

Evidence counts only for the exact **content** of the code it was recorded against: every file Git tracks or would
track, outside `.harness/`. Committing, staging, or checking the same content out elsewhere changes nothing. Edit a
file, add one, or delete one, and the earlier green stops counting: rerun the tests and record again. That
includes a report or a notes file written into the repository, so keep build and report folders in `.gitignore`.

### Recorded something by mistake?

The ledger is append-only. A person takes a record back, with a reason; it stays in the file and the gate names it:

```bash
harness record --format retract --id <first 12 characters of the record's id> --reason "typo in --expect" --by "Ana Souza"
```

1. A retraction needs a person at a terminal.
2. A failing result or a failing judgement of a hard-stop obligation cannot be retracted. If the check itself was
   wrong, a person changes the contract and signs it again. A ledger that holds such a retraction at the current code
   is refused, and the refusal names the retraction to take back; one made at an earlier revision is left alone.
4. Every gate report says what each retraction took back: the kind of record, its target, its verdict and its id.
3. A mistaken retraction is taken back the same way: retract the retraction, by its id. The record it named counts again.

## 9. Keep, quarantine, capture, lock

```bash
harness keep add --title "touching slots are not a double booking" --target C1.a --origin <ledger id of the failure>
harness keep list
harness keep retire --key K1 --reason "feature removed" --by "Ana Souza"

harness quarantine add --target C5.a --reason "depends on wall-clock time" --owner "ana" --expires 2027-01-15   # a person; 90 days at most
harness quarantine lift --target C5.a        # when the flake is fixed

harness capture --kind lesson --id touching-intervals --title "Touching intervals are not overlaps" \
  --summary "Half-open slots that touch do not overlap; test the boundary." --tags interval,boundary --from /tmp/touching.md   # a draft outside the repository: a file written inside it changes the revision
harness index

harness lock            # a person, at a terminal: write the anchor; commit it
harness lock --check    # in CI: fail when the contract, the settings or a pack drifted since the lock
```

A quarantine sets aside the cases that were seen flaky, not the obligation. `quarantine add` writes down which test
cases the ledger shows both passing and failing on the same code, the day it was added and whether a terminal was
used. Any other case of that obligation that fails still fails the gate. A quarantine is not a run: when nothing
is recorded for the obligation at the current code, or only its set-aside cases ran, the obligation fails with "no
evidence for this code", as it would without the quarantine. The gate checks the 90 days again, and the
lock covers `quarantine.json`: an entry written by hand, or by an older version without `added`, `via` and `cases`,
is refused. A person lifts it and adds it again.

`quarantine add` also writes the runs it relied on (the flake evidence) to `.harness/attested.jsonl`. Commit it with
`quarantine.json`: a CI gate makes its own ledger, and finds the evidence there. Those runs are read only as flake
evidence; they never count as a pass.

## Strictness

`.harness/config.json`:

```json
{
  "format": "ath-config/v1",
  "reuse": { "require": "warn" },
  "calibration": { "fail_first": "warn", "mutation": { "required": false, "min_score": 0.6 }, "min_runs": 1 },
  "review": { "required": false, "min_reviewers": 1, "tau": 0.75, "weights": {} },
  "generated": { "require_seed": true },
  "evidence": { "uncited_failures": "warn" },
  "proof": { "forbid": {} }
}
```

`off` says nothing, `warn` lists it under "did not establish", `require` makes it a failure. `min_runs` is how many
agreeing runs a `service` or `product` check needs on the same code before it counts; 2 is the cheapest test of
determinism. A run is a report file: the same bytes count once, so recording the same file twice is one run; run the tests
again. A rerun is trusted to be a rerun: a report edited by one byte, or one run written as several files (Gradle and
Maven write one per class) and recorded in separate commands, counts as more than one. Record all files of one run in
one command, and let CI record its own runs. `harness init --strict` starts with everything required and `min_runs` 2. Every gate report prints the
settings in force. A key the gate does not know (a typo such as `requierd`), a section that is not an object, or a
`null` value is refused with exit 3 and named: the gate never falls back to the lenient default in its place. Start lenient on an existing codebase and tighten one line at a time; the report
shows what each setting is letting through.
