# What this harness cannot guarantee

Stated plainly, so nobody discovers them in production.

## About the gate

1. **It records; it does not run.** `harness record` stores what a report says. A hand-written report is accepted.
   The defence is who records (CI, from its own run), not the file format.
2. **The signature is a statement, not a proof of identity.** Every act only a person may do refuses without a
   terminal: `harness sign`, `harness lock` (writing it; `lock --check` is open to all), `quarantine add`,
   `keep retire`, `record --format judgement`, `record --format retract`, `record --format waiver`,
   `record --format failfirst` (a report file the harness did not see made; `run --fail-first` is open to all) and
   `attest --from-ledger`. "A terminal" means standard input is one: a pseudo-terminal (`script -qc "..." /dev/null`,
   `expect`, an agent's terminal tool, an IDE's integrated terminal) passes, and the record says `via: terminal`
   (V2A-6). **The tool cannot tell a person from an agent that has a terminal.** That is true of `harness sign` and of
   `harness lock` alike: an agent with a terminal can sign, and can type the number `harness lock` asks for. Anyone who can edit
   `.harness/` can also write a signature block, a lock, a quarantine entry or a record by hand. The defence is code
   review on those files (`CODEOWNERS`) and `harness lock --check` in CI: a human reads the changes to `.harness/` in
   the pull request. Nothing in the harness replaces that reading. The environment switch
   `HARNESS_SIGN_NONINTERACTIVE=1` exists for tests and demos; whatever is done through it is marked, and the gate
   report says so.
3. **The gate settings are not signed.** Anyone can relax `.harness/config.json`. Every gate report prints the
   settings in force, and `harness lock --check` reports a change since the lock. It is not refused: a person accepts
   it with `harness lock`, which lists each setting changed, with its old and new value and "relaxed" where the new
   value is weaker, and counts it in the number the person types. A first lock (no `lock.json` yet) has nothing to
   compare with and lists no setting.
4. **The chains are tamper-evident, not tamper-proof.** Editing a line, or deleting one from the middle, breaks the
   chain. Once a lock exists it follows every `keep add` (and every `record`, with `--with-ledger`), so deleting lines
   from the end leaves the lock pointing at a record that is gone. Someone who rewrites the chain *and* `lock.json`
   consistently is caught only by Git: the lock is committed, and its diff is reviewed. By default the ledger is a
   per-run file and is not anchored at all; what makes it trustworthy is that CI writes it.
5. **A commit means "nothing recorded contradicts the signed claims".** It does not mean the claims are the right
   ones, or that the checks are good. Calibration and review narrow that gap; they do not close it.
6. **The proof scan and the statement tie are tripwires, not proofs of soundness.** They read the proof source as
   text with each engine's comment and string rules: they catch the honest mistake and the lazy shortcut, not a
   determined attempt (metaprogramming that builds `sorry` from pieces, a macro defined in a file you did not pass
   that discards a declaration). See `06-proof-lanes.md`, "Honest limits".
7. **"Recorded in CI" is read from environment variables anyone can set** (`CI`, `GITHUB_ACTIONS`, `JENKINS_URL`
   and the like). It is a statement, not proof: what makes a record trustworthy is that CI's own job made it.
8. **The CI templates other than GitHub Actions were not run.** GitLab, Jenkins, Azure Pipelines and CircleCI
   templates were written from each host's documentation. Try one on a branch first.
9. **`--as-of` and `--rev` are trusted inputs.** They exist so reports can be reproduced. In CI, do not pass them.
10. **The revision is the content Git tracks or would track, outside `.harness/`.** A report or a scratch file
   written into the repository after recording makes the evidence stale: ignore build and report folders. And the
   other way round, what Git ignores is outside the evidence: a file matched by `.gitignore` or
   `.git/info/exclude`, and the target of a symbolic link that points outside the repository, can change without
   the revision moving. Files marked skip-worktree or assume-unchanged are hashed anyway. A checked-out submodule
   counts by its own content, read with its own ignore rules; one that is not checked out counts by its commit id.
   CI on a clean checkout is the real defence.
11. **A record in `.harness/attested.jsonl` is a statement, not a proof of identity, the same as the signature.**
   Judgements, reviews, fail-first records, waivers, retractions and the flake evidence of a quarantine reach CI
   through that committed file, and count only while the committed lock anchors it exactly. So the file is exactly
   as trustworthy as the lock: anyone who can edit `.harness/` can write a record into it by hand, with a correct
   id, and anyone who can write `lock.json` can make the lock anchor it (the lock is a digest a script can rewrite).
   The defence is the same as for the signature: code review on those files (`CODEOWNERS`) and
   `harness lock --check` in CI, which lists each record added or removed since the lock. No command but
   `harness lock` moves the lock over a record, whatever its kind and however it was made (V3-1): a record counts only
   after `harness lock` has listed it in full and someone at a terminal typed how many changes it listed. As item 2
   says, that someone may be an agent with a terminal: the harness cannot tell. A hand-written line can claim to have
   been made at a terminal, by any name, so the person reads the diff too. A reviewer's name is a statement too: the
   tool cannot verify who a reviewer is. Names are compared after Unicode normalisation (NFKC), with format characters
   such as a zero-width space removed, ignoring letter case and spaces, so `Bob`, `Bob` with a zero-width space and a
   full-width `Ｂｏｂ` are one reviewer for `min_reviewers` (V3-9); a letter from another script (a Cyrillic `о`) makes
   another name, and anyone can invent a name anyway. A judgement or a
   review counts only for the code it was made for, so it is made again after the last code change. After a merge,
   a person locks again, shown each record added or removed; the listing is never cut. Records an older version left in the local
   ledger count only at the desk until a person runs `harness attest --from-ledger`; the local ledger is not
   anchored, so such a record may have been appended by hand, and the person reads each one the command lists before
   typing `copy`. At the desk the original and its copy are both read (a copied review weighs twice there; CI reads
   only the copy). A
   required fail-first and mutation can be met without the file too: a mutation run CI makes itself counts.
   A fail-first record "observed" by `harness run --fail-first` means the harness ran that command and saw it fail:
   the command is in the record and in every report, but the harness cannot tell a real test from a script that
   writes a failing report and exits 1, so a person reads the command when they lock: `harness lock` shows it,
   with its exit code and the code it ran on (V3-2). A fail-first record made at the code being gated does not count (V3-3): the harness runs
   the command on the working tree as it is, so a person puts the old code in place first. One "attested" by a person is
   their word. When its `--base-rev` names a commit, the harness stores the revision the gate reads from that commit and
   refuses it when that is the code being gated (V4L-2); a `--base-rev` that is not a commit (a planted bug described
   in words) is kept as typed, and `harness lock` shows the base of every fail-first record. Every report of an
   attested one says "attested by <who>, not observed". A fail-first record counts only for the
   contract version it was made for: after a claim is re-signed, the check must be seen failing again (on the old
   code, or against a planted bug), or killed by a mutant.
12. **One report is one run only byte for byte.** The same bytes count once toward `min_runs`; a rerun is trusted to
   be a rerun. A report edited by one byte, or one run's per-class files recorded in separate commands, counts as more
   than one run (VA-10). CI recording its own runs is the defence.
13. **Outside Git there is no revision.** The latest recorded run of each check is the one judged, and the report
   says the evidence is not bound to the code.

## About what a report can say

A report is all the harness sees. Where a runner writes two different things the same way, the reader cannot tell
them apart. It then reads the case as not passed, or says plainly that it cannot know.

1. **jest-junit writes a `test.todo` as a passing case.** The reader sees it only because the suite then holds more
   testcase elements than its `tests` count. Every case of that suite that took no time is read as not run
   (skipped), real tests included. Keep todos out of the recorded run.
2. **A retry is seen only when the report shows it.** pytest-rerunfailures writes each attempt, leaves the reruns out
   of the suite's count and writes the failed attempts as passes: in a pytest report whose suite holds more elements
   than it counts, the attempts are read as one case, passed after retry, not a pass. Elsewhere tests with one title
   are separate tests (jest and vitest `each` without a placeholder, a mocha loop, node:test tests at the top of a
   file, which its report writes outside any suite): any of them failing fails, and passes are passes. The reader knows the tool by the report's root name (`pytest tests`, `jest tests`). A report
   whose suite holds more elements than it counts and whose root names another tool, or jest's renamed with
   `JEST_SUITE_NAME`, is read both ways (repeated names as reruns, zero-time passes as not run): it fails closed, and
   real tests may be read as not run. A rerun plugin that counts every attempt and writes the failed ones as passes
   would not be seen; none is known (Surefire, Gradle and nextest mark the failed attempt). Surefire, Gradle and cargo-nextest write `flakyFailure` and `rerunFailure` (the
   same). vitest `retry`, Playwright `retries` and jest `retryTimes` write a test that passed on a later attempt as a
   plain pass: the reader cannot know. Record with retries off.
3. **A known-failing marker is a pass in some JavaScript reports.** jest `test.failing` and vitest `it.fails` are
   written as plain passes: do not cite an obligation in one. Playwright's `test.fail` carries a marker and is read
   as not passed. mocha-junit-reporter leaves skipped tests out unless `includePending` is set.
4. **Go, Rust, PHP, Ruby and .NET recipes are from each tool's documentation.** Their reports in the test fixtures
   are hand-written in the documented shape (Go: from a real `go test -v` run). Only Python, the JavaScript runners
   in `12-javascript.md`, Gradle with JUnit 4 and cargo were run by a reviewer.

## About this release

1. **Python is exercised for real.** The example suite runs under pytest and Hypothesis and its report is a test fixture.
2. **Java is not.** The Surefire, Gradle and PIT readers are tested against hand-written fixtures in those layouts.
   The Java example project was never built where this was written (no access to Maven Central); its main sources
   compile.
3. **Mutation-testing-elements** (Stryker family) input is tested against a hand-written document.
4. **The tnh export** was run through the tnh binary by hand (one committing and one rejecting example agree). It is not exercised in CI.
5. **Copilot and Claude packaging** follows their published conventions. On 7 December 2026 it was checked against
   GitHub's documentation for skills, custom agents and prompt files and against the Agent Skills specification,
   and a test now holds those rules. It has still not been exercised inside a live Copilot or Claude session,
   and `gh skill publish --dry-run` was not run (it needs GitHub CLI 2.90). Records made by the Copilot cloud
   agent are marked as recorded in CI, because its environment is an Actions runner. In a Claude plugin install, the role agents are told to load the skill and use
   its folder; whether a plugin-relative path variable is substituted in agent files was not verified.
6. **No law of the gate is machine-proven.** The gate's laws are held by example and seeded generated tests
   (`docs/ONTOLOGY.md` in the agentic-test-harness repository lists each law, its tier and its test). A Lean or Bend model of `decide` is an open hole.
7. **The JUnit reader is a tokenizer, not an XML parser.** It handles the layouts above, comments and CDATA, and
   refuses a file when it cannot account for every `testcase` element. Exotic XML (DTD entities, namespaces on
   `testcase`) is refused, not guessed at.
8. **Windows is untested.** The code avoids POSIX-only calls, and CI runs on Windows, but nothing here was run there.
   On Windows, `harness run` starts the command through cmd.exe with each argument quoted and escaped (the rule
   the cross-spawn package uses; twice for a `.cmd` or `.bat` shim). A test checks the command line it builds;
   it was not run on Windows.

## About proofs

1. **The threat model of the Lean pin (PF15).** The pin (Lean's own check of what a Lean 4 theorem means) holds
   against an author who is careless or cuts corners: a weaker theorem, a hidden hypothesis, a `macro` or instance
   that changes what the text means, an axiom, `sorry`, `native_decide`, a module built without the kernel, a stale
   compiled file, a module named like the harness's or like Lean's own. It holds against every attack file in this
   repository's fixtures and in the verifiers' replay lists (BUILD-LOG, fix round E4b). **It does not hold against
   a project that attacks the checker while it is being built.** Building Lean code runs the project's code with the
   rights of whoever builds: a `run_cmd`, an `#eval`, an elaborator or a lakefile script can change the files the
   check reads, on the same machine, before and while Lean is asked. Nor does it hold against a context module
   written to attack the check while it runs: reading the statement imports the context, so its notation, macros,
   elaborators and printers run inside the check program (V3P-1). No check that shares the filesystem with the
   build can be made airtight. Lean and Lake are trusted once they pass the checker rule (PF16: not a file of the
   repository, not a script); a compiled wrapper installed outside the repository is trusted with them. The
   defences for that case:
   1. A person reads the lakefile, the context modules and the project modules the proof and the context import
      (the harness finds them from their import lines as it reads them, never from what the build or the check
      reports; an import with a name part in «» that is not a plain name makes the proof NOT PINNED); every gate
      report lists them with their hashes. The list is the harness's reading, not a record of what Lean read: a
      project written to attack the check can make Lean read a file it does not name, so for such a project the
      list is not complete. A person who signs a contract signs for its context modules as the
      statement's vocabulary.
   2. The tripwire (PF14, `06-proof-lanes.md`): it reads the files of 1.1 as the harness found them (a file Lean
      read that is not among them is not read) for known spellings of code that runs while a
      module is built or checked (`#eval`, `initialize`, `run_cmd`, `run_io`, `meta if`, elaborator attributes,
      `IO` names, `unsafe`, `@[extern]`, an IO action applied to `()`, an import of `Lean` or `Lake`, the lakefile
      settings listed there). Such code makes the proof NOT PINNED until a person waives each marker for the exact
      file. It is a tripwire, not a guarantee: code written to avoid every spelling is not found, nor is code that
      changes the toolchain or the check program while it runs. Known gaps: a waived `require` lets the dependency's
      code run unscanned (dependencies are read only as the lakefile and lake-manifest.json pin them); build-time
      code that hides through a race (it rewrites a source during the build and puts it back before the harness
      looks again) was not shown to work, and is not ruled out; a stopped leftover process is looked for on Linux
      only, by working folder, environment and command line, so one that changes all three escapes.
   3. An isolating judge. Lean FRO's Comparator (github.com/leanprover/comparator; since Lean 4.35 `lake
      comparator` in Lean itself) builds the untrusted solution in a sandbox and compares it with a trusted
      challenge file. It needs `landrun` (a Landlock sandbox) and `lean4export`, and even it assumes the challenge
      file's imports and the lakefile are trusted. Its README also assumes that the
      solution and other possibly adversarial files were never compiled before it runs, and runs it under
      `systemd-run` against a known landrun flaw; the harness's flow builds the project first, so it does not meet
      that assumption. In fix round E4b it was built here (the head of its repository,
      which needs Lean 4.35.0) and run on one honest proof (accepted) and one attack of the
      verification (a `macro_rules` that turns `=` into `True`: refused, "statement does not match"), but with
      `landrun` replaced by a pass-through, because landrun could not be built here (its Go modules come from
      golang.org and kernel.org, which the network refused). Its sandbox was therefore not run, and it is not a
      supported engine of the harness.
2. **What `proven` promises, per engine.**
   1. Lean 4 (with `proof.require_run`, the default): the theorem named in the contract, declared in the module
      named, has exactly the type of the contract's statement read with the `context` modules only; the kernel
      accepted it and, again, everything it rests on outside Lean's own library; it rests on no axiom beyond
      `propext`, `Classical.choice` and `Quot.sound` other than those the signed contract lists. What it does not
      promise: that the context modules define the statement's words as the claim needs. A person reads them, and
      the project modules they import, in full; every gate report names them with their hashes. Their words must
      be defined in the repository (item 2.4), and their notation shapes how the statement reads (item 2.5). Nor does it hold
      against build-time code (item 1). Lean and Lake themselves are trusted. Not run with Mathlib: the copy is
      built from source on every run (dependencies are linked, not rebuilt), and its cost on a large project, and
      the tripwire on Mathlib's own house style beyond a small imitation, were not measured.
   2. For SMT, contradictory assertions (`(assert (> x 0))` with `(assert (< x 0))`) make the solver say `unsat`
      for any claim; no scan can see that (only a literal `(assert false)`, also annotated `(! false :named h)`, is
      caught). An SMT file is a model a
      person reads in full.
   3. Every other engine (Verus, Kani, Dafny, TLA+, Bend, SMT, declared engines, `other`) and Lean 4 with
      `proof.require_run` false: the checker's own program ran (or, when relaxed, an exit code was typed in) and its
      output said proved; the statement's text is a declaration in the proof files; the scan found no marker. The
      scan and the tie read text: they catch the honest mistake and the lazy shortcut, not a determined attempt (a
      macro that changes what the statement means, metaprogramming that builds `sorry` from pieces). A person reads
      the proof file.
   4. **A statement whose words come from a dependency package cannot be pinned (V3P-5).** When a context module
      is, or imports, a module of a package Lake fetched (Mathlib is the usual one), the statement is read with
      files outside the revision, which the pin does not cover: the proof passes only as NOT PINNED (it fails under
      `proof.unpinned: refuse`), the pass says why, and no waiver changes it. What would lift it: pinning against
      the dependency at the revision `lake-manifest.json` names, its sources hashed and listed like the project's.
      A package required with a `path` outside the repository is refused (V4P-2), even when only the proof module
      imports it and the statement uses Lean's own words alone: Lean reads it from outside the copy the harness
      builds. `run` says so and what to do: move the package into the repository, or have Lake fetch it from Git.
   5. **A context module's own notation shapes how the statement reads (V4P-3).** An `infix`, `notation` or
      `macro` in a context module, with no build-time marker, can make the statement's text mean something else,
      and the pass shows the statement in that notation (`infix:50 (priority := high) " = " => Ne` shows
      `n + 1 = n` for `n + 1 ≠ n`). Lean checks the meaning the context gives; the shown form checks nothing. The
      context file is listed with its hash, and reading it is part of what a person signs for when they sign for
      the context modules.
3. **Rules not run against the real checker.** Verus, Kani, Dafny and TLA+/TLC were not available. Their comment
   rules, declaration shapes (`verus!`, `#[verus_verify]`, `#[kani::proof]`, a Dafny body, a TLC `.cfg`) and escape
   hatches were written from each tool's documentation (and, for Verus, the `verus_builtin_macros` source) and tested
   on source files only. The Verus recipe in `06-proof-lanes.md` was not run. The starter lists for declared engines
   (Coq/Rocq, Isabelle, CBMC) were not run. Run for real: Lean 4.15.0 and Lake, z3 4.x and 5.5, Bend 0.2.38 with HVM
   2.0.22. A built-in engine's checker must be a program, not a script: a `tlc` or `apalache-mc` wrapper script is
   refused (call `java -cp … tlc2.TLC`). The checker's version is the line it prints for `--version`, as printed.
4. **A typed-in exit code is a statement, not an observation.** `record --format proof --exit-code` stores the
   number it is given. It counts only when a person sets `proof.require_run` to `false`; every gate report then
   lists such proofs as typed in, in CI or not. `harness run --engine` runs the checker itself. The same holds for
   tests: a pass recorded with `record --format exit --exit-code 0` counts only when a person sets
   `evidence.require_run` to `false` (EV11); `harness run` runs the command and keeps a digest of what it printed.
   `harness run` still trusts the machine it runs on: CI running it from its own checkout is what makes it evidence.
5. **"Inside the package the command builds" is not "imported by it".** `run --engine` accepts a proof file that is
   only inside the Lake package or Cargo crate that `lake build`, `cargo verus` or `cargo kani` builds. A file the
   build does not import is then not checked. The record marks such files `package`; name files in the command when
   you can. (For Lean 4 with its own check this does not apply: the harness builds the proof module itself.)
6. **Relaxed, the Lean axioms check is only as good as its output.** With `proof.require_run` false and no Lean
   check, the `#print axioms` line is read from the checker's output, which the proof file can also print: two such
   lines fail the proof, one forged line printed instead of Lean's cannot be told apart. Without the line a pass says
   "axioms NOT checked".
7. **Bend has no proof mode.** A Bend "proof" is an exhaustive check over the domain in `bounds`. The harness cannot
   see whether `main` really walks that domain, nor that it returns the check's answer: a person reads it. A
   program that prints (`IO`) is a marker.
8. **A declared engine is scanned as plain text.** The harness does not know its comment rules: a word in a comment
   is flagged (a person can waive it), and the statement tie checks only whole-name boundaries.

## About testing with agents

1. An agent that writes the code and the test can make both wrong in the same way. Roles and fences reduce this;
   only a person reading the contract removes it.
2. Generated tests sample. A pass says the sampled inputs held.
3. A mutation score is relative to the operators used. High scores with a narrow operator set mean little.
4. Browser checks are the least stable evidence there is. Keep them few and tied to acceptance lines.
