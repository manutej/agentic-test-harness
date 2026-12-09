# Independent review record

Every check below was done by an agent that did not write the code it checked, working from the repository alone.
The author fixed what was confirmed; nothing here was reviewed by the one who wrote it.

## Before the build

| Lane | Question | Outcome |
|---|---|---|
| L1 frontier | What does current practice add that the design lacks? | Reported. Adopted: kill attribution per obligation, oracle approval, proof statement lock and scan, role fences, flakiness by recorded disagreement, fail-first, reviewer independence. Declined: autonomous assertion repair, auto-formalisation, a metamorphic-pattern engine. |
| L3 completeness | Is the layer model right and complete? | Reported. Changed the model: `scope` × `depth`, regression as the `kept` rail, calibration as a rail, `oracle` and `quality` added. |
| L2 Copilot, L4 tooling, L5 craft, L6 ontology | — | **Did not report.** Copilot folder conventions were checked by the author against GitHub's documentation instead. |

## After the build

### V1: code review of the core

Verdict as delivered: *"Do not merge yet. The pure core held up: canonical JSON, chain verification, contract
validation and `decide` gave no wrong answer under probing. The defects sit where the outside world enters."*

| Finding | Severity | Status |
|---|---|---|
| Started through a symlink (npm `bin`, `install --link`), the CLI ran nothing and exited 0 | P1 | Fixed (X6) |
| `--k=v`, values starting with `--` and typo'd options were dropped silently, so a check passed without its condition | P1 | Fixed: flag table, unknown options refused (X5) |
| The revision digest was cut at about 1 MiB of git output; an edit could leave the revision unchanged | P1 | Fixed: content hash of every changed or untracked path (EV8) |
| Surefire `flakyFailure` / `flakyError` read as a clean pass | P1 | Fixed (JU7). The element meaning is from the reviewer's knowledge of Surefire; no real rerun report was available |
| The tnh export could be all-green while the gate rejected | P1 | Fixed (TN4), and then checked against the tnh binary |
| G4 was worded wider than enforced: config, `keep retire`, `judgement` and the sign switch could flip a reject with no terminal | P2 | Fixed where a tool can: retire and judgement need a terminal; the switch marks what it did and the gate reports it; settings are printed and anchored by the lock. The rest is HOLE-SIGN and HOLE-CONFIG |
| `appendChain` corrupted the chain on a missing final newline and under concurrent writers | P2 | Fixed (CH7, CH8) |
| The lock anchors only what existed when it was written; no lock was silent | P2 | Fixed: the gate says "NO LOCK" and says when newer records are not anchored |
| Unknown mutation statuses inflated the score | P2 | Fixed (EV5) |
| Outside git, fail-then-fix read as a flake for ever; a mistyped command was recorded as evidence; a removed claim made the gate invalid | P2 | Fixed (latest run judged outside git; X8; contract-scoped evidence) |
| Revision moved on `git add`; ignored `showUntrackedFiles`; missed sibling folders | P2 | Fixed (EV8) |
| Citations: adjacent ids lost; pytest parametrize ids refused a whole report; retired kept keys blocked recording; uncited failures only counted | P2 | Fixed (EV7, CT1; uncited failures are recorded and reported) |
| A test case the tokenizer could not read vanished with its failure | P2 | Fixed: element count cross-check (JU8, X7) |
| A proof record was not tied to its statement; scan misses | P2 | Fixed: the statement's text must be in the proof source (EV9); wider scan |
| Windows: commands are `.cmd` shims | P2, suspected | Shell used on Windows; **not run on Windows** (HOLE-WINDOWS) |
| Malformed state files crashed with exit 1; `gate | head` crashed | P3 | Fixed (X1) |
| Law ids in code comments differed from the ontology; test gaps | P3 | Fixed; tests added (parseArgs, export, retire, judgement, reruns, append, large diff, known-answer vectors) |
| `source()` hashed decoded text; lock digest covered the pack index only | P3 | Fixed |
| Not changed | P3 | `canon` accepts sparse arrays and `Date` (unreachable from parsed JSON); the tokenizer is quadratic on unterminated comments; `--as-of` defaults to the UTC date |

### V2: fail-open hunt on the gate

Verdict as delivered: *"The deterministic `decide()` core is sound: every attack that reached it through honest
inputs was rejected. The leaks are all at the edges `decide()` trusts."* The reviewer attacked a tree that was
being fixed under them, and re-ran every finding against the build of the moment.

| Finding | Severity | Status |
|---|---|---|
| The lock was a ceiling, not a floor: records added after `harness lock` could be deleted back to the locked length | silent | Fixed (LK1): every append moves the anchor, and the anchored head must be the last record |
| The revision trusted Git's idea of "changed": `skip-worktree`, `.git/info/exclude`, ignored files, code under `.harness/`, links to outside | silent | Partly fixed: skip-worktree and assume-unchanged files are hashed; nothing but harness files may live in `.harness/`. Ignored files and outside links are HOLE-BOUNDARY |
| Flake evidence could be fabricated at an invented `--rev`, then every red quarantined | visible | Fixed: records made with `--rev` are marked and are not flake evidence; quarantining needs a terminal; at most 90 days |
| A reviewer name could inject a heading into `GATE.md` | report | Fixed: control characters are refused in option values; names are escaped in the report |
| A signed contract of candidate claims only gated nothing | design | Fixed (V15) |
| Exit 1 where 3 was due: `engine: "toString"`, dangling link in `packs/`, a folder where a file should be | robustness | Fixed |
| `--rev` and `--as-of` are unauthenticated overrides | design | Not changed: HOLE-OVERRIDE. Marked and reported |
| The proof scan is a text search (`stop`, a `sorry` in an imported file, a statement only in a comment) | design | Not changed: stated in `06-proof-lanes.md` and `10-limits.md` |
| The shipped CI workflow recorded a report file that could have been committed | design | Fixed: the workflow empties its report folder and fails when the test tool wrote none |
| Relaxing `config.json` was caught only by a committed lock | design | Settings are printed in every report and anchored by the lock: HOLE-CONFIG |
| "CI records, CI gates" is the only safe mode | design | Adopted as the default: the ledger is a per-run file, the report says which results were recorded outside CI |

### V3: cold-start usability

Verdict as delivered: the lenient path worked cold, *"`GATE: COMMIT` on the first attempt"*, in an estimated 15 to
25 minutes; the strict path did not.

| Finding | Severity | Status |
|---|---|---|
| A quarantine could not be ended | blocker | Fixed: `harness quarantine lift` |
| Strict mode could not be satisfied by a check the old code already passes | blocker | Fixed: a killed mutant counts as "seen failing"; `--killing` for tools that report counts only |
| The green gate died on `git commit` | major | Fixed (EV8): evidence is tied to the content of the code, not the commit |
| Two different tests of one obligation, one red, were called "flaky" and could be quarantined | major | Fixed: a flake is the same case passing and failing |
| A mistaken record could not be corrected | major | Fixed: `record --format retract`, by a person, named in the report |
| From a subfolder the advice created a second `.harness/` | major | Fixed (X10) |
| `check` passed a contract the gate later called invalid (`uses`) | major | Fixed: `check` resolves `uses` and suggests the nearest item |
| `guide <word>` did not define everyday words | major | Fixed: aliases and idea words |
| `map` said "Signed holes" on an unsigned contract; quality was never shown | major | Fixed |
| An invented review lens counted | major | Fixed: a lens is an installed rubric |
| Tests that missed their id were counted, not named | major | Fixed: named, with a hint |
| `install.mjs --help` installed | major | Fixed |
| README showed no contract and did not link the format; jargon before explanation ("solid", tau, bins) | minor | README shows a contract and links the run; "solid" became "grid" in the CLI and reports; glossary extended. Not all jargon is gone |
| Not changed | minor | `--as-of` defaults to the UTC date; broken JSON reports the parser's message, not a line number in every Node version |

### V4: packaging, reusable content, honesty

Verdict as delivered: *"Do not share with the team yet. The packaging shape is right"*, with four blocking findings.

| Finding | Severity | Status |
|---|---|---|
| The installer did nothing, silently, through a symlinked path | P1 | Fixed (X6) |
| Sharing a captured pack overwrote the receiver's own pack; `capture --pack core` hid the shipped items | P1 | Fixed (PK6-PK9): `pack export`, refusal of `local`, no silent drops |
| README: a stale report re-recorded after a code change gave COMMIT | P1 | Fixed (X9) |
| README: self-review was only caught with `--author`, which no documented command passed | P1 | Fixed: every documented command passes it; without it, required review fails and optional review says "independence unknown" |
| Two Java snippets would not run (PIT without its JUnit 5 plugin; jqwik list without a provider) | P1 | Fixed in the references and the pack. **Still not executed** |
| The npm package omitted the Copilot files | P2 | `files` removed: the repository is not published to npm |
| Claude role agents were told a path that does not resolve in a plugin install | P2 | Reworded: load the skill and use its folder. `--target claude` now installs the agents. Unverified in a live session |
| Search matched whole words only | P2 | Fixed: near words and item bodies |
| The team half of the reuse loop was missing | P2 | Partly fixed: `check` validates `uses`, unknown `pack` subcommands are refused, versions are printed, deprecated citations are reported. No command moves one item between packs |
| "Commit all of `.harness/`" conflicted on the first two branches | P2 | Fixed: the ledger is a per-run file; `init` writes the `.gitignore`; kept-case conflicts are documented |
| 3 of 30 pack items contained code | P2 | Every relation now has a worked example in Python and Java; Selenium and REST Assured examples added. Patterns remain prose |
| The Python example used the strategy the pack forbids | P2 | Fixed; the sample report was regenerated |
| Polish | P3 | Done: SKILL metadata, `init` detection and step order, PIT scope, mutmut wording, jqwik `@Example` in the Java example, Windows junction. Not done: `pack-skill` script, `.vscode` files, a strict frontmatter validator in CI |

## Copilot re-check, 7 December 2026

Done by the author, not by an independent reviewer: the packaging was compared with GitHub's current documentation
(skills, custom agents, prompt files, the cloud agent's setup steps) and the Agent Skills specification, then the
skill was installed into an empty scratch repository and driven from a subfolder.

| Finding | Severity | Status |
|---|---|---|
| `harness init` typed in a subfolder created a second harness there, so the next command from the top found none | P1 | Fixed (X10): `init` goes to the top of the repository; `--here` for a package that wants its own |
| A repository with no tests got a starter contract and no guidance | P2 | Fixed: `init` says so and names the next two commands; `references/11-starting-from-zero.md`; `core/characterisation-first` |
| The cloud agent has no terminal, so the loop stops at signing with no documented way on | P2 | Documented in `references/09-ci-and-agents.md`: sign before assigning, or sign on the agent's branch |
| Records made by the cloud agent are marked "recorded in CI" (its environment is an Actions runner) | P2 | Documented as a limit. Not fixed: the CLI cannot tell the two apart |
| Nothing prepared the cloud agent's environment with the team's test tools | P3 | Added `assets/copilot-setup-steps.yml` |
| Frontmatter of the skill, the two custom agents and the three prompt files | none found | Meets the published fields and limits; `tests/docs.test.mjs` now holds them |
| `allowed-tools` is absent, so Copilot asks before running the CLI | by design | Documented, with the reason |

## Review round 5, 8 December 2026

Five independent reviewers (contracts, proofs, contexts, workflows, recent changes) read the repository at `58d24ef`.
Each finding was rebuilt by a builder that did not review it: reproduced with a failing test first, then fixed.
The decisions taken before the build are in the plan: each fails closed and is easy to reverse.

### Batch A: the gate and the contract

| Id | Finding | Severity | Status |
|---|---|---|---|
| C1 | A misspelt or wrong-typed setting was dropped and the lenient default applied | P1 | fixed (CF1) |
| C2 | One report recorded twice counted as two agreeing runs | P1 | fixed (G3: runs are distinct report files; `record` says when a file is the same run) |
| C3 | A named judge's failing judgement was erased by anyone's later pass | P1 | fixed (PJ1: a failing judgement is a veto until retracted; another judge is named every time) |
| C4, W-1 | A quarantine hid any failure of its obligation, after code changes; a hand-written `quarantine.json` skipped the 90-day cap and the lock | P1 | fixed (Q1, Q2, LK2: cases not obligations; cap re-checked by the gate; `added`, `via` and `cases` required; the lock covers it) |
| C6, X-8 | A mutation-elements or fail-first report left from earlier code could be recorded again | P2 | fixed (X9 applies to every report file) |
| C7 | A contract held only by holes committed with nothing checked | P2 | fixed (G3, decision 1). Not taken: a maximum horizon for holes; a hole is signed by a person, and its date is in the signature |
| C8 | Retraction had no law and could take back a failing hard-stop result; a mistaken retraction was permanent | P2 | fixed (RT1-RT3) |
| C9 | Outside Git, a failed run and a later passing run counted as two agreeing runs | P2 | fixed (G3: only the trailing passing runs count) |
| C10 | Oracle `judged` needed no person; the other oracles are labels the gate never reads | P2 | fixed (V10, decision 3: `judged` needs `approved_by`; the others are stated as descriptive) |
| C11 | The schema and the validator disagreed in both directions on 24 of 31 shapes and 242 of 4000 random obligations | P2 | fixed (V16, V11, PK1; schema tightened). Re-run of the reviewer's differential: 0 of 4000 random obligations differ; 4 hand cases still differ by design (a cross-reference or a date when formats are not asserted), named in the schema's description |
| W-5 | Relaxing `generated.require_seed` (and three other settings) left no trace; a changed setting was never named | P2 | fixed (G6: every setting printed; the lock records the settings and names each changed key) |
| W-7 | A retired kept case disappeared from GATE.md | P2 | fixed (G5: listed in the rails line and the notes, with who and why; `kept_retired` in gate.json) |
| W-8 | Stale evidence never named the file that changed, and `init` set the trap | P2 | fixed: results record a digest per top-level entry (`rev_tops`) and the gate names what changed; `init` adds `reports/` (and Python caches) to `.gitignore`; capture examples keep drafts outside the repository |
| X-10 | Gate output redirected into the repository rejected its own green, naming no file | P2 | fixed with W-8 (the new file is named), and documented in `09-ci-and-agents.md` |
| X-6 | Any skipped case rejects its obligation, but the docs said only an all-skipped one does | P2 | fixed (decision 2: the behaviour stays; `04-python.md`, README and the showcase corrected; a gate test pins 2 pass + 1 skip) |
| X-9 | Two `init --here` harnesses in one repository made each other's evidence stale | P2 | fixed (EV8: another package's harness files are outside the revision; any other file under a `.harness/` folder still counts). Not built: a per-package `revision.paths` setting, a design choice left open |
| R-8 | `init` said "No tests found" for Go, Django, Rust, Kotlin and modern JavaScript tests, and counted a virtualenv's | P2 | fixed (X10: wider names, `tests/*.rs`, folders with `pyvenv.cfg` and vendored code skipped; the message says what it looked for) |
| R-9 | Looking for `.harness/` crossed the repository boundary and used an outer project's harness | P2 | fixed (X10: the walk stops at the top of the Git repository; outside Git it still goes up) |
| C12 | G7's test shuffled an all-green ledger only | P3 | fixed (the G7 test also shuffles failing results, a mutation run and an uncited count; the reviewer's mutant M19 now fails it) |
| C13 | Nine behaviours had no law | P3 | fixed: laws GD1, EC1, MU1, FF1, UC1 pin what was by design; X11 changes one (`--rev unversioned` refused inside Git); flake evidence is in Q2, latest judgement in PJ1, retraction in RT1-RT3 |
| C14 | Smaller issues: hard-stop quarantine accepted by the CLI; a failing judgement misreported; self-review missed "Alice"/"alice"; lens ids not namespaced; decision not tied to exit in the schema; proof fields missing from the record schema | P3 | fixed except item 4. Deferred: namespacing lenses and weights as `<pack>/<item>` changes recorded reviews and every config's `weights`; it needs a decision on migrating them |
| X-12 | A path holding a line break moved the revision on `git add` | P3 | fixed (EV8: its blob id is computed as git computes it) |
| X-13 | In a submodule, ignored build output moved the revision and an untracked source did not | P3 | fixed (EV8: a checked-out submodule counts by its own content, read with its own ignore rules) |
| X-14 | A read-only `.harness/` turned the decision into exit 3 | P3 | fixed (I5: the gate notes the file it could not write and exits with its decision) |
| R-13 | Gate and contract tests missed boundaries and the order in which verdicts win | P3 | fixed (tests pin expiry days, product determinism, one uncited or anonymous result, a negative weight, an empty approver or novel, a static bridge; the order is GD1) |

### Batch B: report readers, other ecosystems, CI

| Id | Finding | Severity | Status |
|---|---|---|---|
| X-1 | jest-junit wrote a `test.todo` as a passing case, so an obligation with no test committed | P1 | fixed (JU9: a suite holding more cases than its `tests` count reads its zero-time passes as not run; real jest-junit 17 fixture) |
| X-2 | node:test put a `describe` or parent test's citation on a `<testsuite>` the reader ignored; a failure inside counted as uncited and the gate committed | P1 | fixed (EV10: a leading citation on a suite reaches the uncited cases inside it; SKILL.md step 4) |
| X-3 | pytest-rerunfailures wrote failed attempts as passes: a flake read as two passes, and a steady failure as flake evidence that a quarantine accepted | P1 | fixed (JU10: one case per name in one report, passed after retry is a fail; Q3: flake evidence only across records, never from a retry; decision 6) |
| X-4 | vitest, Playwright and jest write a test that passed on retry as a plain pass, and nothing said so | P2 | fixed in the documentation: the report cannot show it. `02-the-run.md` says to record with retries off, per runner; `10-limits.md` names the runners; a docs test holds both |
| C5, X-7 | A pytest parameter id such as `[K1]` counted as a citation; Go's `TestC1_a__` and PHPUnit's `testC1_a__` did not, and the hint said "TESTC1" | P2 | fixed (EV7: a bracket right after the name is a parameter id; CT4: `Test`/`test` before the id; the hint keeps the prefix; SKILL.md step 4 gives Go and PHPUnit names) |
| X-5, W-9 | Known-failing markers gave opposite verdicts across runners; JavaScript runners had no recipe, and `init` detected Node and then showed only Python and Java names | P2 | fixed (JU11: Playwright `test.fail` is not a pass; `references/12-javascript.md` covers node:test, jest, vitest, mocha and Playwright: report command, citing, skip, todo, known failing, retry; `init` prints a JUnit recipe for every ecosystem it detects and a JavaScript name). jest `test.failing` and vitest `it.fails` cannot be told from a pass: said in the reference and `10-limits.md` |
| W-4 | `harness run` threw away a failing command's output and hid `--seed` | P2 | fixed (X12: the last 40 lines are printed when it does not pass; `help` shows `--seed` and `--author`; the gate's seed failure names `--seed`; `05-java.md` and `11-starting-from-zero.md` show a Java check run with no build tool) |
| W-3 | The shipped CI job failed before it gated on a repository that followed SKILL.md (no lock, a `requirements-dev.txt` nobody made, a summary step that failed again, a CLI path for one install target only) | P2 | fixed (X13: SKILL.md step 9 and `11-starting-from-zero.md` say to lock; the job installs pytest and hypothesis; the summary step tolerates a missing report; the CLI path is explained; a test runs the job's harness steps in order) |
| W-2 | Under "CI records, CI gates", judgements, reviews, fail-first runs, retractions and flake evidence made locally never reached the CI gate, and nothing said so | P2 | deferred (design): carrying person-made records into CI needs a decision the plan did not take (a committed, lock-anchored attestation file; or committing the ledger by default; or CI-only rails). Fixed now: the documentation no longer promises it (`09-ci-and-agents.md` "What CI cannot record", `10-limits.md`, `11-starting-from-zero.md`, `init --strict`), and each gate failure caused by such a missing record says so (G6) |
| X-11 | Only GitHub Actions had a template; Jenkins and Azure runs were labelled "outside CI" | P2 | fixed (X14: eight hosts' variables and `CI` in any case are read, the record keeps `ci_env`; templates for GitLab, Jenkins, Azure Pipelines and CircleCI, each saying it was written from the host's documentation and not run; host table in `09-ci-and-agents.md`; `10-limits.md` says the mark is a variable anyone can set and the templates were not run; the ci-gate map covers all five) |
| X-15 | On Windows, `harness run` joined its arguments with spaces under `shell: true`, so a quoted argument split and `%VAR%` expanded | P2 | fixed (X15: one cmd.exe command line, each argument quoted and escaped, twice for a `.cmd` shim; a unit test checks the line built). Not run on Windows |
| W-10 | `help` left out options the docs and the CLI use | P3 | fixed (X5: a test checks that `help` names every option each command reads) |
| W-11 | Person-only refusals did not say what to do next | P3 | fixed (X2: the refusal gives the exact command for a person to run) |
| W-12 | `guide` had no entry for what the gate just said, and exited 0 on an unknown word | P3 | fixed (X1: entries or aliases for stale, no evidence, sign, failfirst, retract, retry, junit; an unknown word exits 3) |
| W-13 | The installer accepted a wrong `--scope` and ignored `--dest` with `--scope user` | P3 | fixed (X5: both refused) |
| W-14 | A self-review was accepted at record time and then turned the gate red | P3 | fixed (G4: `record` refuses a review by an author of this revision's results; the gate still checks) |
| W-15 | `11-starting-from-zero.md` missed `pythonpath = src` and pointed at an example file that is not installed | P3 | fixed (both lines; the Java item is W-4's paragraph) |

## What no reviewer could check

1. A real Maven, Gradle or PIT run (no access to Maven Central).
2. Windows and macOS.
3. A live GitHub Copilot or Claude session with the skill installed. `gh skill install` and `gh skill publish
   --dry-run` were not run either (GitHub CLI 2.90 is needed; 2.89 was available).
4. The fixes above were made by the author and checked by the author's tests, not re-reviewed by the same four
   agents. A second independent pass is the right next step before relying on this in a regulated setting.

### Batch C: proofs

| Id | Finding | Severity | Status |
|---|---|---|---|
| P-1 | The statement tie was an unanchored substring: a weaker theorem (`… ∨ True`, an `include`d `False`), one after `#exit`, or a Verus item under `#[cfg(any())]` passed | P1 | fixed (PF1: the statement is a declaration in code, followed by its proof or body; per-engine comment rules; `include`, instance `variable`, `cfg` reported; real Lean 4.15 fixtures) |
| P-2 | Nothing tied the scanned files to what the checker read: any file could be scanned, an outside or ignored file could change unseen, the exit code was typed in, and `run` could not make a proof record | P1 | fixed (PF2: proof files inside the repository and not ignored; the gate reads them again; `run --engine` runs the checker and refuses a file the command does not read; a typed-in exit code is listed in every report) |
| P-3 | The scan missed documented escape hatches: Verus `verifier(external)`, Lean `ofReduceBool`/`trustCompiler`/`skipKernelTC`, Kani `any_where`/`stub`/`should_panic`, Dafny `{:only}`, an invariant left out of the TLC `.cfg` | P1 | fixed (EV6 and PF1: each added with its next-nearest spellings, plus Dafny `expect` and body-less declarations; the TLA+ definition must be listed in a `.cfg` passed as a proof file) |
| P-4 | Where exit 0 does not mean proved, the lane still accepted it (z3 prints `sat` and exits 0), and `--expect` was a substring (`unsat` then `sat` passed) | P1 | fixed (PF3: `exit_means_proved` per engine; such a pass needs the output and `--expect` (a whole line) or `--expect-all`; refused otherwise; the gate fails a record that did not read it; real z3 fixtures) |
| P-5 | Kani and TLA+ proofs were accepted with no bounds | P2 | fixed (V12: a bounded engine needs `bounds`, not empty and not "none"; signed, printed in every pass). Not built: recording `--bounds` from the checker run and comparing it with the contract |
| P-6 | Team markers could be dropped silently: a misspelt engine key was ignored, a marker added after recording did not apply, and the markers were not printed | P2 | fixed (CF2: unknown engine keys refused, also by `check`; PF4: records carry the marker list's fingerprint and the gate fails a proof scanned with another list; the markers were already in the settings line since W-5) |
| P-7 | A real proof was refused for a word in a comment (`sorry-free`, `assume nothing`) or a name (`sorry_free`), and no waiver existed | P2 | fixed (PF5: built-in markers looked for outside comments with each engine's comment rules, whole names only; an unterminated comment means the whole text is searched; a person can waive one marker in one exact file, listed in every report) |
| P-8 | A real Lean or Verus project could not be wired in from the documentation alone: no folder argument, `lake build` passes `sorry`, `#print axioms` never captured, no CI proof step | P2 | fixed (PF6: folders, Lean `#print axioms` read from the output or `--axioms-file`; Lean recipe run on real Lean 4.15 and Lake (`lake build --wfail`, `lake env lean`); Verus recipe marked not run; commented proof step in the GitHub Actions template) |
| P-9 | The documented Bend command (`bend ... --verdict`) does not exist in public Bend | P2 | fixed in the documentation, checked on real `bend-lang` 0.2.38 and `hvm` 2.0.22: no proof mode exists (`--verdict` refused); what works is an exhaustive check over a finite domain with `bend run-rs`, which exits 0 for `Result: 0` too, so Bend is bounded (V12) and needs `--expect "Result: 1"` (PF3) |
| P-10 | The signing summary hid what the signature locks for a proof | P2 | fixed (X16: `sign` and `MAP.md` show each proof's statement, cut and marked past 200 characters, engine, subject, bounds and bridge) |
| P-11 | A new engine (Coq/Rocq, Isabelle, CBMC, SMT) could not be added by configuration | P2 | fixed (CF3: `proof.engines` in config.json; a declaration cannot redefine a built-in, scan nothing, or omit its success line when exit 0 does not mean proved; printed whole in every report; starter lists in 06, not run) |
| P-12 | The bridge rule was thin: a smoke-test bridge was accepted, Lean "about the code" in a Java or Python repository skipped the bridge, a one-word statement was accepted | P3 | fixed except item 3 (V13: a bridge's oracle is `specified`, `reference` or `relational`; `check` warns about Lean or Bend "about the code"; 06 says what a bridge does). Deferred: requiring the engine's declaration keyword in the statement contradicts an existing V12 test that accepts the statement `s`; PF1 already refuses such a statement at record time, since it never ties |
| P-13 | Equivalent spellings did not match (`ℕ`/`Nat`, `n+0`, a zero-width space), with no hint why | P3 | fixed (PF7: NFC on both sides, so a decomposed accent ties; `record` prints the nearest line on a miss). `ℕ`/`Nat` and `n+0` stay refused: they are not the same text, and real Lean 4.15 rejects `ℕ` without Mathlib and a zero-width space in a statement anyway |

### Batch D: maps protocol, showcase, truth of the documentation

| Id | Finding | Severity | Status |
|---|---|---|---|
| R-1 | A watched section ended at the first `#` line, code blocks included, and the first copy of a heading won | P1 | fixed (MP8: fences and HTML comments are not headings; a heading found twice is refused; the docs build reads the loop with the same function) |
| R-2 | The recorded-cases test never compared what the CLI printed or the kept rail, so a transcript edited by hand passed | P1 | fixed (X4: the recorder passes relative paths, so a recording is reproducible and the test compares every step byte for byte, kept rail included; it also catches the reviewer's forgery; setup steps that fail stop the recorder; a refused gate draws the grid "unreadable") |
| R-7 | MP3, MP4 and MP5 matched exact strings (`Always`, a synonym, a `waiting` line back to the same step all passed) and one MP4 message was false | P2 | fixed (MP1: only `always` means always, synonyms and other cases refused; END, empty label, title and question refused; MP5: the waiting line must reach END without returning; MP4 message says what to do. The old MP4 test's expected wording was updated to the new message, not loosened) |
| R-6 | MP6 passed a side effect in a map with no gate, and one placed after a gate's refusing line | P2 | fixed (MP6: a gate names its `passes` lines and only those let the run through; no gate means nothing is gated. The four gated maps gained `passes`. Not changed: a side effect counts only where the author marks it, said in MAPS.md) |
| R-5 | MP9 checked nothing outside Git, ignored `.yaml`, accepted an exemption for a missing or non-key file, and a map with `covers: []` passed for ever | P2 | fixed (MP9: Git failure, a missing or broken `maps/index.json` are problems; `.yaml` and `Jenkinsfile` patterns; `pre-commit-config.yaml` exempt with its reason; an exempt file must exist and be key. MP1: `covers` non-empty and outside `maps/`) |
| R-3 | The pre-commit hook checked the working tree, not the commit | P2 | fixed (MP8: the hook copies the index to a scratch folder and checks there; tried in a scratch clone with a staged edit and a clean working file, `commit <path>`, `commit -a` and a worktree; MAPS.md and README say the hooks are opt-in and CI is the check that counts; a hint when `node` is not on the PATH, R-17 item 8) |
| R-10, W-6 | The "use it in another repository" recipe gave a hook that blocked every commit; `confirm` pointed at `npm run docs`; `index.json` was undescribed; nothing could draw | P2 | fixed (MP8: the hook runs the docs check only where `tools/build-docs.mjs` exists; `PORTABLE` lists the files, which the page and MAPS.md name; a test copies them into a fresh repository and commits through both hooks; `node tools/maps.mjs draw`; MAPS.md gives the index format; the test found `wordmark.mjs` missing from the first list) |
| R-4 | The CI maps summary said "touches no map" when the base commit was zeros, empty or not fetched, and never showed exemptions | P2 | fixed (MP8: `touched` says it could not tell and exits 1; the CI step is `continue-on-error` so that shows as a warning; changes to `maps/index.json` are listed with each reason. The workflow step was not run on GitHub) |
| R-11 | The guide claimed no undeserved green the red team found survives a gate CI runs | P2 | fixed (X4: Plate X and `09-ci-and-agents.md` say CI removes forged evidence, and a hand-written signature or relaxed settings are caught only by CODEOWNERS review of `.harness/` and a committed lock; a test holds both) |
| R-12 | Showcase: six of seven cases could not be reached by keyboard, and arrow keys and Play dropped focus | P2 | fixed (X4: arrows, Home and End on the case tabs; a re-drawn step list keeps focus on the current step; `preventScroll` on Enter. A test drives headless Chrome over the DevTools protocol with Node alone, and is skipped, saying so, where no Chrome or no WebSocket exists) |
| R-14 | Most maps tests were killed only because the map of `maps.mjs` went stale; 22 of 41 hand-made mutants survived | P3 | fixed: the 22 survivors were replayed, adapted to today's code, in a scratch worktree (maps mutants re-confirmed first, as the protocol says): 21 now fail a named test; the one left (`gate.mjs`, missing bridge) is equivalent under V13, as its comment says. New tests for the last two: a kept case quarantined until the as-of day (G5), an empty `novel` on a hole or policy obligation (V11) |
| R-16 | A drawing or block left by a renamed map was never checked | P3 | fixed (X4: `build-docs --check` names files in `docs/assets/maps/` and `docs/blocks/` no map makes; the build removes them) |
| R-17 | Engineering: stack traces instead of refusals, a fixed walk cap, a map watching itself, two section readers, a recorder that swallowed failures, a README that never said to lock, external fonts, hooks without `node` | P3 | fixed: items 1-5 with R-5, R-1 and R-2 (map shape checked first; `maps.mjs` and `npm run docs` print a named refusal, never a stack trace); item 6 (README step "harness lock"); item 7 (README says the pages load Google Fonts); item 8 with R-3 |
| R-15 | Statements in the pages that were false, stale or stronger than the code | P3 | fixed: every count the pages state is computed from the repository (`tools/docs/facts.mjs`), and every count the README and MAPS.md state is checked by a test that also fails on a new typed count; Plate VII shows recorded output; `help` says what `--root` defaults to and lists `rev`; a test checks that `help` and `guide` name only commands and options that exist; the law texts of maps.html and MAPS.md are one list; README, guide and showcase say what was not run (other CI hosts, other proof checkers, Windows) |

### Fix round E1: proofs (after the independent verification `verify-proofs.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| VP-1 | The same Lean file could change what the statement means (`macro_rules`, a high-priority or local instance, a shadowing namespace, an instance `variable` after a blank line); real Lean accepted it and the gate committed | P1 | fixed (PF8: the harness asks Lean itself: the theorem's type is compared, as a Lean expression, with the statement elaborated with the signed `context` modules only; text markers added for relaxed projects, D8) |
| VP-3 | The `#print axioms` reader took the first matching line, which the proof file can print itself, and accepted a namespaced suffix | P1 | fixed (PF8: Lean's axioms are collected by the harness's own program, which loads the project as data; the relaxed text reader matches the exact name and fails on a repeated line) |
| VP-4 | A Lean proof passed with no axioms check, by a typed-in exit code, or for a file the build never compiled; recipe step 5 was false | P1 | fixed (PF8: `proof.require_run`, true by default; the harness builds the module itself; recipe rewritten) |
| VP-5 | The documented `smt` declaration and `other` accepted a false SMT claim (real z3: `(echo "unsat")` with no `check-sat`; `(assert false)` first) | P1 | fixed (PF11: built-in `smt`; exactly one `(check-sat)`; output exactly `unsat`; print-changing commands and `(assert false)` are markers; documents say contradictory assertions are invisible to any scan) |
| VP-9 | `--expect unsat` (one line) accepted `unsat` then `sat` | P2 | fixed (PF11: `smt` requires the one line; `other` with `--expect` requires the whole output to be that line) |
| VP-6 | A waiver could not reach the recommended CI set-up, and an ordinary Lean file (an instance `variable`) needed one | P2 | documents corrected (D9: waivers listed in 09's "What CI cannot record" and in the gate's failure; for Lean 4 the meaning markers are moot under PF8, so W03 needs no waiver). Carrying person-made records into CI: deferred to the next builder, by decision |
| VP-7 | A Rust alias hid `assume` and `admit` from the Kani and Verus scans | P2 | fixed (EV6: the whole words, anywhere in code; not run, no Kani or Verus binary) |
| VP-8 | A declared engine could be weak enough to pass anything (a marker that never matches, exit 0, any program); the Rocq starter list missed `Hypothesis`, `Variable`, `give_up` | P2 | fixed (PF12: a plain marker, a whole success line and a real checker are required; the definition is printed and a change shows against the lock, tested; Rocq list completed, not run) |
| VP-10 | The PREFIX rule of the statement tie had no test | P3 | fixed (PF1 test; the verifier's mutant `false && prefix` now turns it red) |
| VP-12 | "Proven" still meant "for all inputs" for Bend in SKILL.md and README | P3 | fixed (bounded engines named; "within stated bounds") |
| VP-13 | Nothing said what a Bend statement is; any token run tied | P3 | fixed (PF1: the statement is the property's `def`, not `main`, and `main` reaches it through calls; 06 says what a person still reads) |
| D4 | Engines the harness cannot ask (all but Lean 4) passed as plain "proven" | decision | done (PF10: "accepted by the checker, NOT PINNED", named with its files in every report; `proof.unpinned: refuse` fails them) |
| VP-11 | `run` printed `PASS` when the record already knew the gate would fail it | P3 | fixed (`PASS (checker) -- the gate will fail it: <reason>`, from the gate's own function) |
| VP-2 | `run --engine` took any program as the checker (`true`, `echo`, `lake env true`), and the report called it a checker run without printing the command | P1 | fixed (PF9: each engine's checker programs; anything else refused before it runs; command stored, printed and checked again by the gate) |

### Fix round E2: core and branch (after the independent verifications `verify-core.md` and `verify-branch.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| VA-3 | A quarantined obligation committed with nothing recorded at the current code | P1 | fixed (Q2: a quarantine is not a run; no result at this revision, or only set-aside cases, is "no evidence for this code") |
| VA-1 | A jest `test.todo` committed when its file also held two tests with one title | P1 | fixed (JU9 counts testcase elements; real jest reports) |
| VA-2 | Same-title tests (jest/vitest `each`, mocha loop) were read as "passed after retry" and failed | P2 | fixed (JU10: only a report that shows a rerun shape is merged; the tool is known by the report's root name; an unknown tool is read both ways) |
| VA-13 | The Q3 guard for old-layout reruns had no test | P3 | fixed (test; the verifier's mutant is killed) |
| VB-1 | A `#` line inside an HTML block (`<details>`, `<pre>`, `<div>`, `<script>`) ended a watched section | P1 | fixed (MP8 errs late: HTML blocks, open elements, raw elements, `<?`/`<!`/CDATA, front matter; tried through the hook in a scratch clone) |
| VB-3, VA-19 | The keyboard test was flaky: its helper waited on the tab's first (empty) document | P2 | fixed (Chrome starts on about:blank, `Page.navigate` to the file, wait until `location.href` is the file and the document is complete; 20 of 20 here, 20 of 20 under CPU load; before: 18 of 20 under load) |
| VA-4 | `harness lock`, which any agent could run, re-anchored a hand-edited quarantine.json (and `via`/`owner` with it) | P2 | fixed (decision: writing the lock is a person's act, refused without a terminal; `lock --check` open to all; `via` recorded and the test switch named in every report; LK1/LK2: `record`, `keep`, `quarantine` move the lock only from the state it knew, so a hand edit followed by an ordinary command, such as a deleted ledger record and then `record`, stays refused) |
| VA-5 | RT2 stranded ledgers that held an old, legal retraction, and its message pointed to a step that did not help | P2 | fixed (RT2 at this revision only; the refusal names the retraction to take back) |
| VA-6 | A failing hard-stop judgement could be retracted, and no report said what a retraction took back | P2 | fixed (RT2 covers judgements, CLI and gate; RT1 note: kind, target, verdict, record id) |
| VA-8 | EV10 credited every uncited case of a jest-junit file to the file's first `describe` | P2 | fixed (no inheritance in a jest report, nor from a suite a case is named after; node:test unchanged) |
| VA-9 | A typed-in exit code passed any example obligation silently | P2 | fixed (decision: EV11, `evidence.require_run` true by default, as `proof.require_run`; relaxed by a person, printed in every report; `record` says so at once; recipes moved to `harness run`) |
| VB-2 | MP9 and `touched` read Git's quoted path output, so `déploy.yml` escaped "every key file has a map" | P2 | fixed (`gitPaths`: `-z`, split on NUL; tried through the hook in a scratch clone: refused) |
| VB-4 | CHANGELOG missed behaviour changes that turn an old COMMIT into REJECT or INVALID; every manifest said 0.1.0 | P2 | fixed (section "0.2.0, not released" opens with a numbered upgrade list, law ids and what to do for each; version 0.2.0 in package.json, package-lock.json, plugin.json, marketplace.json, SKILL.md metadata; a docs test holds both) |
| VB-9 | The Rust proof prefix regular expression took exponential time in the number of attributes | P3 | fixed (linear form; `PREFIX` exported; a test with 200 attributes per syntax answers within 50 ms; the old form did not finish in 120 s) |
| VA-11 | The citation hint suggested `UNITTESTC1_a__` for `UnitTestC1_a__x` | P3 | fixed (the hint says where the id starts; the suggested names are tested to cite). `test_c1_a__` keeps its pinned Python wording |
| VA-14 | A retry hid a real failure in the obligation's detail | P3 | fixed (the real failure is named first) |
| VA-10 | "One report is one run" promised more than its wording (a one-byte edit or per-class files count as more runs) | P3 | fixed (documents: the same bytes count once; a rerun is trusted to be a rerun; 10-limits item 12) |
| VA-17 | 09 said strict calibration cannot commit in CI | P3 | fixed (a mutation run CI makes meets fail-first and mutation; remedy 3 for flaky checks says what works today) |
| VA-18 | A node:test suite titled like an unknown id blocks the record | P3 | fixed (one line in `12-javascript.md`: by design, as for a test's own leading bracket) |
| VB-11 | The upgrade refusal said quarantine.json was edited when the lock was simply old | P3 | fixed (an old lock is named as old; a person reads quarantine.json and writes the lock) |
| VB-8 | The showcase recording changed when a CI variable other than GitHub's was set | P3 | fixed (`CI_VARS` exported; the recorder blanks every one; R-2 passes with GitLab, Jenkins, Azure, CircleCI and Buildkite variables set) |
| VB-5 | MP1's list of always words could be dodged by punctuation or a look-alike letter | P3 | fixed (a condition is one lowercase word) |
| VB-6 | MP6 held for a gate that never refuses; ci-gate and gate-decision had one | P3 | fixed (MP1 refuses a gate passing on `always` or on every line; those two maps no longer mark a gate or an effect: the report is written whatever the verdict) |
| VB-7 | MP1 checked no paths or types (`../../etc/hostname`, `./maps/x`, `gate: "no"`) | P3 | fixed (paths normalised and kept inside the repository; marks are booleans; `does` is text) |
| VB-12 | "Checked in CI on every push" (ci.yml: pull requests and pushes to main); the recipe's map was a fragment; a merge without conflicts ran no hook; MP6's limit not on maps.html | P3 | fixed (wording, held by a test; MAPS.md ships a complete map the recipe test copies as written, and says the exempt file must exist; new `tools/hooks/pre-merge-commit`, tested by a no-conflict merge of a broken branch; the limit on maps.html) |
| VA-16 | `$schema` in config.json was refused; a misspelt `review.weights` key was silent | P3 | fixed (`$schema` allowed, text only, loader and schema; a weight for a lens no review at this revision uses is named in the notes) |
| VA-12 | Schema and validator diverged again: bounded engines without bounds (schema accepted), a blank `approved_by` on another oracle (validator accepted) | P3 | fixed (schema rule for kani/tla/bend bounds; V10 refuses a blank approver whatever the oracle) |
| VA-15 | Windows command line: a line break in an argument ended the command; `python3.12` was taken as having an extension; the comment claimed cross-spawn's rule | P3 | fixed in part (line break refused before anything runs; a dot counts as an extension only when PATHEXT lists it; comment made true). Deferred: escaping only node_modules\.bin shims twice, as cross-spawn does (an existing test pins `npm.cmd`, and which is right was not run on Windows) |
| VB-13.1 | Six new `any` casts in the shipped CLI | P3 | fixed (typed views `SourceView`, `ProofView`, `AxiomsView`, `FileRef` in types.mjs; `proofFilesOf`/`sourceOf` helpers; gate.mjs has no `any` cast, harness.mjs has two, both older than this branch) |
| VB-13.2 | `decide()` 323 lines, `cmdRecord()` 223; V11 checks in two copies | P3 | fixed in part (V11 in one copy for every depth). Deferred: splitting `decide()` and `cmdRecord()` (a large move with no behaviour change; better done alone, reviewed alone) |
| VB-10 | Showcase Back lost focus when disabled; Home and End on page tabs scrolled the page | P3 | fixed (focus moves to Next first; tabs handle Home/End with preventDefault; browser test, 10 of 10) |
| VA-7 | In CI a quarantine rejects even when the check passes; the documented remedy did not work | P2 | deferred (person-made records reaching a CI-only gate is the next builder's design; 09 now says what works today) |
| W-2 (fix round E3) | Person-made records never reached a CI gate that makes its own ledger | P2 | fixed (13c5d05, 11af6b5: `.harness/attested.jsonl`, laws AT1-AT10; judgements, reviews, fail-first records, waivers, retractions and flake evidence are committed with the code and read by every gate; the desk-to-CI walk is in `09-ci-and-agents.md` and in `tests/attested.test.mjs`) |
| VP-6 (fix round E3) | A waiver could not reach the recommended CI set-up | P2 | fixed (13c5d05: the waiver is written to `.harness/attested.jsonl`; a CI gate with a fresh ledger honours it, checker-free with `proof.require_run` relaxed and with real Lean 4.15 running in the CI job, AT5) |
| VA-7 (fix round E3) | In CI a quarantine rejected even when the check passed | P2 | fixed (13c5d05, 11af6b5: `quarantine add` writes the runs its flake evidence rests on to `.harness/attested.jsonl`, read only as flake evidence; the quarantine holds in CI, and another failing case still fails, AT6) |

### Fix round E4a: core (after the second verification `verify2-core.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| V2A-1 | A fence opened in a list item (and a lone CR) still ended a watched section early: the third spelling of R-1 | P1 | fixed (MP8 no longer reads Markdown: a map names the start line `section` and the stop line `until`, each found once as a whole line; the digest is of exactly the lines between, so an edit between them cannot pass unnoticed; the heading, fence and HTML inference is removed; tried through the hook in a scratch clone) |
| V2A-4 | `<placeholder>` prose stretched a watched section, or hid its heading | P3 | fixed with V2A-1 (no line is interpreted; held by the V2A-1 trap list) |
| V2A-2 | node:test top-level tests sharing a title were read as "passed after retry"; an all-green run rejected | P2 | fixed (JU10: a case outside any suite and a suite with no count are not rerun shapes; real reports from node:test, jest, vitest, mocha, pytest, pytest-rerunfailures and pytest-xdist read before and after: only node:test top-level files change) |
| V2A-3 | After an upgrade, CI's `lock --check` failed with an unexplained "pack core changed" | P2 | fixed (LK3: the drift line names the versions, says the harness was upgraded and nothing in the repository changed, and what a person does; core pack bumped to 0.1.1; upgrade item 18; a test holds that a pack change bumps its version; upgrade walk from `main` redone, every refusal met is in the list) |
| V2A-9 | A crashed pytest run (collection error) was refused as "no case cites an obligation" | P3 | fixed (X17: refused as a crash, naming the errored case, its message and the error lines; real pytest fixture) |
| verify2 d.2 | One unrelated jest `test.todo` failed the file's passing tests, to an honest user's surprise | P3 | kept, explained (JU9: a real jest-junit report writes the todo as a 0 ms pass, counted out, with no other mark; the note and 12-javascript.md now say why, how many, and what to do) |
| V2A-5 | A quarantine needed only one other case to run, while the message said "the cases not set aside must run"; the single-case rule had no test | P3 | fixed (message says "at least one case"; stricter "every case" not taken: a renamed test would strand the quarantine; test for the fully quarantined single-case obligation kills mutant M7) |
| V2A-6 | A pseudo-terminal passes every person-only check; 10-limits did not list `lock` or `quarantine` | P3 | fixed (10-limits item 2 and HOLE-SIGN name every person-only act and the pseudo-terminal; docs test) |
| V2A-7 | A hard-stop veto told the reader to retract, which the CLI refuses | P3 | fixed (PJ1: "until a person changes the contract and signs it again") |
| V2A-8 | `harness run -- true` passed with no report naming the command | P3 | fixed (EV11: `pass (ran: <command>)`); not changed: what `run` may run, and that such a record satisfies a quarantine's "a case not set aside ran" |
| V2A-10 | The jest reader branches were barely held by tests | P3 | fixed (real jest fixtures where jest and other tools read differently; mutants M2, M3, M5, M6 killed) |
| V2A-11 | VA-7's quarantine message still blamed a person-made record | P3 | not reproduced on 343ba28 (fix round E3 rewrote it: "neither the ledger nor .harness/attested.jsonl shows ... `harness quarantine add` writes the runs ..."; `grep -c "made by a person or a reviewer outside CI" skills/test-harness/scripts/lib/gate.mjs` prints 0; AT6 holds a quarantine in CI) |

### Fix round E4c: records hardened (after the verification `verify2-records.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| V2R-1 | A `from_ledger` field in any file record silently removed any ledger record, CI's failing run included | P1 | fixed (AT11: no field of a file record suppresses a ledger record; two records are one only when their ids are equal) |
| V2R-2 | A retraction in the file took back CI's own test results | P1 | fixed (AT11: a retraction in the file takes back only a record of the file; one aimed elsewhere is listed as stale) |
| V2R-4 | An agent alone met `review.required`, `min_reviewers` and fail-first in CI, with the lock following; "Bob" and "bob " were two reviewers | P2 | fixed (AT7: a record made without a terminal does not move the lock and does not count until a person, shown it by `harness lock`, locks again; G4: reviewers counted by normalised name). The fail-first half is V2R-3 |
| V2R-6 | Re-locking after a merge accepted hand-written records with nothing shown | P2 | fixed (AT7: the lock keeps `attested_ids`; `harness lock` and `lock --check` list each record added or removed, how it says it was made, and the person types `lock`) |
| V2R-8 | Without `lock.json`, the gate counted hand-written records as made at a terminal | P2 | fixed (AT12: the records count only while the committed lock anchors the file exactly; otherwise invalid, each listed as "not anchored") |
| V2R-3 | A fail-first record counted for ever: across contract versions, for a check that never failed, from a JUnit file the gate never saw | P1 | fixed (FF1, AT4 amended: bound to the contract version and the obligation; counts only when observed by `harness run --fail-first` or attested by a named person at a terminal, said in every report; only while one of its failing cases is among the target's cases at this revision. Flake evidence bound the same way) |
| V2R-5 | `attest --from-ledger` laundered hand-forged ledger records into the committed file, and the gate told the person to run it | P2 | fixed (AT10: person-only at a terminal; refuses a ledger that does not verify; lists each record in full and asks for `copy`; copies marked "copied from a ledger" in every report; the gate's note no longer says an older version wrote them) |
| V2R-11 | Upgrade path: copies of judgements made for other code were not said to be stale; re-installing the skill moves the revision | P3 | fixed (the listing says "made for other code: it will be listed as stale; judge again"; the upgrade list in CHANGELOG says a re-install changes `.github/`, so judgements and reviews are made again) |
| V2R-7 | With 20 stale records, the console no longer showed any record the decision rested on | P2 | fixed (AT8: the records the decision rests on first, on the console and in GATE.md; the others counted after them) |
| V2R-9 | "counts" meant "not stale", not "used" | P3 | fixed (AT8: five status words: used, unused, stale, retracted, not anchored; **format** gate.json `attested[].status` and new `copied`) |
| V2R-10 | Fields the reader did not check: impossible or future days, unknown fields, a waiver's path, two misleading messages | P3 | fixed (AT1: unknown fields refused by name, schema `additionalProperties: false`, real dates only, a day after the gate's refused; PF5: the waiver's path compared; RT2 names where the retraction is; a conflict marker is named, "keep both sides") |

### Fix round E4b: proofs, final pass (after the verification `verify2-proofs.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| V2P-1 | Code in an imported module ran at build time and swapped the harness's compiled statement; worked in CI | P1 | narrowed to "not pinned" (PF13: no statement file exists to swap: the statement is elaborated inside the check program, which reads its input on standard input; on Linux a process the build left running is stopped and the proof fails. PF14: the tripwire finds the `run_cmd`/`IO.Process` of the attack, so such a proof is NOT PINNED unless a person waives it. What still wins against a hostile build is written down: PF15, 10-limits) |
| V2P-2 | A project module named `AthStatement` took the place of the harness's statement | P1 | fixed (PF13: the harness writes no module; the statement's name holds the run's nonce; a project that declares it is refused) |
| V2P-3 | A `buildDir` inside the toolchain made project modules count as Lean's own; 0 replayed | P1 | fixed (PF13: Lean's own = root Init/Std/Lean/Lake/LakeMain AND the exact place in the toolchain; any other compiled file or search-path folder inside the toolchain refused; 0 replayed fails; `buildDir` is a PF14 marker) |
| V2P-4 | A stale context `.olean` was what Lean read | P1 | fixed (PF13: built from source in a copy of the revision with nothing compiled in it) |
| V2P-5 | `./z3` or `./bend` scripts in the repository passed as the checker | P1 | fixed (PF16: real path resolved; inside the repository refused; a script never a built-in engine's checker; path and version line recorded and printed) |
| V2P-6 | A `variable` block made the text tie and Lean's check contradict each other | P2 | fixed (EV9 amended: a pinned Lean proof is tied by Lean's comparison of types; 06 says to write every binder) |
| V2P-7 | The statement's namespace: the same words named another definition unseen, and scoped notation was refused | P2 | fixed (PF13: `namespace ... end` around the statement; the statement as Lean read it, with full names, printed by `run` and in the pass detail) |
| V2P-8 | Context files outside the revision were accepted and named as reading | P2 | fixed (PF13: tracked by Git, from the repository, named with their hashes) |
| V2P-10 | z3 under another name in `other` skipped the SMT rules | P2 | fixed (PF16: under `other` or a declared engine, a built-in engine's checker by real name, link or copy is refused) |
| V2P-12 | The pin was not tested where Lean is absent; the kind and module checks were never tested | P3 | fixed (PF13: `judgePin` and the program's text, `searchPath`, `copyRevision`, the leftover-process check and the tripwire are tested without Lean; kind and module have their own cases). This repository's CI gains a job that installs Lean 4.15 and z3 and runs the proof tests with none skipped (written, not yet run on GitHub) |
| V2P-13 | A `native_decide` in an imported helper was refused with a confusing reason | P3 | fixed (PF13: the reason names Lean.ofReduceBool and native_decide) |
| V2P-9 | Bend `IO/print` forged the success line under `bend run-c` and `bend run` | P2 | fixed (PF3: `IO` is a built-in Bend marker) |
| V2P-11 | `(assert (! false :named h))` escaped the `(assert false)` marker | P3 | fixed (PF11: annotations are looked through) |
| V2P-14 | Relaxing `evidence.require_run` printed no `relaxed:` line on the console | P3 | fixed (EV11: printed by every `gate` run) |

### Fix round E5: the last pass before the owner reads the branch (after `verify3-replay.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| V3-1 | An agent with a terminal (an IDE terminal, a terminal tool) passed for a person: its own reviews and a faked "observed" fail-first moved the lock, and CI committed | P1 | fixed (decision: only `harness lock` moves the lock over a record, a quarantine added or a kept case retired; it lists every change in full and asks for their number; the limit "a terminal is not a person", for `sign` and `lock` alike, written in 10-limits and 09; AT7, LK1, LK2 amended; SKILL.md loop gains step 8 "Lock, by a person") |
| V3-8 | End of the input at the `lock` prompt exited 0 with nothing printed | P3 | fixed with V3-1 (a refusal, exit 3; also at `sign` and `attest --from-ledger`) |
| V3-2 | `harness lock` did not show the command of an observed fail-first record, nor which command made a record | P2 | fixed (AT7: the listing shows the command the harness ran, its exit code and the code it ran on; each review and observed fail-first says which open command made it and that an agent may have) |
| V3-3 | An observed fail-first that "failed" on the very code being gated counted; 09 said the harness runs it "on the old code" | P2 | fixed (FF1: a fail-first record made at the code gated now does not count and is listed unused with the reason; `run --fail-first` says so when it records; 09, 10-limits say to put the old code in place first) |
| V3-4 | The lock listing stopped at 500 lines, its header miscounted, and a hand-written record could be pushed out of sight | P2 | fixed (AT7: never cut, true count in the first line, removals and person-only acts first; tested with 2,000 records at a pseudo-terminal, where only the true count writes the lock) |
| V3-5 | A map's watched range could shrink in the same commit as the edit it then hid, and the agent confirmed the map; nothing told the reviewer | P2 | fixed (MP8: `Maps-covers-changed: <name> (<file>: N lines -> M lines)` in the commit message, "Watched text changed" with both ranges and counts in CI's summary) |
| V3-9 | Look-alike reviewer names ("Bob" with a zero-width space, full-width "Ｂｏｂ") counted as a second reviewer, and the checks' author with a zero-width space passed the self-review check | P3 | fixed (G4: names compared after NFKC with format characters removed, then case and spaces folded, at record time and in the gate; 10-limits says the tool cannot verify who a reviewer is) |
| V3-6 | `cherry-pick`, `revert`, `am` and `rebase` commit without the pre-commit hook; MAPS.md said "On every commit" | P3 | fixed (MAPS.md names the four and that CI's check catches them; new hooks: `pre-applypatch` refuses a `git am` patch, and only warns inside `git rebase --apply`, which cannot skip it; `post-commit`, `post-applypatch` and `post-rewrite` warn after a commit no refusing hook passed, once; nothing is claimed for `pre-rebase`. Proved in a scratch clone and by a test) |
| V3-7 | A look-alike start heading outside the range (tab, NBSP, closing #s, setext) was not counted as a copy | P3 | fixed (MP8: lines are also compared as a reader sees them, for counting copies; refused with both line numbers; the refusal now names the map in its `confirm` command) |
| V3-10 | "had changed by hand" after an agent's CLI record | P3 | fixed (the note says "changed since the lock (a change waiting for `harness lock`, a hand edit or a merge)") |
| V3-11 | "0 record(s) not anchored" when every line was refused; a refused flake line blamed "an older version" | P3 | fixed (the refusal counts refused lines first; the quarantine says its flake record was refused) |
| V3-12 | 09 "What the gate does with the file" numbered 1, 2, 3, 4, 6, 5 | P3 | fixed (renumbered; the merge item no longer says both branches moved the lock or to type `lock`) |
| V3-13 | Any contract edit makes every fail-first record stale | P3 | deferred (a design decision: dropping `contract_sha256` staleness for fail-first and flake can turn a REJECT into a COMMIT, reversing E4c's AT4/FF1 choice; options: bind by `obligation_sha256` alone, or name what changed, which needs the old contract) |

### Fix round E6: the Lean pin, last pass (after `verify3-proofs.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| V3P-1 | A context module's command elaborator ran inside the check program and printed a forged answer; the context was never hashed or scanned (F1: false `n + 1 = n` committed as pinned) | P1 | fixed (PF13, PF14: the files a proof rests on are found by the harness from the import lines of the proof module and the context, never from the answer; context modules and the project modules they import are hashed, named with their hashes in the pass and every report, and scanned; the program's file is `Check.lean`, the nonce on standard input only; the documents say a person who signs a contract signs for its context as vocabulary) |
| V3P-2 | The pin's own `lake` and `lean` came from PATH unchecked (C13: a repository `bin/lake` script committed a false statement as pinned) | P1 | fixed (PF16 amended: the pin runs the lake the command started, or `lake` on PATH; that lake, the toolchain folder it names and its `lean` may not be inside the repository or a script; both real paths and version lines and what `lean-toolchain` asks for are in the pin, printed by `run` and in the pass; a mismatch is shown) |
| V3P-3 | The tripwire scanned only what the check program said it loaded (G6: a helper's `#eval` replaced the toolchain's lean, false statement pinned) | P1 | fixed (PF14 amended: the tripwire's list comes from the tracked sources' import lines, followed through the repository, plus the lakefile; a module not found, or whose imports cannot be read, or that Lean loaded and no import names, makes the proof NOT PINNED; every statement about the tripwire in 06, 10-limits, help, guide and the pages says what it scans and that it is a tripwire, not a guarantee) |
| V3P-4 | `run_io`, `meta if`, an IO action applied to `()` ran at build time with no marker (G1, G2, G3, G4, B09, B16) | P2 | fixed (markers `run_io`, `meta if`, `IO action applied to ()`, `IO`, `unsafe` widened to `unsafeIO`-like names, `native_decide`, `import Lean`/`import Lake` in a project module, `app_unexpander`, `Syntax.node2`-like names; measured on 22 honest projects: 18 pinned first time before and after, no new honest project flagged) |
| V3P-5 | A statement whose words come from a Git dependency (Mathlib) could never be pinned, and 10-limits implied it could | P2 | documents made true (decision: no feature; such a proof passes only as NOT PINNED with the reason, which no waiver lifts; 10-limits About proofs item 2.4 names the limit and what would lift it). Open: pinning against a dependency at the revision `lake-manifest.json` names |
| V3P-6 | Two false alarms: `script` in `lakefile.lean`, `require` of a package inside the repository | P3 | deferred (dropping `script` changes no measured project: the one with a script stays flagged by `IO.FS` and `IO` in the script's body; not flagging an in-repository path `require` needs its nested lakefile read and scanned, which is a new scan path, not a small fix. Options: scan the nested lakefile and drop the `require` marker for a path inside the repository; or keep the waiver) |
| V3P-7 | The waiver hint did not give the exact command | P3 | fixed (bd4b220: `run` prints one quoted `harness record --format waiver ...` line per marker and file) |
| V3P-8 | The shown statement could be shaped by the context's printer (`@[app_unexpander]`) | P3 | partly fixed (bd4b220: `app_unexpander` is an elaborator marker, and the context is scanned, so F3 is NOT PINNED). Deferred: printing the statement also with `pp.notation false` (a change of the check program, for a case the tripwire now flags) |
| V3P-9 | Comparator described without its "never compiled before" assumption | P3 | fixed (bd4b220: 10-limits About proofs 1.3 says it, and that the harness's flow builds the project first) |
| V3P-10 | Mutants survived: module read from outside the copy (X4), proof file outside the source folders (X6), `sorryAx` listed (X8) | P3 | fixed (tests without Lean: `pinFiles` refuses a module read outside the copy; `run` refuses a proof file Lake does not build from; `judgeProof` fails a listed `sorryAx`) |

### Fix round E7: the truth pass (after `verify4-lock.md` and `verify4-proofs.md`)

| Id | Finding | Severity | Status |
|---|---|---|---|
| V4L-1 | `harness lock` accepted a relaxed `config.json` with nothing listed and nothing asked, and CI then committed; the help and 09 said it lists every change | P1 | fixed (LK4: `harness lock` and `lock --check` list each setting changed with old and new value and "relaxed" where weaker, the contract and its signature, packs and the ledger, first and counted; the lock records the signature; with nothing changed it says so and asks nothing) |
| V4L-2 | An attested fail-first whose `--base-rev` was the gated code (`HEAD`) counted, and the lock listing did not show the base | P2 | fixed (FF1: a `--base-rev` naming a commit is stored as the revision the gate reads from it (`revisionOfCommit`, tested equal to `revisionOf` on a clean checkout) and refused when it is the code being gated; text that is not a commit is kept as typed; the listing shows the base of every fail-first record) |
| V4P-1 | An import spelled `«Proofs.B»` made Lean read `Proofs.B.lean` while the harness listed, hashed and scanned `Proofs/B.lean` (K3: false statement committed as pinned) | P1 | fixed (PF14: `leanHeader` marks an import with a «» part that is not a plain name; the closure does not follow it and the proof is NOT PINNED, naming the line; tested without Lean and with real Lean on K3 and two nearby spellings) |
| V4P (c) | Eight sentences in 06, 10-limits, `help` and both pages said the listed files are the ones Lean read, or that the pass shows the statement as Lean read it | P1 | fixed (documents made true: the list is the harness's reading of the import lines, which a project written to attack the check can get around; the shown statement is printed with the context's notation and checks nothing; the pages' "never pinned" narrowed to packages Lake fetched) |
| V4P-2 | A `require` with a `path` outside the repository was refused, and nothing said so or what to do | P2 | fixed (documents and message: 06, 10-limits About proofs 2.4 say it is refused; `run`'s refusal says to move the package into the repository or fetch it from Git; PF13) |
| V4P-3 | A context `infix`/`notation` with no marker shapes the statement the pass shows | P2 | documented as a limit (10-limits About proofs 2.5, 06: the shown form is printed with the context's notation and checks nothing; reading the context is part of what a person signs for). Printing with `pp.notation false` not done |
| V4P-4 | The nonce on standard input does not keep check-time code from answering (K1, K2: only the tripwire stopped them) | P3 | noted: the program's file name and the nonce are not counted as a defence; the defences are the tripwire and the file list (10-limits About proofs item 1). No code change |
| V4P-5 | The waiver flag did not name `harness lock`; in CI, `run` repeats the waiver paragraph after the waiver is committed | P3 | partly fixed (the flag now ends "Then a person runs `harness lock` in a terminal, and .harness/attested.jsonl and .harness/lock.json are committed"). Deferred: "waived by <who>" in `run` for a marker with a current waiver (needs `run` to read and judge waivers; the gate already says WAIVED) |
| README | README said nothing about what `proven` means for Lean 4 | P2 | fixed (the verifier's sentence, verbatim, plus one sentence on the NOT PINNED pass) |
