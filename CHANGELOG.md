# Changelog

## 0.2.0, not released

Review round 5 (`docs/REVIEW.md`). Stored formats that changed are marked **format**.

### Upgrading from 0.1.0: what can turn an old COMMIT into REJECT or INVALID, and what to do

Each line names the law (`docs/ONTOLOGY.md`) and the finding. Read it before the first gate after upgrading.

1. **Nothing checked (G3, C7).** A contract held only by holes and quarantines rejects: "nothing was checked". Add
   one obligation a check can pass, and record its result.
2. **One report is one run (G3, C2).** The same report file recorded twice counts once toward `min_runs`. Run the
   tests again and record the new report.
3. **Outside Git (G3, C9).** Only the passing runs after the last failure count toward `min_runs`. Run again.
4. **A failing judgement is a veto (PJ1, C3).** A later pass does not erase it. A person retracts it; on a hard-stop
   obligation a person changes the contract and signs it again (RT2).
5. **Quarantine (Q1, Q2, LK2; C4, W-1, VA-3).** Entries without `added`, `via` and `cases` are refused (INVALID); an
   entry longer than 90 days, or dated after today, is refused; a hand edit after the lock is refused. Only the cases
   seen flaky are set aside: another failing case fails, and with nothing recorded at the current code, or only the
   set-aside cases, the obligation fails. A person lifts each old entry and adds it again; record a run at the
   current code.
6. **An old lock (LK2).** A lock written by 0.1.0 has no `quarantine_sha256`; with a non-empty `quarantine.json` the
   gate refuses until a person reads it and runs `harness lock`.
7. **Writing the lock is a person's act (LK1, LK2, VA-4).** `harness lock` without a terminal is refused; scripts that
   ran it stop. A person runs it and commits `lock.json`; CI runs only `lock --check`, which is unchanged.
8. **Settings (CF1, CF2, CF3; C1, P-6, P-11).** An unknown or misspelt key, a `null`, or a section that is not an
   object is refused (INVALID), named; so is a `proof.forbid` key that is not an engine. Fix the key named.
9. **Contract (V10, V12, V13, V16; C10, C11, P-5, P-12, VP-1).** `judged` needs `approved_by`; a field off its depth
   is refused; Kani, TLA+ and Bend need `bounds`; a model proof's bridge needs oracle `specified`, `reference` or
   `relational`; a Lean 4 proof needs `theorem`, `module` and `context`. `harness check` names the field; fix it
   and have a person sign again.
10. **Typed-in exit codes (EV11, VA-9; PF8, VP-4).** A test pass recorded with `record --format exit --exit-code 0`,
    and a proof recorded with `record --format proof`, no longer count. Use `harness run` (`run --engine` for
    proofs), or a person sets `evidence.require_run` / `proof.require_run` to false, which every report prints.
11. **Proof records (PF1 to PF12; P-1 to P-13, VP-1 to VP-13).** Every proof recorded by 0.1.0 fails ("scanned with
    another marker list", no `pin` for Lean 4, no checker command). Run the checker again with
    `harness run --engine`. A Bend statement must be the property's `def`, not `main`.
12. **Reading reports (JU9, JU10, JU11, EV7, EV10, CT4; X-1, X-2, X-3, C5, X-7, VA-1, VA-2).** A jest `test.todo`,
    and every pass of 0 ms in its file, is read as not run. A pytest-rerunfailures retry is "passed after retry",
    not a pass. Playwright's `test.fail` is not a pass. A failure inside a cited node:test `describe` now counts for
    its obligation. A pytest parameter id such as `test_x[K1]` no longer cites K1; Go's `TestC1_a__x` and PHPUnit's
    `testC1_a__x` now cite C1.a. Record with retries off, keep todos out of the recorded run, and read the list of
    uncited tests `record` prints.
13. **Retractions (RT1, RT2; C8, VA-5, VA-6).** A ledger that retracts a failing result or judgement of a hard-stop
    obligation at the current code is refused (INVALID). Take the retraction back (the refusal names it) or have a
    person change and re-sign the contract.
14. **Where the harness is found (X10, R-9).** Inside a Git repository, `.harness/` is no longer looked for above
    the repository's top. Run `harness init` inside the repository, or pass `--root`.
15. **Refusals at record time.** `record` refuses a review by an author of this revision's results (G4, W-14), a
    mutation or fail-first report already recorded for other code (X9, C6), and `--rev unversioned` inside Git
    (X11). These were already failing the gate, or were evidence for other code.
16. **The revision (EV8; X-9, X-12, X-13).** In a repository with submodules, paths holding a line break, or several
    `init --here` harnesses, the same code can get another revision id: earlier evidence reads as "no evidence for
    this code". Run the tests and record again.

17. **Records that travel (AT1, AT2, AT4, AT7, AT9, AT10; W-2, VP-6, VA-7).** Judgements, reviews, fail-first records, waivers,
    retractions of them and a quarantine's flake evidence are now written to `.harness/attested.jsonl`, which is
    committed, and the lock covers it. A line of that file edited by hand, a test result in it, or a line added
    without the lock following is refused (INVALID). `record --format failfirst` needs `--by`. A judgement or a
    review made for other code, or for another contract, is listed as stale and does not count. Records an older
    version left in the local ledger still count at the desk and are named in every report: a person runs
    `harness attest --from-ledger`, reads the diff, and commits the file. A lock written before this counts as
    anchoring an empty file: once the file has a record, the command that wrote it moves the lock.
18. **The harness's own pack changed (LK3, V2A-3).** This release changed a file of the shipped `core` pack (now
    `core@0.1.1`), and the lock records each pack's digest. So `harness lock --check`, which every CI template runs,
    prints `LOCK: DRIFT` with `pack core changed: it ships with the harness (core@0.1.0 when the lock was written,
    core@0.1.1 now)` and exits 2, while the gate itself still commits. Nothing in your repository changed. A person
    reads this list, runs `harness lock` in a terminal, and commits `.harness/lock.json`.
19. **Records that travel, hardened (AT7, AT10, AT11, AT12, FF1, G4; V2R-1 to V2R-11).** The file is now exactly as
    trustworthy as the lock. Its records count only while the committed lock anchors it exactly: with no lock, or
    drift, the gate is INVALID and lists each as "not anchored". A record made without a terminal (an agent's
    review, a fail-first run, a script, the test switch) no longer moves the lock: a person runs `harness lock`,
    which now lists every record added or removed since the last lock (and asks for `lock` at a terminal); the lock
    gains `attested_ids`. Nothing in the file removes or takes back a ledger record (`from_ledger` suppresses
    nothing; a retraction in the file takes back only a record of the file). A fail-first record counts only for the
    contract version and obligation it was made for, only when `harness run --fail-first` observed it or a person
    attested it at a terminal (`record --format failfirst` is now a person's act; every report says "attested by
    <who>, not observed"), and only while a case that failed is among the target's cases now: fail-first records
    written by an earlier build, and older ledger ones, no longer count; show the check failing again. Flake evidence
    is bound to its contract version: after a re-sign, a person lifts and adds the quarantine again.
    `attest --from-ledger` lists each record and asks for `copy`. Reviewers are counted by normalised name.
    **format** `gate.json` `attested[].status` is one of used, unused, stale, retracted, not anchored (was counts,
    stale, retracted), and each line gains `copied`; the records the decision rests on are listed first.
    **format** A line of `.harness/attested.jsonl` with a field the reader does not know, a day that is not a real
    date, or a day after the gate's day is refused (INVALID), named; fail-first records gain `cases`, `how`,
    `obligation_sha256` (and, observed, `output_sha256`, `command`, `exit_code`), flake records `obligation_sha256`,
    copies `copied_via`; `lock.json` gains `attested_ids`. A waiver counts only at the path it names. Re-running
    `install.mjs` changes files under `.github/`, which are part of the code: judgements and reviews made before it
    are stale, so they are made again after the upgrade.
20. **Proofs, final pass (PF13, PF14, PF16, EV9; V2P-1 to V2P-14).** Every Lean 4 record made before this fails
    ("made by an older harness"): run `harness run --engine lean4` again. **format** a Lean pin gains `v` (2),
    `build_files`, `packages`, `tripwire` and `statement_shown`; every run record gains `checker_path` and
    `checker_version` (a run record without `checker_path` fails). Lean's own check now builds a copy of the
    revision from source: context files must be tracked by Git (`git add` them before `run`), a source or lakefile
    linked out of the repository is refused, and a checker run that changes a Lean source records nothing. A project
    whose lakefile or imported modules hold build-time code (`run_cmd`, `#eval`, `initialize`, `elab`, `require`,
    `buildDir` ... see `06-proof-lanes.md`) now passes as NOT PINNED, and fails under `proof.unpinned: refuse`,
    until a person reads each file and waives each `build:` marker (`record --format waiver`). A checker inside the
    repository, a script as a built-in engine's checker (a `tlc` or `apalache-mc` wrapper), and a built-in checker
    under another name for `other` are refused. Bend programs that print (`IO`) and an annotated
    `(assert (! false ...))` are markers, so Bend and SMT records made before fail PF4 until recorded again.
21. **Only `harness lock` moves the lock (AT7, LK1, LK2; V3-1, V3-8).** No command moves the lock over a record of
    `.harness/attested.jsonl` any more, whatever its kind and however it was made: a judgement, a waiver, a
    retraction or a quarantine made by a person at a terminal waits too, and so does `quarantine add` (quarantine.json)
    and `keep retire` (the kept cases). `keep add`, `quarantine lift` and `record` (with `--with-ledger`) still move
    it: they only make the gate stricter. So a person who records something runs one more command: `harness lock`,
    which lists every change since the last lock in full, and at a terminal asks the person to type how many there
    are. A wrong number, an empty line or the end of the input writes nothing (exit 3); the same end of the input at
    `sign` and `attest --from-ledger` is now a refusal too, not a silent exit 0. Until then the gate is INVALID.
    The harness cannot tell a person from an agent that has a terminal, for `sign` and `lock` alike: the defence is
    a human reading the changes to `.harness/` in the pull request (`CODEOWNERS`) and `harness lock --check` in CI.
    SKILL.md's loop gains a step for it (8, "Lock, by a person"; Gate and Capture are now 9 and 10).
22. **Lean pin, last pass (PF13, PF14, PF16; V3P-1 to V3P-10).** Every Lean 4 record made before this fails ("made
    by an older harness ... record the proof again"): run `harness run --engine lean4` again. **format** the pin's `v`
    is 3 and it gains `not_pinned` (reasons no waiver lifts) and `toolchain` (the real paths and version lines of the
    `lake` and `lean` that ran, and what `lean-toolchain` asks for). The files a proof rests on are now found by the
    harness from the import lines of the proof module and the context, not from what the check reports: context
    modules and the project modules they import are hashed, named in every report and scanned, so a context module
    with build-time code makes the proof NOT PINNED until a person waives its marker. New tripwire markers: `run_io`,
    `meta if`, an IO action applied to `()`, other `IO.` names and `open IO`, `unsafeIO`-like names, `native_decide`,
    `app_unexpander`, and `import Lean`/`import Lake` in a project module: a project whose imported modules use them
    needs one more waiver each (the honest projects measured are listed in `06-proof-lanes.md`). The pin's `lake`
    and `lean` follow the checker rule (never in the repository, never a script). A statement whose words come from a
    dependency package (Mathlib) was refused; it now passes as NOT PINNED, with the reason, under the default
    `proof.unpinned`.
23. **The lock lists everything it anchors; an attested fail-first names its base (LK4, FF1; V4L-1, V4L-2).**
    `harness lock` now lists, and counts in the number the person types, each setting changed (with "relaxed"),
    the contract and its signature, packs and the ledger: a person who used to type the count of records types a
    larger one. **format** `lock.json` gains `signature`. `record --format failfirst --base-rev <commit>` stores the
    revision the gate reads from that commit (**format** the record gains `base_given`, what was typed), and is
    refused when that commit has the content being gated. A `--base-rev` that is not a commit is kept as typed.
24. **An import the harness cannot follow (PF14; V4P-1).** A Lean 4 project module whose import has a name part in
    «» that is not a plain name (`import «Proofs.B»`) makes the proof NOT PINNED, with the line named. Write the
    import as a plain name (`import Proofs.B`), and name the file to match.

Changes that can turn a REJECT into a COMMIT, each said in a line below: same-title tests are no longer read as
retries (VA-2; node:test top-level tests, V2A-2); a jest file's first `describe` no longer claims the file's other tests (VA-8); a retraction made at
an older revision no longer strands the ledger (VA-5); a judgement, review, waiver, fail-first record or quarantine
made at a desk now counts in a CI gate that makes its own ledger (W-2, VP-6, VA-7); a Lean 4 theorem written with a
`variable` block, or using scoped notation of its namespace, now commits (V2P-6, V2P-7); a Lean 4 statement whose
words come from a dependency package (Mathlib) now commits as NOT PINNED, with the reason, instead of being refused
(V3P-5; under `proof.unpinned: refuse` it still fails).

### Every change

- The Lean pin's last pass (fix round E6, `verify3-proofs.md` V3P-1 to V3P-10; laws PF13, PF14, PF15, PF16
  amended): a context module's elaborator forged the check's answer (F1), and a repository `bin/lake` first on PATH
  answered for the pin (C13), each committing a false statement as pinned. Now the files are found from import lines
  and scanned, the program's file name holds no nonce, and the pin's lake and lean follow the checker rule.
- Only `harness lock` moves the lock (fix round E5, `verify3-replay.md` V3-1, V3-8; laws AT7, LK1, LK2 amended): an
  agent with a terminal (an IDE's terminal, a terminal tool) passed for a person, recorded its own reviews and an
  "observed" fail-first run, and the lock followed them; CI committed. Now no record, quarantine or retirement moves
  the lock; `harness lock` lists every change in full and asks for their number.

- Proofs, final pass (fix round E4b, `verify2-proofs.md`; laws PF13 to PF16, EV9, PF3, PF11, EV11): Lean's own check
  builds a copy of the revision with nothing compiled in it, elaborates the statement inside its program (no
  statement module to replace or imitate), decides Lean's own library by name and place, and prints the statement as
  Lean read it with full names; a tripwire for build-time code makes such proofs NOT PINNED until waived; the
  checker program is resolved to its real path and printed with its version; this repository's CI gains a job with
  real Lean 4.15 and z3. The threat model is written as law PF15 and as the first item of "About proofs" in
  `references/10-limits.md`: the pin does not hold against a project that attacks the check while it is built.

- Messages (fix round E4a, V2A-5, V2A-7, V2A-8; laws Q2, PJ1, EV11): a quarantine says "at least one case not set
  aside must run at this code", which is what the gate checks; a hard-stop obligation's failing judgement says a person
  changes the contract and signs it again (the CLI refuses its retraction); a pass `harness run` observed shows its
  command in the detail, `pass (ran: <command>)`, in GATE.md and gate.json.
- Documents (fix round E4a, V2A-6): 10-limits item 2 names every act kept for a person (`lock` and `quarantine add`
  included) and says that a pseudo-terminal passes the terminal check; a docs test holds the list.
- Messages (fix round E4a, law JU9): the note for a jest file holding a `test.todo` says why its 0 ms passes are read
  as not run (jest-junit writes the todo as a 0 ms pass, counted out, and nothing else marks it), how many, and what
  to do (delete the todo or move it out of the recorded files). The rule is unchanged: a real report gives no other
  way to tell the todo from a pass.
- Messages (fix round E4a, V2A-9, law X17): a report from a run that crashed before any test ran (a pytest
  collection error) is refused as a crash, with the error it holds, instead of "none of the case(s) cites an
  obligation".
- Lock (fix round E4a, V2A-3, law LK3): `lock --check` says what a pack change is. For the harness's own pack it names
  the version the lock was written with and the version now, says the harness was upgraded and that nothing in the
  repository changed, and tells a person to read CHANGELOG.md and run `harness lock`; for a team's pack in
  `.harness/packs/` it names the folder to `git diff`. A pack added since the lock says "is new". The shipped core
  pack is now `core@0.1.1` (its `deterministic-simulation` pattern changed in fix round E2); a test holds that a
  change to the pack bumps its version.
- JUnit reader (fix round E4a, V2A-2, law JU10): node:test's top-level tests that share a title (a `test` in a
  loop) are separate tests again: an all-green `node --test` run was read as "passed after retry" and rejected. A
  case outside any suite, and a suite with no count, are no longer read as reruns: no rerun plugin is known to write
  those shapes. A failure among them still fails. pytest-rerunfailures and Surefire `flakyFailure` read as before.
- **format** Maps (fix round E4a, V2A-1, law MP8): `ath-map/v1` gains `until` in a `covers` entry. A watched part
  of a file now runs from the line named in `section` (included) to the line named in `until` (not included); no line
  is read as a heading, a fence, a list or HTML any more, so no edit between the two lines can pass unnoticed (a `#`
  in a code fence, in HTML or in a fence opened by a list item ended a section early three times). Each named line
  must occur exactly once in the file as a whole line (compared without a trailing carriage return or trailing
  spaces); missing, twice or out of order is refused, naming the line, the file and what to do. An unknown key in a
  `covers` entry is refused. What to do: a map with a `section` and no `until` now watches to the end of the file, so
  it reports stale once; add `until` (the line after the watched text, such as the next heading), re-read the map
  and confirm it. In this repository the-loop gained `"until": "## Rules that are easy to break"` (same digest).
- **format** New file `.harness/attested.jsonl` and `.harness/.gitattributes` (fix round E3, W-2, VP-6, VA-7, laws
  AT1 to AT10): the records only a person or a reviewer makes travel with the code, so the recommended "CI records,
  CI gates" set-up can meet a `policy` obligation, a required review, `fail_first: require`, a quarantine and a
  waiver. The file is a set: each record's id is the hash of its content, line order does not matter, a record
  written twice counts once, and `init` writes `attested.jsonl merge=union` so two branches merge it. The gate reads
  the ledger and the file as one list, so every law holds unchanged for a record from it (a failing judgement is a
  veto; a hard-stop's failing judgement cannot be retracted). A judgement, review, waiver or retraction counts only
  for the contract it was made for, a judgement or review only for the code; anything else is listed as stale. A
  line whose content does not match its id, or of kind `result`, is refused. `quarantine add` writes the runs its
  flake evidence rests on as a `flake` record, read only as flake evidence, never as a pass. **format**
  `lock.json` gains `attested_sha256`. **format** `gate.json` gains `attested` (each record: kind, target, verdict,
  by, on, via, status, why, committed); `GATE.md` gains "Records that travel". New schema
  `attested-record.schema.json`. New command `harness attest --from-ledger` (a person). `record --format failfirst`
  needs `--by`; `quarantine add` takes `--by`. What to do: commit `.harness/attested.jsonl` and
  `.harness/.gitattributes`; after the last code change of a pull request, a person judges (or reviews) again;
  after a merge in which both branches added a record, a person runs `harness lock`. Add both files to CODEOWNERS.
- Quarantine (fix round E2, VA-3, law Q2): a quarantine is not a run. An obligation that is quarantined and has no
  result at the current code, or only results of its set-aside cases, now fails with "no evidence for this code"
  (it committed before). What to do: rerun the tests and record them at the current code.
- JUnit reader (fix round E2, VA-1, VA-2, laws JU9 and JU10): a jest `test.todo` is read as not run even when its
  file also holds two tests with one title (it read as a pass, and the obligation could commit). Same-title tests
  that the suite counts (jest and vitest `each` without a placeholder, a mocha loop) are separate tests again: each
  row is a case, a failing row fails, and passing rows are no longer called "passed after retry". pytest reports
  with pytest-rerunfailures read as before. A report whose root is neither `pytest tests` nor `jest tests` and whose
  suite holds more elements than it counts is now read both ways, so it can reject where it committed. What to do:
  keep `test.todo` out of the recorded run; leave jest-junit's root name at `jest tests`; record with retries off.
  Ledgers already written are not re-read.
- **format** `lock.json` (fix round E2, VA-4, laws LK1 and LK2): writing the lock is a person's act, like `sign`:
  `harness lock` without a terminal is refused (it worked for anyone before). `lock --check` is unchanged and open to
  all. The lock records `via`; a lock written with the test switch is named in every report. A `record`, `keep` or
  `quarantine` moves the lock only from the state it knew, so a hand edit followed by an ordinary command stays
  refused. What to do: scripts and CI jobs that ran `harness lock` stop working; a person runs it in a terminal and
  commits `lock.json` (CI runs only `lock --check`). Old locks without `via` keep working.
- Retractions (fix round E2, VA-5, VA-6, laws RT1 and RT2): a failing judgement of a hard-stop obligation can no
  longer be retracted (the CLI refuses; the gate refuses a ledger that holds one at the current code, INVALID).
  The gate's refusal of a retracted hard-stop failure now applies only at the current revision: ledgers written
  before review-2 that retracted such a failure at an older revision are accepted again. What to do when refused:
  take the retraction back (`harness record --format retract --id <the retraction> ...`, the refusal names it) or
  have a person change and re-sign the contract. Each retraction note now reads "Retracted by P: <kind> <target>
  <verdict> (record <id>): <reason>"; scripts that matched "retracted by" in lower case must match the new text.
- JUnit reader (fix round E2, VA-8, law EV10): in a jest-junit report a file's suite carries the name of its first
  `describe`; that citation no longer reaches the file's other cases (a top-level `test.skip` or an unrelated failing
  test was read as part of that obligation and could fail it). Those cases are uncited again, as on `main`. node:test
  describes still cite the cases inside them.
- **format** `config.json` (fix round E2, VA-9, law EV11): new setting `evidence.require_run`, true by default. A test
  pass recorded by typing its exit code (`record --format exit --exit-code 0`) is no longer evidence: the obligation
  or kept case fails with "exit code TYPED IN" (it committed before). A typed fail still fails. What to do: record
  with `harness run --target <id> -- <command>`, which runs the command; or a person sets `evidence.require_run` to
  false, which every report then prints with the targets typed in. The shipped CI templates never typed an exit code.
- Pages (fix round E2, VB-10): Back on the showcase hands focus to Next when it becomes disabled; Home and End move
  between the guide's and the showcase's tabs without scrolling.
- `harness run` on Windows (fix round E2, VA-15, law X15; not run on Windows): an argument holding a line break is
  refused before anything runs; a name with a dot (`python3.12`) is looked up through PATHEXT.
- Contract (fix round E2, VA-12, laws V10 and V12): a blank `approved_by` is refused whatever the oracle (it was
  refused only for `recorded` and `judged`); the schema now asks Kani, TLA+ and Bend for real `bounds`, as the
  validator did. Fix: write the approver's name or leave the field out.
- `config.json` (fix round E2, VA-16, laws CF1 and G6): a top-level `$schema` (text) is accepted, so an editor can
  check the file; every report names a `review.weights` key that no review at this revision uses.
- Maps hooks (fix round E2, VB-12): new `tools/hooks/pre-merge-commit` runs the same check for a merge that needs no
  conflict resolution (Git runs no `pre-commit` then). Repositories that copied `tools/hooks/` copy it too. MAPS.md's
  recipe now shows a complete map; the pages say CI checks on every pull request and every push to main.
- **format** maps (fix round E2, VB-5, VB-6, VB-7, law MP1): a condition is one lowercase word; a gate that passes on
  `always` or on every line is refused; `covers` paths are normalised and must stay inside the repository; `gate`,
  `effect` and `repeatable` are booleans. `ci-gate` and `gate-decision` no longer mark a gate or an effect. A map in
  another repository that used such a gate is refused once: mark the lines that pass, or drop the gate.
- Upgrade message (fix round E2, VB-11): a lock written by 0.1.0 with a non-empty `quarantine.json` is refused as "written
  by an older version", not as a hand edit; a person reads `quarantine.json` and runs `harness lock`.
- Documents (fix round E2, VA-10, VA-17, VA-18): "one report is one run" holds byte for byte only; strict calibration
  can be met in CI by a mutation run CI records; a quarantine commits in CI only when CI's own runs show the flake;
  a node:test suite titled with an unknown bracketed id makes `record` refuse.
- Messages (fix round E2, VA-11, VA-14): the citation hint for `UnitTestC1_a__x` or `shouldC1_a__x` says where the
  id starts (`UnitTest_C1_a__`) instead of suggesting `UNITTESTC1`; an obligation with a real failure and a retried
  case names the failure first.
- Proofs (fix round E2, VB-9, law PF1): the Rust declaration prefix no longer takes exponential time on a line with
  many attributes (about 35 would hang `record` or `run`). A Rust attribute holding a `]` outside one nested pair of
  brackets no longer ties a statement: write the attribute on its own line.
- Maps (fix round E2, VB-2, law MP9): files whose names Git quotes (a non-ASCII letter, a tab, a quote) are now seen
  by `maps check` and `touched`. A repository with such a key file and no map is refused once: map it or exempt it.
- Maps (fix round E2, VB-1, law MP8): a `#` line inside HTML (a `<details>`, `<pre>`, `<div>`, `<script>` block, an
  element not yet closed, front matter) no longer ends a watched section; in doubt the section runs on. A map whose
  section held such a line may report stale once: re-read it and confirm it. (Replaced in fix round E4a: no line is
  interpreted; see `until` above.)
- **format** contract (fix round E1, VP-1): a Lean 4 proof names `theorem` (full name), `module` and `context`, and
  may list accepted `axioms`; all signed. A contract without them is refused, each field named: add them and sign
  again. The harness asks Lean itself what the theorem means (PF8): `run --engine lean4` builds the module, compiles
  the statement with the context modules only, and compares the two types as Lean expressions, lists Lean's axioms
  and replays the kernel on what the theorem rests on.
- **format** proof records: new `pin` (what Lean said: `ok`, `why`, `theorem`, `module`, `context`, `axioms`,
  `replayed`, `context_files`, and both types when they differ), `checker`; `axioms.count`. A Lean 4 record without
  `pin` fails the gate under the default settings: run `harness run --engine lean4` again.
- **format** `config.json` (VP-4): new setting `proof.require_run`, true by default: a typed-in proof exit code does
  not count, for any engine, nor a Lean 4 proof without Lean's own check. A person may set it to false; every report
  and every `gate` run then says so, and `lock --check` shows it. Projects that relied on `record --format proof`
  must either run the checker with `harness run --engine` or relax this setting.
- **format** engines (VP-5, VP-9): `smt` is built in (z3, cvc5; PF11). A `config.json` that declares an engine named
  `smt` is refused: remove the declaration (the built-in rules are stricter). `other` may not run `z3` or `cvc5`; use
  `smt`. Engine `other` with `--expect` needs the whole output to be that line.
- Bend (VP-13): the statement must be the property's `def`, not `main`, and `main` must reach it through calls.
  A contract whose Bend statement is `def main():` no longer ties: sign the property's definition instead.
- Verus and Kani scan (VP-7): the markers `assume(` and `admit(` became the whole words `assume` and `admit`, so an
  alias (`use kani::assume as precondition`) is caught. Records scanned with the old list fail the gate until
  recorded again (PF4). Not run against Kani or Verus.
- **format** `config.json` (VP-8): a declared engine needs at least one plain `forbid` marker and a success line
  (`expect` or `expect_all`) even when exit 0 means proved; its `checkers` may not be a launcher (`sh`, `env`, `node`,
  `python`, `echo` ...). A weaker declaration is refused, each missing part named (PF12).
- **format** `config.json` (D4): new setting `proof.unpinned`, `list` (default) or `refuse`. A proof no checker was
  asked about passes only as "accepted by the checker, NOT PINNED" and is named, with its files, in every report (PF10).
- Lean 4 scan (D8): `macro_rules`, `macro`, `syntax`, `notation`, `infix`/`prefix`/`postfix`, `elab`, `run_cmd`,
  `#eval`, `instance (priority`, `local instance`, `attribute [instance]`, `namespace`, `open`, `initialize`; they and
  `include`/instance `variable` count only when Lean was not asked. The instance `variable` marker now crosses blank
  and comment lines. The text reader of `#print axioms` (relaxed only) matches the exact name and fails on a
  repeated line (VP-3). `run` and `record` say at once when the gate will fail a passing checker run (VP-11).
- **format** `config.json` (fix round E1, VP-2): a declared engine needs `checkers`, the programs `run --engine` may
  start; new setting `proof.other_checkers` for engine `other`. `run --engine` refuses any other program (PF9). A
  declaration without `checkers` is refused with a message that names the field: add the checker you run.

- **format** maps (this repository's tooling): a gate step lists `passes`, the conditions of its lines that let the
  run through (MP1, MP6); `covers` must be non-empty and outside `maps/`; `title`, `question` and every `label` must
  be set; only the exact word `always` means always. `maps/index.json` keys add `.yaml` and `Jenkinsfile`.
- Maps: a watched section ignores `#` lines in code blocks and HTML comments, and a heading found twice is refused
  (MP8); MP9 fails outside Git; the pre-commit hook checks what is staged; `touched` says when it cannot tell, and
  lists exemption changes; `node tools/maps.mjs draw`; the protocol copies into another repository (`PORTABLE`).
- Showcase: recorded with relative paths, so a recording is reproducible and the test compares it byte for byte;
  keyboard access to every case and step. `harness help` lists `rev` and says what `--root` defaults to.
- `config.json`: an unknown or misspelt key, a section that is not an object, or a `null` value is now refused (CF1).
  A config the old version read may now be refused: the message names the key.
- **format** `quarantine.json`: each entry now carries `added` (the day), `via` (`terminal` or `no-terminal`) and
  `cases` (the test cases seen flaky). Older entries are refused, not migrated: a person lifts them and adds them again.
  A quarantine sets aside those cases only; the gate re-checks the 90-day cap (Q1, Q2).
- **format** `lock.json`: new field `quarantine_sha256`. A lock written before it counts as anchoring an empty
  quarantine, so an existing quarantine needs `harness lock` once, after a person reads it (LK2).
- **format** `lock.json`: new field `config`, the settings as locked, so `lock --check` and the gate name each changed
  key. A lock without it still reports a change, without the keys (W-5).
- **format** ledger result records: new optional field `rev_tops`, a digest per top-level entry of the repository, so
  stale evidence names what changed (W-8, X-10). `harness init` adds `reports/` and Python caches to `.gitignore`.
- **format** `gate.json`: new field `kept_retired` (key, title, by, reason); GATE.md lists retired kept cases (W-7).
- JUnit reader: a suite holding more cases than its `tests` count (jest-junit's `test.todo`) has its zero-time passes
  read as not run (JU9, X-1). A citation at the start of a suite name (node:test `describe` or parent test) covers the
  cases inside it that cite nothing (EV10, X-2). Playwright's `test.fail` is read as skipped (JU11). A bracket right
  after a test name is a parameter id and cites nothing (EV7, C5); `TestC1_a__` and `testC1_a__` cite C1.a (CT4, X-7).
- **format** ledger records: new optional field `ci_env`, the variable that marked a record as made in CI; Jenkins,
  Azure, GitLab, CircleCI, Buildkite, TeamCity and Bitbucket are recognised (X14, X-11). New CI templates for GitLab,
  Jenkins, Azure Pipelines and CircleCI (not run).
- `harness run` on Windows quotes each argument for cmd.exe (X15, X-15; not run on Windows).
- New reference `12-javascript.md`; `init` prints a JUnit recipe per detected ecosystem (X-5, W-9).
- **format** ledger result records: a case may carry `"passed_after_retry": true` (status `fail`). A case written more
  than once in one report (pytest-rerunfailures) is now one case; flake evidence is read across records only, so a
  ledger written before this change no longer yields flake evidence from a rerun inside one report (JU10, Q3, X-3).
- Proofs (Batch C, P-1 to P-13). **format** proof records: every proof recorded before this change fails the gate
  ("scanned with another marker list") until the checker is run and recorded again (PF4). New fields in a record's
  `proof`: `via` (`typed` or `run`), `scan_list_sha256`, `statement_why`, `output_checked`, `expect`,
  `output_sha256`, `axioms` (Lean), `command` and `ties` (run), and `found` per file; `files[].path` is now relative to
  the harness root.
- **format** new ledger record kind `waiver`: a person waives one scan marker in one file's exact content (PF5).
- **format** `config.json`: new section `proof.engines` (declared engines, CF3); `proof.forbid` keys must be engines
  (CF2), and `harness check` now checks the settings too.
- Contract: a Kani, TLA+ or Bend proof needs `bounds` (V12); a model proof's bridge needs oracle `specified`,
  `reference` or `relational` (V13). A contract the old version accepted may now be refused: `check` names the field.
- The statement tie is a declaration, not a substring (PF1); proof files must be inside the repository and not
  ignored, and the gate reads them again (PF2); `harness run --engine` records a proof; `--expect` is a whole line
  for proofs and `--expect-all` is new; `other` and `bend` need one (PF3). `--proof-file` takes a folder; Lean's
  `#print axioms` is read (PF6). `sign` and `MAP.md` show each proof's statement and engine (X16).

## 0.1.0 — 2026-12-07

First release.

- The `test-harness` Agent Skill: nine-step loop, thirteen references, five JSON Schemas, assets for AGENTS.md, CI and pre-commit.
- `harness` CLI (Node 18+, zero dependencies): `init`, `check`, `map`, `guide`, `record`, `run`, `keep`,
  `quarantine`, `sign`, `gate`, `lock`, `reuse`, `pack`, `capture`, `index`, `export-tnh`.
- Evidence readers: JUnit XML (pytest, Maven Surefire, Gradle layouts), PIT `mutations.xml`,
  mutation-testing-elements JSON, proof-checker runs with a per-engine scan for unproven assumptions.
- The gate: a pure function holding global laws G1-G7, with kept (regression) and calibration rails.
- Reuse: packs, `uses` / `novel` on every obligation, capture, export, and a starter pack with Java and Python examples.
- Packaging for GitHub Copilot (skill, two custom agents, three prompt files) and Claude (plugin, five role agents).
- Examples: the booking story in Python (run for real) and Java (not run where it was written).

Changed after four independent reviews (`docs/REVIEW.md`), before the first release:

- Evidence is tied to the content of the code, not the commit; the ledger is a per-run file and CI is the recorder that counts.
- The lock follows every append; signing, retiring, judging, quarantining and retracting need a terminal.
- New commands: `quarantine lift`, `record --format retract`, `pack export`, `lock --with-ledger`.
- New settings: `calibration.min_runs` (determinism), `evidence.uncited_failures`, `proof.forbid`.
- Options are never dropped silently; the same report is refused for different code; reports that cannot be read completely are refused.
- Philosophy made explicit ("engineer away the slop"): `references/00-why.md`, deterministic simulation, pre-commit analyzers, adversarial review and anti-slop lessons in the pack.

Added after a re-check against GitHub Copilot's documentation, before the first push:

- `harness init` creates the harness at the top of the repository from any folder (`--here` keeps it local), and
  says when the repository has no tests.
- Starting from zero: `references/11-starting-from-zero.md` and the `core/characterisation-first` pattern (36 items).
- `assets/copilot-setup-steps.yml` for the Copilot cloud agent; the Copilot section of `references/09-ci-and-agents.md`
  rewritten from GitHub's documentation; a test holds the published frontmatter rules.

- Maps: one diagram for every key skill, workflow and pipeline, written as data in `maps/`, drawn by `npm run docs`
  (SVG, a walkable block, `docs/maps.html`, a section of the README), bound to the text it describes by a digest,
  and checked by nine laws (MP1 to MP9) on every commit and in CI. Protocol: `docs/MAPS.md`.
- An interactive showcase, `docs/index.html`: seven example cases replayed from real runs of the CLI, recorded by
  `npm run demo` and re-run by a test; a switchboard of who does what; an honest "is it for you".
  New examples: `examples/day-one-python/` and a real failing report for the planted bug.
- An illustrated field guide, `docs/guide.html`, and its drawings in `docs/assets/`: banner, mark, four diagrams,
  verdict stamps and 24 icons. `npm run docs` builds them from `SKILL.md`, the code's vocabulary, `harness help` and
  the core pack; a test fails when they are stale.

Known limits are listed in `skills/test-harness/references/10-limits.md` and as holes in `docs/ONTOLOGY.md`.
