# Ontology: the laws, as a tree

The specification of this harness is not a flat list of requirements. It is a small tree: one whole, six elements,
and the parts of each element. Laws live at three places only.

1. **Global laws** hold for the whole and must survive composition of the elements.
2. **Interface laws** hold on an edge between two elements.
3. **Local laws** hold inside one element or one of its parts.

A law is listed once, at the lowest place where it can be stated. Every law has an id, a tier, and the test that
holds it. `tests/docs.test.mjs` fails if a law listed here is not named in the test file given for it.

**Tiers** use the harness's own depth vocabulary, applied to itself:

| Tier | Meaning here |
|---|---|
| `proven` | Machine-checked proof. **No law is at this tier yet.** |
| `generated` | A seeded generated test (the seed is in the test). |
| `example` | Hand-written cases. |
| `hole` | Not held by any test. Listed at the end. |

```
Harness                                   global laws G1-G7
├── Contract                              what must be true, and who agreed
│   ├── validation                        V0-V16
│   ├── signature                         SG1-SG3
│   └── citation                          CT1-CT4
├── Evidence                              what the tools printed
│   ├── canonical form                    CAN1-CAN5
│   ├── chain                             CH1-CH8
│   ├── report readers                    JU1-JU11, EV3-EV5, EV7, EV10
│   ├── verdict                           EV1-EV2
│   ├── proof lane                        EV6, EV9, PF1-PF12
│   ├── retraction                        RT1-RT3
│   ├── records that travel               AT1-AT12 (.harness/attested.jsonl)
│   └── revision                          EV8
├── Gate                                  the pure decision (holds G1-G7)
│   ├── precedence and evidence scope     GD1, EC1
│   ├── calibration and uncited counts    MU1, FF1, UC1
│   └── policy judgements                 PJ1
├── Rails                                 kept · calibration · quarantine (decided inside the gate: G5, G6)
│   └── quarantine                        Q1-Q3
├── Reuse                                 PK1-PK9
├── Export (to tnh)                       TN1-TN4
├── Command line                          X1-X17, LK1-LK3, and the interface laws I1-I5
│   └── settings (config.json)            CF1-CF3
└── Maps (this repository's own tooling)  MP1-MP9: each map alone (MP1-MP8), the repository (MP9)
```

## Global laws

| Id | Law | Tier | Test |
|---|---|---|---|
| G1 | Determinism: the same inputs give the same report, byte for byte. | example | `tests/gate.test.mjs` |
| G2 | Veto dominance: one failed obligation means no commit, whatever else is green. | generated | `tests/gate.test.mjs` |
| G3 | Evidence or hole: every active obligation is passed by evidence for this exact code, or is a signed, unexpired hole (open on its expiry date, failing the day after); a contract held only by holes and quarantines checked nothing and does not commit. A flake is the same case passing and failing; two different cases, one red, are a failure. A check can be asked to agree with itself more than once (determinism); one report file recorded twice is one run; outside Git only the passing runs after the last failure agree. | example | `tests/gate.test.mjs` |
| G4 | No silent self-approval: unsigned, edited, rolled-back or unknown inputs are invalid, and an author's review does not count (names compared without letter case or extra spaces; so are reviewers counted for `min_reviewers`: "Bob" and "bob " are one, V2R-4), and `record` refuses it when that author's results are already recorded. What only a person may do (sign, write the lock, retire a kept case, judge a policy, quarantine, retract a record, waive a marker, copy old records with `attest --from-ledger`) is refused without a terminal; done through the test switch, the report says so. | example | `tests/gate.test.mjs` |
| G5 | Kept stays kept: every kept case that was not retired passes at this revision; a retired one is listed in every report, with who retired it and why. | example | `tests/gate.test.mjs` |
| G6 | Weaker is louder: holes, quarantines, missing calibration, every setting in force (and each one changed since the lock, by name), a missing lock, results recorded outside CI, retractions and anything done through the test switch are always listed. A failure for a missing judgement, review, fail-first record or flake evidence says that such a record is made by a person or a reviewer and where it is kept: `.harness/attested.jsonl`, committed, read by CI's gate too (AT9). | example | `tests/gate.test.mjs` |
| G7 | Order: the order of unrelated ledger records never changes the decision. | generated | `tests/gate.test.mjs` |

## Interface laws

| Id | Edge | Law | Tier | Test |
|---|---|---|---|---|
| I1 | Contract → Evidence | Evidence is recorded only for an obligation or kept case that exists. | example | `tests/cli.test.mjs` |
| I2 | Evidence → Gate | The gate is given only chain-verified records; a broken chain arrives as a refusal. | example | `tests/cli.test.mjs` |
| I3 | Contract → Gate | The signature covers everything the gate enforces: story, active claims, obligations, hole dates, proof statements. | example | `tests/contract.test.mjs` |
| I4 | Reuse → Gate | A `uses` reference must resolve to an installed pack item. | example | `tests/gate.test.mjs` |
| I5 | Gate → Command line | The process exit code is the decision: 0 commit, 2 reject, 3 invalid, 5 halt; a report file that cannot be written is a note, not a change of decision. | example | `tests/cli.test.mjs` |

## Contract

| Id | Law | Tier | Test |
|---|---|---|---|
| V0 | An unknown or misspelt field is refused, not ignored. | example | `tests/contract.test.mjs` |
| V1 | `format` is `ath-contract/v1`. | example | `tests/contract.test.mjs` |
| V2 | A story has an id and a title. | example | `tests/contract.test.mjs` |
| V3 | Claim ids are capital letters then digits, unique, and never `K<n>`. | example | `tests/contract.test.mjs` |
| V4 | A claim has a statement. | example | `tests/contract.test.mjs` |
| V5 | `quality` is from the closed list. | example | `tests/contract.test.mjs` |
| V6 | `status` is `active` or `candidate`; `hard_stop` is a boolean. | example | `tests/contract.test.mjs` |
| V7 | An active claim has at least one obligation; obligation ids belong to their claim and are unique. | example | `tests/contract.test.mjs` |
| V8 | `scope`, `depth` and `oracle` are closed vocabularies. | example | `tests/contract.test.mjs` |
| V9 | A hole has a reason, an owner and a real expiry date; a policy names its judge. | example | `tests/contract.test.mjs` |
| V10 | A recorded or judged oracle names a person (`approved_by`). The other oracles (`specified`, `relational`, `reference`, `implicit`) and `quality` are descriptive: the gate does not read them. An `approved_by` that is given is never blank, whatever the oracle (VA-12). | example | `tests/contract.test.mjs` |
| V11 | `uses` and `novel` are exclusive; `uses` is `<pack>/<item>`; at every depth. | example | `tests/contract.test.mjs` |
| V12 | A proven obligation names engine, subject and statement; a model checker proves a model; a bounded engine (Kani, TLA+, Bend) states its bound in `bounds` (not empty, not "none"), signed with the statement (P-5 in `tests/proofs.test.mjs`). | example | `tests/contract.test.mjs` |
| V13 | A proof about a model has a bridge that runs real code, and whose oracle compares the code with the model (`specified`, `reference` or `relational`; not `implicit`, `recorded` or `judged`). `check` warns when a Lean or Bend proof is said to be about the code (P-12 in `tests/proofs.test.mjs`). | example | `tests/contract.test.mjs` |
| V14 | A signature block has a signer and a 64-character hash. | example | `tests/contract.test.mjs` |
| V15 | At least one claim is active: a contract of candidates gates nothing and is refused. | example | `tests/contract.test.mjs` |
| V16 | A field belongs to its depth: `oracle`, `approved_by` to the evidence depths, `proof` to proven, `reason`, `owner`, `expires` to hole, `judge` to policy. Elsewhere it is refused. The schema says the same; what it cannot say is named in its description. | example | `tests/contract.test.mjs` |
| SG1 | An unsigned contract is not accepted. | example | `tests/contract.test.mjs` |
| SG2 | Any change to the story or an active claim voids the signature. | example | `tests/contract.test.mjs` |
| SG3 | A candidate claim is outside the signature; promoting it voids the signature. | example | `tests/contract.test.mjs` |
| CT1 | Bracket (`[C1.a]`) and identifier (`C1_a__`) citations are both read. | example | `tests/contract.test.mjs` |
| CT2 | Ordinary names cite nothing. | example | `tests/contract.test.mjs` |
| CT3 | The two citation forms are told apart. | example | `tests/contract.test.mjs` |
| CT4 | In the identifier form the id starts a word or follows `Test` or `test` directly (Go `TestC1_a__`, PHPUnit `testC1_a__`); the hint for a near miss keeps that prefix and is never "TESTC1". The hint for a near miss says where the id starts when a camel-case word comes before it (`UnitTest_C1_a__`, VA-11). | example | `tests/readers.test.mjs` |

## Evidence

| Id | Law | Tier | Test |
|---|---|---|---|
| CAN1 | Canonical JSON does not depend on key order. | generated | `tests/primitives.test.mjs` |
| CAN2 | Canonical JSON round-trips through `JSON.parse`. | generated | `tests/primitives.test.mjs` |
| CAN3 | A non-finite number is refused, never recorded as null. | example | `tests/primitives.test.mjs` |
| CAN4 | Undefined members are dropped and do not change the hash. | example | `tests/primitives.test.mjs` |
| CH1 | An appended chain verifies. | example | `tests/primitives.test.mjs` |
| CH2 | Editing a record is detected. | example | `tests/primitives.test.mjs` |
| CH3 | Reordering or dropping a middle record is detected. | example | `tests/primitives.test.mjs` |
| CH4 | Appending to a chain that does not verify is refused. | example | `tests/primitives.test.mjs` |
| CH5 | Truncation is detected against an anchored head. | example | `tests/primitives.test.mjs` |
| CH6 | A caller cannot supply its own id or link. | example | `tests/primitives.test.mjs` |
| CH7 | A missing final newline never glues two records together. | example | `tests/primitives.test.mjs` |
| CH8 | Two writers cannot interleave: an append holds an exclusive lock. | example | `tests/cli.test.mjs` |
| CAN5 | Known-answer vectors pin the canonical form and the hash. | example | `tests/primitives.test.mjs` |
| JU1 | A test case with no verdict child is a pass. | example | `tests/primitives.test.mjs` |
| JU2 | Failure, error and skipped are not passes. | example | `tests/primitives.test.mjs` |
| JU3 | Entities in names are decoded. | example | `tests/primitives.test.mjs` |
| JU4 | Text that is not a JUnit report yields zero cases. | example | `tests/primitives.test.mjs` |
| JU5 | Text inside CDATA or comments is never read as a test case or a verdict. | example | `tests/primitives.test.mjs` |
| JU6 | A `claim` property inside a test case is a citation; a suite-level one is not. | example | `tests/ledger.test.mjs` |
| JU7 | A test that failed and then passed on a rerun (`flakyFailure`, `flakyError`) is a failure on record. | example | `tests/primitives.test.mjs` |
| JU8 | The reader accounts for every `testcase` element; a mismatch means the report is refused. | example | `tests/primitives.test.mjs` |
| JU10 | A failure anywhere is a failure and passes are passes. Same-title cases in a suite that counts them all are separate tests (real jest, vitest `each`, mocha loop; VA-2). Only where the report shows a rerun, in a shape a real rerun plugin is known to write, is a case written more than once one case, named as before: a pytest report (root `pytest tests`) whose suite holds more elements than it counts, or a suite of an unknown tool that does. A case outside any suite (node:test's top-level tests) and a suite with no count show no rerun: their same-title cases are separate tests (V2A-2; real node 22.23 reports at top level and in a `describe`). There the worst attempt decides, and when every attempt reads as a pass it passed after retry, which is a fail. A Surefire or nextest `flakyFailure` is marked passed after retry too (real pytest-rerunfailures 16.7 output, timed, with a class and a renamed suite). A real failure in the same records is named before the retry (VA-14). | example | `tests/readers.test.mjs` |
| JU11 | Playwright's `<property name="fail">` (`test.fail`, expected to fail) with no failure is read as skipped, like pytest's xfail: a known failure is not a pass (real Playwright 1.65 output). | example | `tests/readers.test.mjs` |
| JU9 | A suite that holds more testcase elements than its `tests` count wrote cases that are not tests (jest-junit's `test.todo`): its passes that took no time are read as not run, and `record` says why: the todo is written as a 0 ms pass, counted out, and nothing else marks it, so one unrelated todo makes the file's 0 ms passes not count; the note gives how many and what to do (delete or move the todo). A real jest 30 + jest-junit 17 report offers no other mark, so the rule is not narrowed (verify2 section d). Elements are counted, not distinct names, so two same-title tests cannot hide a todo (VA-1). In a pytest report the surplus the reruns explain is not todos; a report of an unknown tool is read both ways (real jest-junit 17 output, also with the root renamed). | example | `tests/readers.test.mjs` |
| EV1 | Zero cases is an error, never a pass. | example | `tests/ledger.test.mjs` |
| EV2 | The worst case decides: error over fail over skipped over pass. | example | `tests/ledger.test.mjs` |
| EV3 | A report is grouped by the obligations its test names cite (real pytest output; hand-written Surefire and Gradle layouts). | example | `tests/ledger.test.mjs` |
| EV4 | A forced target takes every case in the report. | example | `tests/ledger.test.mjs` |
| EV5 | Only a killed mutant is a kill; timeouts and uncovered mutants count against the score. | example | `tests/ledger.test.mjs` |
| EV6 | A proof source that skips the work is caught, per engine, including each engine's documented escape hatches (Verus and Kani: the word `assume`/`admit` anywhere in code, so a `use … as` alias is caught, VP-7; Lean `ofReduceBool`, `trustCompiler`, `skipKernelTC`; Verus `verifier(external)`, `verus_verify(external)`; Kani `any_where`, `stub`, `should_panic`; Dafny `{:only}`, `expect`, body-less declarations) and their next-nearest spellings (P-3 in `tests/proofs.test.mjs`). | example | `tests/ledger.test.mjs` |
| EV7 | A leading bracket citation is always deliberate; any other spelling counts only when its claim exists, so parameter ids and ordinary names are left alone. A bracket right after the test name (pytest `test_x[K1]`, JUnit `x(int)[1]`) is a parameter id and cites nothing, even when it is a live id. A retired kept key is dropped quietly. | example | `tests/ledger.test.mjs` |
| EV10 | A leading bracket citation on a suite (a node:test `describe` or parent test, written as `<testsuite>`) reaches the cases inside it that cite nothing themselves; the innermost citing suite counts, and the case is labelled with the suites from it inward (real node:test output). A suite that is a file-level grouping is not a describe and its citation reaches nothing: every suite of a jest-junit report (named after the file's first describe), and any suite in which a case is named after the suite (VA-8, real jest-junit output). | example | `tests/readers.test.mjs` |
| EV11 | A pass recorded by typing an exit code (`record --format exit`, no digest of output) is not evidence by default: the obligation or kept case fails, naming `harness run`; a typed fail still fails. A person may set `evidence.require_run` to false: the pass is then marked "exit code TYPED IN", and every report names what was typed in and prints the setting (VA-9). A pass `harness run` observed names its command in the detail, `pass (ran: <command>)`, so a run of `true` is seen (V2A-8). | example | `tests/gate.test.mjs` |
| EV8 | The revision is a fingerprint of content, not history (stale evidence names the top-level entries that changed since it was recorded): it moves when a file outside `.harness/` (or outside another package's harness files) is edited, added or deleted (also one Git was told to stop watching, and a source file in a submodule, whose ignored output does not count); it does not move on staging, committing, or a clean checkout of the same content; a Git failure is an error, never a clean tree. | example | `tests/ledger.test.mjs` |
| EV9 | A proof record is tied to its statement only when the statement's text is in the proof source (how, in PF1). | example | `tests/ledger.test.mjs` |
| PF1 | The statement tie is a declaration the checker elaborates, not a substring: comments, strings, Lean syntax quotations and dead code (after Lean's `#exit`, outside a TLA+ module) do not count; the declaration starts its line (attributes and modifiers apart) and is followed by its proof or body (Lean `:=`, `where`, `\|`; Rust and Dafny `{`; TLA+ the end of the definition), so `… ∨ True` or one more `ensures` does not tie; a Verus item is inside `verus! { }` or marked `#[verus_verify]`; a Kani function carries `#[kani::proof]`; a TLA+ definition is listed under `INVARIANT` or `PROPERTY` in a `.cfg` passed as a proof file, outside comments; a Bend statement is a `def` other than `main` that `main` reaches through calls (VP-13); an unterminated comment or string makes nothing in the file count. Lean `include` and instance-implicit `variable [..]` (which add a hypothesis the text does not show) and Rust `#[cfg(..)]` (other than `cfg(kani)`) are reported by the scan. Lean cases run on real Lean 4.15; Verus, Kani, Dafny, TLA+ from their documentation and source. The declaration prefixes take time linear in the line (VB-9: a Rust attribute holds no "]" outside one nested pair). | example | `tests/proofs.test.mjs` |
| PF2 | A proof record is tied to the files the checker read: every proof file is inside the repository and not ignored by Git, and the gate reads each again (a file changed or gone since its scan fails the proof). `run --engine` runs the checker and records a proof only when the command reads each file (an argument, a folder it names, or the Lake package or Cargo crate that `lake build`, `cargo verus` or `cargo kani` builds; nothing else). An exit code typed into `record --format proof` is marked typed in, in the pass detail and in a note of every gate report, in CI or not. | example | `tests/proofs.test.mjs` |
| PF3 | Where an engine's exit code does not mean proved (`other`, `bend`: z3 exits 0 when it prints `sat`), a passing proof record needs the checker's output and the line that says proved; `record` and `run --engine` refuse without it, and the gate fails a record that did not read it. For a proof, `--expect` is a whole line of the output, never a piece of one; `--expect-all` needs every non-blank line to be that line (SMT: every `check-sat` is `unsat`). Real z3 4.x output. | example | `tests/proofs.test.mjs` |
| PF4 | A proof record carries the fingerprint of the marker list it was scanned with (the scan rules' version, the built-in markers and the team's `proof.forbid`); when the list in force differs, the gate fails the proof until it is recorded again. The team's markers are printed in every gate report's settings line. | example | `tests/proofs.test.mjs` |
| PF5 | The built-in markers are looked for in code and strings, never in comments, with each engine's comment rules (Lean `--` and `/-` open a comment even inside a notation, checked on real Lean 4.15); plain words are whole names (`sorry_free` is not `sorry`). An unterminated comment or string, or an engine with no known syntax, means the whole text is searched; the team's own markers are searched everywhere. A marker that is a false alarm can be waived only by a person at a terminal (`record --format waiver`), for one marker in one file's exact content; every waiver standing in the ledger is listed in every gate report, and a pass that used one says so. | example | `tests/proofs.test.mjs` |
| PF6 | A folder given as `--proof-file` stands for the engine's source files in it, at any depth, that Git does not ignore (an engine with no known extensions cannot take one). For a Lean 4 proof Lean was not asked about (PF8 relaxed), the `#print axioms` line for the contract's theorem (exact full name, VP-3) in the checker's output (`run`) or in `--axioms-file` (`record`) is read: a theorem resting on anything beyond `propext`, `Classical.choice` and `Quot.sound` fails, two such lines fail (the proof can print one itself), and a pass without that line says the axioms were not checked (real Lean 4.15 and Lake output, including an axiom from an imported file). | example | `tests/proofs.test.mjs` |
| PF7 | The statement and the proof source are compared in Unicode NFC, so a file saved decomposed (NFD) ties to a contract written composed (Rust normalizes identifiers to NFC); nothing else is forgiven (`ℕ` is not `Nat`, `n+0` is not `n + 0`). When the tie fails, `record` names the line of the proof files nearest to the statement. | example | `tests/proofs.test.mjs` |
| PF8 | For Lean 4 the harness asks Lean itself (VP-1, VP-3, VP-4). The contract names `theorem` (full name), `module` and `context` (the modules the statement is read with; not the proof module) and may list accepted `axioms` (never `sorryAx`), all signed. After the checker ran, `run --engine lean4` builds the module and the context with the project's Lake, compiles the statement importing only the context, and runs a program elaborated with Lean's own library only that loads them as data and prints one line, which must appear exactly once: whether the theorem's type and the statement's are the same expression up to binder names and implicit/explicit marks (`Expr.eqv`, alpha-equivalence), the axioms Lean collects, and whether every constant the theorem rests on outside Lean's library passes the kernel again. The gate counts the proof only when it is a theorem in that module, the types are the same, the kernel agrees, every axiom beyond the standard three is listed in the contract, and the context files are unchanged; it fails it with Lean's reason otherwise. A context module that imports the proof module, or a project module named like Lean's own library, is refused. `proof.require_run` (default true): a typed-in exit code, for any engine, and a Lean proof without this check do not count; false is printed in every report, by every `gate` run, and shows against the lock. Markers that only change what the text means (D8: `macro_rules`, `notation`, instances, `namespace`, `open`, `include`, instance `variable` ...) count only when Lean was not asked. Real Lean 4.15 for every verification file and this round's own (`tests/lean-pin.test.mjs`, skipped with a printed reason without Lean). | example | `tests/lean-pin.test.mjs` |
| PF9 | `run --engine` starts only one of the engine's own checkers (lean4: `lean`, `lake env lean`, `lake build`; verus: `verus`, `cargo verus`; kani: `kani`, `cargo kani`; dafny: `dafny verify`; tla: `tlc`, `java -cp … tlc2.TLC`, `apalache-mc check`; bend: `bend run-rs`, `bend run`, `bend run-c`; a declared engine its `checkers`; `other` the settings' `proof.other_checkers`). Any other program, or a Lean option that runs or loads something else (`--run`, `--plugin`, `--load-dynlib`, `-D`), is refused before anything runs, and nothing is recorded. A declared engine or `other` may not name a built-in engine's checker. The command is stored in the record; the gate prints it beside the proof and fails a run record whose command is not a checker under the settings in force, or that does not say which command ran (VP-2). | example | `tests/proofs.test.mjs` |
| PF10 | A proof no checker was asked about (every engine but Lean 4 with its PF8 check; Lean 4 when `proof.require_run` is false and no check ran) passes only as "accepted by the checker, NOT PINNED", with the files a person must read named in its detail and in a note of every gate report. `proof.unpinned` is `list` (the default) or `refuse` (the gate fails such proofs); either value is printed in the settings line (D4). | example | `tests/proofs.test.mjs` |
| PF11 | SMT-LIB is a built-in engine `smt` (checkers `z3`, `cvc5`): read with `;` comments, `"..."` strings and `\|quoted\|` symbols; exactly one `(check-sat)` in code across the proof files; the whole output is the one line `unsat`; `(echo`, output options, `(push`, `(pop`, `(reset`, `(exit`, `(get-…)`, `(check-sat-assuming`, `(include` and the literal `(assert false)` are markers. Engine `other` with `--expect` passes only when the whole output is that line (VP-5, VP-9). Contradictory assertions in general cannot be seen, and the documents say so. Real z3 for every verification SMT file (`tests/smt.test.mjs`, skipped with a printed reason without z3). | example | `tests/smt.test.mjs` |
| PF12 | A declared engine has a minimum strength: at least one plain `forbid` marker, a whole success line (`expect` or `expect_all`) whether or not exit 0 means proved, and `checkers` that are neither a built-in engine's nor a program that runs or prints what it is given (`sh`, `env`, `node`, `python`, `echo`, `true` ...). Its definition, success line and checkers included, is printed in every report, and a change to it after `harness lock` is named by `lock --check` and in the gate's notes (VP-8). | example | `tests/proofs.test.mjs` |
| RT1 | Retracting a record is a person's act: refused without a terminal, and named in every report at its revision with what it took back: kind, target, verdict and record id (VA-6). | example | `tests/cli.test.mjs` |
| RT2 | A failing result or judgement of a hard-stop obligation cannot be retracted: the CLI refuses it and the gate refuses a ledger that does at this revision, naming the retraction to take back (VA-5, VA-6); a retraction at another revision judges nothing now and is left alone. A person re-signs the contract instead. | example | `tests/gate.test.mjs` |
| RT3 | A retraction can itself be retracted; the record it named then counts again. | example | `tests/gate.test.mjs` |
| AT1 | `.harness/attested.jsonl` holds only the records a person or a reviewer makes: judgement, review, retract, waiver, failfirst, and flake (a quarantine's evidence). A test result, an unknown kind, or a record that does not say its contract, who made it, how (`via`) and on which day, is refused; so is a fail-first record that does not name its failing cases, its obligation (`obligation_sha256`) and how it is known (`how`: observed, with `output_sha256` and the command, or attested), and a flake record that does not name its obligation. A field the reader does not know, or one of another kind, is refused by name, and so is a day that is not a real date; a record dated after the gate's day makes the gate invalid (R7, V2R-10). A merge conflict marker is named as one: remove the markers, keep both sides: the gate is invalid and names the line and what to do. The schema `attested-record.schema.json` names the same kinds. | example | `tests/attested.test.mjs` |
| AT2 | Each record's id is the hash of its own content (key order and spacing do not matter); a line whose content does not match its id was edited after it was made and is refused, and so is a flake record whose carried runs do not match their own ids. | example | `tests/attested.test.mjs` |
| AT3 | The file is a set, not a chain: line order, a record written twice, key order, Windows line endings, a byte-order mark and blank lines change neither the report (byte for byte, seeded shuffles) nor the digest the lock anchors. `harness init` writes `.harness/.gitattributes` (`attested.jsonl merge=union`): two branches that each add a record merge with no conflict in the file (real Git); both moved the lock, so a person locks again. | generated | `tests/attested.test.mjs` |
| AT4 | Every record counts only for the contract version it was made for (R4, amended: fail-first records and flake evidence used to count across versions); a fail-first record and flake evidence only for the obligation (id and statement) they name; a judgement or a review only for the code it was made for. A fail-first record and flake evidence come from any revision of the code (FF1, Q2). Anything else is listed as stale with the reason (what changed), and a policy obligation that fails names its stale judgements. | example | `tests/attested.test.mjs` |
| AT5 | A record from the file counts exactly as the same record in the ledger would: the gate reads one list (the ledger, then the file's records in a fixed order: a retraction after what it takes back), so PJ1 (a failing judgement is a veto, whatever the line order), RT2 (a hard-stop's failing judgement cannot be retracted, even by a line written by hand), RT3 and PF5 (a waiver of one marker in one file's content, at the path it names (V2R-10); real Lean 4.15 in CI) hold unchanged. | example | `tests/attested.test.mjs` |
| AT6 | `quarantine add` writes the runs its flake evidence rests on (every record of each revision at which a listed case disagrees) as one flake record; the reader needs two distinct runs at one revision (the same run carried twice is one). Those runs are read only as flake evidence, so a quarantine made at a desk holds in a CI gate with a fresh ledger (VA-7), and they never count as a pass: an obligation with only a flake record has no evidence for this code. | example | `tests/attested.test.mjs` |
| AT7 | The lock covers the file: `attested_sha256` (a digest of the set) and `attested_ids` (its records). The lock follows by itself only a record a person made at a terminal in that same command, and only from the state it knew (LK1, VA-4). A record made without a terminal (an agent, a script, the test switch) is written but does not move the lock (R3, V2R-4); with a line added, removed or edited by hand, it is drift for `lock --check` (which lists each record added or removed, and any bad line, instead of stopping), and none of the file's records counts until a person runs `harness lock`. Before it writes, `harness lock` lists each record added or removed since the last lock (kind, target, what, by whom, how it says it was made, id; a removed record is looked up in the file as the last 50 commits held it), after a merge too, and at a terminal asks the person to type `lock` (V2R-6). A lock written before this covered the file counts as anchoring an empty one; one that does not list its records lists every record. | example | `tests/attested.test.mjs` |
| AT8 | Every gate report lists, in one place, each record it took from the file: kind, target, verdict, who, on which day, at a terminal or not, copied from a ledger or not, whether it is in the last commit, and its status in one of five words (R6, V2R-9): used (the decision read it), unused (current, but nothing read it: a judgement of a non-policy obligation, flake evidence with no quarantine, a waiver for other content), stale, retracted, not anchored (`attested` in `gate.json`, "Records that travel" in `GATE.md`). The records the decision rests on come first, on the console (up to twenty) and in `GATE.md`; the others are counted after them, never in their place (V2R-7). The notes name records made without a terminal, copied ones and records not committed yet. | example | `tests/attested.test.mjs` |
| AT9 | `record --format judgement`, `review`, `failfirst` (with `--by`; a person's act since R4), `run --fail-first`, `waiver`, and `retract` of a record of the file write to the file, never to the ledger, so the gate reads each once (W-2, VP-6); a retraction of a ledger record stays in the ledger. The failure for a missing person's record says where it is kept. | example | `tests/attested.test.mjs` |
| AT10 | A project with person-made records an older version wrote to the local ledger keeps working: they count at the desk, and every report names them as local only, without vouching for them (this version never writes them there, so they may have been written by hand). `harness attest --from-ledger` is a person's act at a terminal (R5, V2R-5, V2R-11): it refuses a ledger whose chain does not verify (or that drifted from a lock anchoring it), lists each record in full (kind, target, verdict, who, how the ledger says it was made, day, and whether it is for this contract and this code), asks the person to type `copy`, and marks each copy (`from_ledger`, `copied_via`), which every report shows as "copied from a ledger". It does not copy an older fail-first record (FF1). The copy never removes its original (AT11): the desk gate reads both, a CI gate with its own ledger reads the copy. | example | `tests/attested.test.mjs` |
| AT11 | Nothing in the file removes, replaces or takes back a record of the ledger (R1). No field of a file record (such as `from_ledger`) suppresses a ledger record; a ledger record and a file record are one record only when their ids are equal. A retraction in the file takes back only a record of the file: one aimed at any other id is listed as stale and takes back nothing. So a result CI recorded in its own ledger always stands (V2R-1, V2R-2). | example | `tests/attested.test.mjs` |
| AT12 | The file is exactly as trustworthy as the lock (R2, V2R-8): its records count only while the committed lock anchors exactly the file as it is now. With no lock, or with drift, none of them counts, each is listed as "not anchored", and the gate is invalid and says what a person does next (read the records, which `harness lock` lists, and lock). The pure gate counts the records only when the loader says they are anchored. | example | `tests/attested.test.mjs` |

## Gate

The global laws G1-G7 are the gate's laws. These are local to one kind of obligation.

| Id | Law | Tier | Test |
|---|---|---|---|
| GD1 | Precedence: any refusal makes the decision invalid, then a failed hard-stop obligation halts, then any failure rejects, else it commits. | example | `tests/gate.test.mjs` |
| EC1 | Evidence is bound to the code, not to the contract version: a result for an obligation that still exists counts after a person re-signs a changed contract (G4 refuses only evidence for a removed one under the same contract). | example | `tests/gate.test.mjs` |
| MU1 | The latest mutation run at this revision is the one counted. Its `mutation_scope` is recorded and not read: a later partial run replaces a full one. | example | `tests/gate.test.mjs` |
| FF1 | A fail-first record counts from any revision of the code (it is about the old code), but only for the contract version and the obligation (its id and its claim's statement) it was made for, so a re-signed claim needs its own (R4, V2R-3, amended: it used to count across contract versions). It counts only when the harness observed the run (`harness run --fail-first`: `output_sha256` and the command) or a named person attested it at a terminal (`record --format failfirst`), and then every report says "attested by <who>, not observed". It counts only while one of the cases that failed is among the target's cases at this revision: another test's failure is not this check's. A record without these marks (an older ledger) does not count. | example | `tests/gate.test.mjs`, `tests/attested.test.mjs` |
| UC1 | The latest count of uncited failures per report source replaces the earlier one. | example | `tests/gate.test.mjs` |
| PJ1 | A recorded failing judgement is a veto: a later pass does not erase it, only a person's retraction does; on a hard-stop obligation, where the retraction is refused (RT2), the detail says a person changes the contract and signs it again (V2A-7). A judgement by someone other than the judge the contract names is said in the obligation's detail and in the notes. | example | `tests/gate.test.mjs` |

## Rails

| Id | Law | Tier | Test |
|---|---|---|---|
| Q1 | A quarantine names its cases, the day it was added and how (`via`); the gate refuses one without them, one longer than 90 days from `added`, or one added after the as-of date; `quarantine add` refuses a hard-stop obligation, which the gate would never set aside. | example | `tests/gate.test.mjs` |
| Q3 | Flake evidence is one case passing in one record and failing in another at one revision. Disagreement inside one record is a rerun, and a case that passed after retry is not a real failure: neither is flake evidence. The gate names a case that passed after retry and says to record with retries off (decision 6). | example | `tests/readers.test.mjs` |
| Q2 | A quarantine sets aside the cases the ledger shows flaky (at any revision), not the obligation: a failure of any other case at this revision fails the obligation, and a listed case never seen flaky cannot be set aside. A quarantine is not a run (VA-3): with no result recorded at this revision, or only results of set-aside cases when the ledger shows other cases of the obligation, it fails with "no evidence for this code". At least one case not set aside must run at this code, not every one: a renamed test must not strand the quarantine (V2A-5; held for a single-case obligation, mutant M7). | example | `tests/gate.test.mjs` |

## Reuse

| Id | Law | Tier | Test |
|---|---|---|---|
| PK1 | A pack is valid only if every item has a known kind, a unique id, a summary, a known status and an existing file. The shipped pack is valid. | example | `tests/packs.test.mjs` |
| PK2 | Search is deterministic and ranks title and tags over summary. | example | `tests/packs.test.mjs` |
| PK3 | A repository pack is found next to the shipped one and overrides it by name. | example | `tests/packs.test.mjs` |
| PK4 | Capture never overwrites an item. | example | `tests/packs.test.mjs` |
| PK5 | Capture updates the index and the version in the same step. | example | `tests/packs.test.mjs` |
| PK6 | A pack named `local` cannot be added to another repository: it would overwrite the receiver's captures. | example | `tests/packs.test.mjs` |
| PK7 | Updating a pack never silently drops an item the receiver has. | example | `tests/packs.test.mjs` |
| PK8 | A pack is shared by exporting it under a team name. | example | `tests/packs.test.mjs` |
| PK9 | A shipped pack cannot be shadowed by capturing into its name. | example | `tests/packs.test.mjs` |

## Export

| Id | Law | Tier | Test |
|---|---|---|---|
| TN1 | Every gated obligation and kept case becomes one critical lens; every review lens becomes one soft lens. | example | `tests/tnh.test.mjs` |
| TN2 | An invalid gate, or a gate with no review, is not exported. | example | `tests/tnh.test.mjs` |
| TN3 | Holes and quarantines are listed as not mapped, never exported as passing. | example | `tests/tnh.test.mjs` |
| TN4 | The export is never greener than the gate: a critical lens carries the gate's own decision, and reviews are combined as the gate combines them. | example | `tests/tnh.test.mjs` |

## Command line

| Id | Law | Tier | Test |
|---|---|---|---|
| X1 | Bad input is a named refusal with exit 3, never a stack trace and never exit 0 (an unknown `guide` word too; the words the gate and the refusals use have entries). | example | `tests/cli.test.mjs` |
| X2 | `sign` refuses when there is no terminal; every person-only refusal gives the exact command for a person to run in a terminal. | example | `tests/cli.test.mjs` |
| X3 | A report with no cases, no citations or an unknown deliberate citation writes nothing to the ledger. | example | `tests/cli.test.mjs` |
| X4 | The documentation, the schemas and the vocabulary in code do not drift apart. The showcase replays only what the CLI printed: every recorded case is run again and must match byte for byte (output, exit code, verdict, grid, kept rail); the recorder is reproducible, so nothing is masked (R-2). In the showcase every case and control is reachable by keyboard; arrows, Home and End move between cases, and arrows between steps, keeping focus and not scrolling the page (R-12, checked in headless Chrome when one is installed). No generated folder keeps a file the build no longer makes: `--check` names it, the build removes it (R-16). | example | `tests/docs.test.mjs` |
| X5 | Options are never dropped silently: an unknown option or a missing value is refused; `help` names every option each command reads; the installer refuses an unknown `--scope`, and `--dest` with `--scope user`. | example | `tests/cli.test.mjs` |
| X6 | Run through a symbolic link, the CLI still runs. | example | `tests/cli.test.mjs` |
| X7 | A report the reader cannot fully account for is refused whole. | example | `tests/cli.test.mjs` |
| X8 | A command that could not be started is refused, not recorded as evidence. | example | `tests/cli.test.mjs` |
| X9 | The same report file is refused for different code: JUnit, PIT, mutation-elements and fail-first reports alike. | example | `tests/cli.test.mjs` |
| X10 | From any folder inside the project, a command finds it by walking up to the nearest `.harness/`, never past the top of the Git repository. `init` creates the harness at the top of the repository, wherever it is typed (`--here`: in this folder), and recognises the test files of the common runners, skipping virtualenvs and vendored code. For each ecosystem it detects it prints how that runner writes JUnit XML and how a test cites there (`tests/readers.test.mjs` holds the recipe table). | example | `tests/cli.test.mjs` |
| LK2 | The lock covers `quarantine.json`: `quarantine add` and `lift` move it; any other edit is refused by the gate and is drift for `lock --check`. Writing the lock is a person's act, refused without a terminal; `lock --check` is open to all; a lock written with the test switch is named in every report (VA-4). A lock written before it covered `quarantine.json` is named as old, not as a hand edit (VB-11). | example | `tests/cli.test.mjs` |
| X11 | `--rev unversioned` is refused inside Git: it would switch the gate to judging the latest run only. | example | `tests/cli.test.mjs` |
| X12 | `run` prints the last 40 lines of a command's output when it does not pass (the counterexample is not lost), and `help` names every option `run` reads. | example | `tests/cli.test.mjs` |
| X13 | The shipped CI job's harness steps, run in order on a repository that followed the loop in `SKILL.md` (which says to lock), reach the gate and decide; the job installs nothing the guides never create, and its summary step survives a job that stopped early. | example | `tests/cli.test.mjs` |
| X14 | A record is marked as made in CI when a host's own variable says so (GitHub Actions, GitLab, Jenkins, Azure Pipelines, CircleCI, Buildkite, TeamCity, Bitbucket) or `CI` is true in any letter case or 1; the record keeps the variable (`ci_env`). `CI_VARS` lists every variable read; the showcase recorder blanks them all (VB-8). | example | `tests/cli.test.mjs` |
| X15 | On Windows, `run` starts the command through cmd.exe as one command line with every argument quoted and every special character escaped (twice for a `.cmd`/`.bat` shim found on `PATH`), so an argument with a space or a `%` stays one argument, unexpanded; elsewhere no shell is used. Checked by the command line it builds, not run on Windows. An argument holding a line break is refused on Windows; a dot is an extension only when PATHEXT lists it (VA-15). | example | `tests/cli.test.mjs` |
| X16 | Signing shows, and `MAP.md` lists, what the signature locks for each proven obligation: its statement (the first 200 characters, white space collapsed, marked when cut), engine, subject, bounds and bridge. | example | `tests/proofs.test.mjs` |
| X17 | A JUnit report in which no case cites an obligation and every case is an error (a run that crashed before any test ran, such as a pytest collection error) is refused as a crash, naming each errored case, its message and the error lines the report holds; nothing is recorded. Advice on naming tests is given only when tests ran (V2A-9). | example | `tests/readers.test.mjs` |
| CF1 | Settings are a closed tree: an unknown or misspelt key, a section that is not an object, or a `null` value is refused and named, never replaced by a default. The schema closes the same sections. A top-level `$schema` (text) is allowed, for an editor (VA-16). | example | `tests/cli.test.mjs` |
| CF2 | `proof.forbid` names engines only: a key that is not an engine (`lean` for `lean4`) is refused, by `check` as well as by every command that reads the settings. | example | `tests/proofs.test.mjs` |
| CF3 | A team declares a proof engine under `proof.engines` with no code change. A declaration may not redefine a built-in engine, must look for at least one marker, must say whether exit 0 means proved and, when it does not, name the success line (which `run` and `record` then use, refusing another); every field but `patterns`, `expect`, `expect_all` and `note` is required (including `checkers`, PF9), unknown fields and invalid regular expressions are refused. The contract's engine is valid only while declared; every report prints each declared engine whole. | example | `tests/proofs.test.mjs` |
| LK1 | Once a lock exists, every append moves its anchor: removing records afterwards leaves the lock pointing at a record that is gone. The anchor moves only from the state the lock knew just before the command's own change: an edit made by hand first is never re-anchored by a later `record`, `keep` or `quarantine`, which says so (VA-4). | example | `tests/cli.test.mjs` |
| LK3 | `lock --check` says what a pack change is and what a person does: for a pack that ships with the harness, the version the lock was written with and the version now, that the harness was upgraded and nothing in the repository changed, and to read CHANGELOG.md and run `harness lock`; for a team's pack, the `.harness/packs/<name>` folder to diff. A change to the shipped core pack bumps its version, the changelog names the new version, and its upgrade list quotes the drift line (V2A-3). | example | `tests/cli.test.mjs`, `tests/docs.test.mjs` |

## Maps

A map is a diagram of a skill, a workflow or a pipeline, written as data in `maps/` and drawn by `npm run docs`.
The protocol is in [`MAPS.md`](MAPS.md).

| Law | Statement | Tier | Test |
|---|---|---|---|
| MP1 | A map is well formed: it is a JSON object whose `nodes`, `edges` and `walks` are lists and whose `covers` is a non-empty list of files outside `maps/` (R-5, R-17), with a title, a question, lowercase names, labelled steps (none named END), lines between real steps, a condition on every line, a stop reason on every line to END. Only the exact word `always` means always: another case or a synonym (`otherwise`, `else`, `true`, `default`, ...) is refused, so MP3 and MP4 cannot be dodged by spelling (R-7). A condition is one lowercase word (`[a-z][a-z0-9_]*`), so punctuation or a look-alike letter cannot stand in for always (VB-5). A gate that passes on `always` or on every one of its lines is refused: it never refuses (VB-6). A covered path is normalised and must stay inside the repository and outside `maps/`; `gate`, `effect` and `repeatable` are booleans and `does` is text (VB-7). | example | `tests/maps.test.mjs` |
| MP2 | Every step can be reached, and from every step the run can end. | example | `tests/maps.test.mjs` |
| MP3 | The first line that holds wins: `always` comes last, and no condition is listed twice at one step. | example | `tests/maps.test.mjs` |
| MP4 | Every way back carries a condition that can turn false: no loop is made of `always` lines alone. | example | `tests/maps.test.mjs` |
| MP5 | A step that asks a person has a line for `waiting` (nobody answered), and that line reaches END without coming back to the same step (R-7). | example | `tests/maps.test.mjs` |
| MP6 | A step with a side effect cannot be reached without going through a gate along one of the lines the gate names in `passes` (MP1 requires the list; a refusing line out of a gate leaves the run ungated; a map with no gate leaves every step ungated), and cannot run twice unless marked repeatable (R-6). | example | `tests/maps.test.mjs` |
| MP7 | Every walk ends where it says and uses every answer; together the walks take every line; the drawing shows every step and line. A walk is cut only after it could have gone round every step once per answer (R-17). | example | `tests/maps.test.mjs` |
| MP8 | A map carries the digest of the text it covers and the name of who confirmed it; when that text changes the map is stale. A `covers` entry names a file and may name the line where the watched text starts (`section`, included) and the line where it stops (`until`, not included); without `section` it starts at the top, without `until` it runs to the end. Each named line must occur exactly once in the file as a whole line, compared after removing a trailing carriage return and trailing spaces; missing, twice, blank or out of order is a refusal naming the line, the file and what to do. No line is interpreted (heading, fence, list, HTML): the digest is of exactly the lines between the two, so no edit between them can pass unnoticed (V2A-1, replacing the heading reading of R-1 and VB-1). An unknown key in a `covers` entry is refused (MP1), so a misspelt `until` cannot quietly watch to the end. The docs build reads the loop through the-loop's own `covers` with the same function. The pre-commit hook judges what is staged, from a copy of the index, not the working tree (R-3); the files `PORTABLE` names run the protocol and both hooks in a fresh repository (R-10). `touched` says it could not tell, and exits 1, when the base commit is empty, all zeros or not in the clone, and lists every exemption and key pattern a change adds or removes (R-4). A merge that needs no conflict resolution is checked by `pre-merge-commit`, the same check (VB-12). | example, generated | `tests/maps.test.mjs` |
| MP9 | Every key file is covered by a map, or exempt with a reason of at least 12 characters; an exempt file exists, matches a key pattern and is not also covered. The files are listed by Git: outside a Git repository, or without `maps/index.json`, the check fails (R-5). Git lists them with `-z`, so a path Git would quote (a non-ASCII letter, a tab, a quote) is read as written, here and in `touched` (VB-2). | example | `tests/maps.test.mjs` |

## Holes

Stated the way the harness asks its users to state them.

| Hole | Reason | Owner | Revisit |
|---|---|---|---|
| HOLE-PROOF | No global law is machine-proven. `decide` is small and pure, so G1, G2 and G7 are natural first theorems for a Lean or Bend model, with a generated bridge against the JavaScript. | maintainers | 2027-03-31 |
| HOLE-XCHECK | No second implementation cross-checks the gate (for example a Haskell `decide` run against the same ledgers). | maintainers | 2027-03-31 |
| HOLE-JAVA | Java report readers are tested on hand-written fixtures, not real Surefire, Gradle or PIT output. The CI job `java-example` is the first real run. | maintainers | first CI run |
| HOLE-TNH | The tnh export was checked by hand against the tnh binary (commit f569e41: `validate` accepts it; `cycle` agrees on one committing and one rejecting example). It is not checked in CI, because tnh is a private repository. | maintainers | when tnh is public |
| HOLE-SIGN | The CLI cannot prove a person signed, retired a kept case or recorded a judgement: it refuses without a terminal, but a pseudo-terminal passes that check (and is recorded `via: terminal`), and whoever can write `.harness/` can write those records by hand. 10-limits item 2 names every person-only act (`sign`, `lock`, `quarantine add`, `keep retire`, judgements, retractions, waivers, `attest --from-ledger`; V2A-6, held by a docs test). Mitigation is review of `.harness/` (CODEOWNERS) and `harness lock --check` in CI, which covers the kept cases and `quarantine.json` (LK2). | by design | — |
| HOLE-CONFIG | `config.json` is not signed. Relaxing it is reported by `lock --check` and in every gate report ("Gate settings"), not refused. | by design | — |
| HOLE-WINDOWS | Not run on Windows. `harness run` starts commands through a shell there; this path is untested. | maintainers | first CI run |
| HOLE-RECORD | A report is recorded as given; the CLI cannot know it came from a real run. Mitigation is recording in CI from an emptied report folder, as the shipped workflow does. | by design | — |
| HOLE-BOUNDARY | What Git ignores is outside the revision: files matched by `.gitignore` or `.git/info/exclude`, and the targets of links that point outside the repository. Mitigation is CI on a clean checkout. | by design | — |
| HOLE-OVERRIDE | `--rev` and `--as-of` are accepted from whoever runs the command. Records made with `--rev` are marked and reported; CI must not pass either flag. | by design | — |
| HOLE-LIVE | The Copilot and Claude packaging was not exercised in a live agent session. | maintainers | first team use |
