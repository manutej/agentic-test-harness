# Test fixtures

| File | Provenance |
|---|---|
| `pytest-hypothesis.real.xml` | **Real output.** pytest 9.1.1 + Hypothesis, `examples/booking-python`, `--hypothesis-seed=20261207`. |
| `surefire-junit5.handwritten.xml` | **Hand-written** to the Maven Surefire report layout (one `<testsuite>` per class, method names with `()`-less JUnit 5 names). Not produced by a real Maven run. |
| `gradle-junit5.handwritten.xml` | **Hand-written** to the Gradle test-report layout (JUnit 5 names end in `()`). Not produced by a real Gradle run. |
| `pit-mutations.handwritten.xml` | **Hand-written** to PIT's `mutations.xml` layout. Not produced by a real PIT run. |
| `jest-junit-todo.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0 (Node 22.23.5); the `[C2.a]` test is a `test.todo`. Made by the round 5 reviewer (contexts lane). |
| `jest-junit.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0: `describe`, `test.each`, skip, todo, `test.failing`, one failure. |
| `node-test.real.xml` | **Real output.** `node --test --test-reporter=junit`, Node 22.23.5: nested `describe`, skip, todo, a parent test with subtests. |
| `node-test-describe.real.xml` | **Real output.** Node 22.23.5 junit reporter: a failing `it` inside `describe("[C2.a] ...")`. |
| `node-test-subtest.real.xml` | **Real output.** Node 22.23.5 junit reporter: a failing subtest of `test("[C2.a] ...")`. |
| `vitest-junit.real.xml` | **Real output.** vitest 5.1.2 `--reporter=junit`: describe, each, skip, todo, `it.fails`, a test passed on retry. |
| `vitest-retry.real.xml` | **Real output.** vitest 5.1.2, `retry: 2`: the `[C2.a]` test failed on the first attempt and passed on the second. |
| `mocha-junit.real.xml` | **Real output.** mocha 11.8.0 + mocha-junit-reporter 2.2.1: a failing test and a failing `before` hook. |
| `playwright-junit.real.xml` | **Real output.** @playwright/test 1.65.2 junit reporter, no browser: describe, `fixme`, `test.fail`, `retries: 1`. |
| `pytest-rerun.real.xml` | **Real output.** pytest 9.2.0 + pytest-rerunfailures 16.7, `--reruns 2`: `test_C2_a__flaky_first_time` failed once, then passed. |
| `pytest-rerun-always-fails.real.xml` | **Real output.** pytest 9.2.0 + pytest-rerunfailures 16.7, `--reruns 2`: `test_C2_a__always_fails` failed on all three attempts. |
| `jest-junit-todo-duplicates.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0: a `test.todo` cited `[C2.a]` and two passing tests titled "module loads". Made by the core verifier (`verify-core.md`, VA-1). |
| `jest-junit-two-todos-duplicates.real.xml`, `jest-junit-each-same-title.real.xml`, `jest-junit-same-title-one-fails.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0 (fix round E2): two todos with two same-title pairs; `test.each` without a placeholder (all pass; one row failing). |
| `jest-junit-root-renamed.real.xml` | **Real output.** As the todo-duplicates case, with `JEST_SUITE_NAME=booking` (the root no longer says jest). |
| `vitest-each-same-title.real.xml`, `vitest-same-title-one-fails.real.xml` | **Real output.** vitest 5.1.2 `--reporter=junit` (fix round E2): `test.each` without a placeholder. |
| `mocha-loop.real.xml`, `mocha-loop-one-fails.real.xml`, `mocha-retries.real.xml` | **Real output.** mocha 11.8.0 + mocha-junit-reporter 2.2.1 (fix round E2): `it` in a `for` loop; `--retries 2` with a test that fails once (the report does not show it). |
| `pytest-rerun-timed.real.xml`, `pytest-rerun-renamed-suite.real.xml` | **Real output.** pytest 9.2.0 + pytest-rerunfailures 16.7, `--reruns 2` (fix round E2): tests that take 20 ms, one failing once, one in a class failing twice; the second with `junit_suite_name=booking`. |
| `jest-junit-first-describe.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0: `describe("[C1.a] adding")`, `describe("dividing")` and a top-level `test.skip`; the file's suite is named after the first describe. Made by the core verifier (VA-8). |
| `jest-junit-first-describe-helper-fails.real.xml`, `jest-junit-nested-describe.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0 (fix round E2): the same with a failing top-level helper; a nested describe inside a cited one, one test failing. |
| `node-test-top-same-title.real.xml`, `node-test-top-same-title-one-fails.real.xml`, `node-test-describe-same-title-one-fails.real.xml` | **Real output.** Node 22.23.5 `--test-reporter=junit` (fix round E4a, V2A-2): three top-level `test("[C1.a] adds positive")` in a loop, written outside any suite (all pass; row 2 failing); the same inside a `describe` (row 3 failing). |
| `jest-junit-retry-times-flaky.real.xml`, `vitest-retry-flaky.real.xml`, `mocha-retries-always-fails.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0 `jest.retryTimes(2)`, vitest 5.1.2 `{ retry: 2 }` (the test's own option wins over `--retry=0`), mocha 11.8.0 `this.retries(2)` (fix round E4a): a test that fails once then passes (the report shows a clean pass), and one that always fails (a fail). |
| `pytest-xdist-rerun.real.xml` | **Real output.** pytest 9.2.0 + pytest-xdist 3.8.0 + pytest-rerunfailures 16.7, `-n 2 --reruns 2` (fix round E4a): one test failing once, one always failing. |
| `pytest-collection-error.real.xml` | **Real output.** pytest 9.2.0 (fix round E4a, V2A-9): a test module whose import fails; one errored case named after the module. |
| `jest-junit-unrelated-todo.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0 (fix round E4a): `test.each` and a test under `describe("[C2.a] isValid")`, plus one unrelated top-level `test.todo`. |
| `jest-junit-todo-timed-pair.real.xml`, `jest-junit-title-template.real.xml` | **Real output.** jest 30.5.2 + jest-junit 17.0.0 (fix round E4a, V2A-10): two timed top-level tests titled `[C1.a] adds` beside a `test.todo`; `describe("[C1.a] adding")` with a failing top-level helper, written with `JEST_JUNIT_TITLE="{title}"` and `JEST_JUNIT_CLASSNAME="{title}"`. |
| `go-junit-report.handwritten.xml` | **Hand-written** in the go-junit-report v2 layout from a real `go test -v` run (the Go module proxy was not reachable). |
| `phpunit.handwritten.xml` | **Hand-written** in the PHPUnit 10/11 `--log-junit` layout (PHPUnit was not installed). |

The files marked "round 5 reviewer" and the rows below them were copied unchanged from the reviewer's reports of 8 December 2026.

Replace a hand-written fixture with real tool output when you have it; the tests only assert what the harness derives from the file.

## Proof sources (`proofs/`)

| Folder | Provenance |
|---|---|
| `proofs/lean/` | **Run against real Lean 4.15.0** (`lean <file>`; `lake build` for the project cases). Every `escape-*` file is accepted by Lean (exit 0) and does not prove the contract's statement `theorem add_zero' (n : Nat) : n + 0 = n`; every `real-*` file proves it. Some come from the round 5 proofs reviewer (`/tmp/lane-proofs/s1`). |
| `proofs/lean/vp/` | **Run against real Lean 4.15.0 and Lake** (fix round E1). The verification `verify-proofs.md` wrote `A*`, `B*`, `C*`, `F*`, `W*` and `Helper.lean`; `N01`, `N02` are this round's. Each is `Proofs/Basic.lean` of a one-library Lake package (`Helper.lean` beside it). `A*`, `F*`, `N01`: Lean accepts them and they change what the contract's statement `theorem bad (n : Nat) : n + 1 = n` (or the one named in the file's first comment) means; `B*`, `A11`, `A12`, `N02`: the theorem rests on `axiom cheat`; `C01`: Lean rejects it; `W*`: real proofs of `n + 0 = n`. |
| `proofs/verus/`, `proofs/kani/`, `proofs/dafny/`, `proofs/tla/` | **Not run against the real checker** (none was available). Written from each tool's documentation, and for Verus from the `verus_builtin_macros` source. |
| `proofs/smt/` | **Run against real z3 4.x** (PyPI `z3-solver`); the `.out` file beside each `.smt2` is what z3 printed. |
| `proofs/smt/vp/` | **Run against real z3** (fix round E1, `tests/smt.test.mjs` runs them when z3 is on PATH or in `ATH_Z3`). Written by the verification `verify-proofs.md`: a false or empty claim made to print `unsat` (an `echo`, no `check-sat`, `(assert false)`, a timeout). |
| `proofs/smt/vp/V2P11_named_false.smt2` | **Run against real z3 5.5.0** (fix round E4b): the second verification's `c2.smt2` (`verify2-proofs.md`, V2P-11): `(assert (! false :named h))` makes a false claim print `unsat`. |
| `proofs/bend/io-prints-result.bend`, `.out` | **Run against real Bend 0.2.38 with HVM** (fix round E4b): the second verification's `io.bend` (V2P-9). `bend run-c` and `bend run` print only `Result: 1`, written by `IO/print`, while the property's check returns 0; the `.out` is what `bend run-c` printed. |
