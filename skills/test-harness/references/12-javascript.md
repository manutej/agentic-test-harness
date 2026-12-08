# JavaScript and TypeScript runners

The harness reads JUnit XML. Every common JavaScript runner can write it. This page says how, for node:test, jest,
vitest, mocha and Playwright, how a test cites an obligation in each, and how each runner's "skip", "todo",
"known failing" and "retry" reach the gate.

The reports behind this page are real output of node 22.23.5, jest 30.5.2 with jest-junit 17.0.0, vitest 5.1.2,
mocha 11.8.0 with mocha-junit-reporter 2.2.1, and Playwright 1.65.2. They are test fixtures in the
agentic-test-harness repository (`tests/fixtures/`).

## 1. Write a JUnit report

Start each run from an empty report folder: a report left from an earlier run is refused for new code.

```bash
# node:test (built in; Node 18 and later)
node --test --test-reporter=junit --test-reporter-destination=reports/junit.xml

# jest: add the jest-junit reporter (npm install --save-dev jest-junit)
JEST_JUNIT_OUTPUT_DIR=reports npx jest --ci --reporters=default --reporters=jest-junit

# vitest
npx vitest run --retry=0 --reporter=junit --outputFile=reports/junit.xml

# mocha 11 with mocha-junit-reporter 2.2.1 (mocha 12 cannot load this reporter)
npx mocha --reporter mocha-junit-reporter --reporter-options mochaFile=reports/junit.xml,includePending=true

# Playwright
PLAYWRIGHT_JUNIT_OUTPUT_FILE=reports/playwright.xml npx playwright test --reporter=junit --retries=0
```

Then record, as for any runner:

```bash
harness record --format junit --file reports --tool jest --author "test-author"
```

With node:test, run the folder or let it find the tests. A wrong path can make it write one crashed case named
`test`; `record` then says that no case cites an obligation. Read the runner's own output first.

## 2. Cite the obligation

1. Put the citation first in the test title: `test("[C1.a] rejects an overlapping slot", ...)`.
2. A `describe` (or a parent test with subtests) whose title starts with `[C1.a]` cites it for every test inside it
   that cites nothing itself.
   1. node:test writes the `describe` as its own suite in the report. The harness reads the citation from there.
   2. jest, vitest, mocha and Playwright put the `describe` title into each test's name. A bracket that is not at
      the very start of the name counts only when its claim is in the contract, so a typo there is not refused:
      it is just not a citation. `record` lists the tests that cite nothing; read that list. A suite title that starts with a bracket is a
      citation like a test's: node:test's `describe("[HTTP1.1] keep-alive")` makes `record` refuse an id that is not
      in the contract. Start such a title with a word. jest-junit also names
      each file's suite after the file's first `describe`; that name cites nothing, so a test outside a cited
      `describe` cites only what its own title cites.
3. The identifier form (`C1_a__rejects_overlap`) works too, but titles are free text, so the bracket is clearer.
4. `test.each` and `it.each` titles are fine: `"[C1.a] rejects %s"`. A bracket written right after the name with
   no space (`rejects[K1]`) is read as a parameter id and cites nothing.

## 3. Skip, todo, known failing, retry

None of these is a pass. Where the report shows them, the harness reads them as not passed. Where it does not,
nobody can tell, and the recorded run must not use them.

| Runner | skip | todo | known failing | retry |
|---|---|---|---|---|
| node:test | `skip`: skipped | `todo`: skipped (a todo that fails is a fail) | none | none |
| jest + jest-junit | skipped | written as a pass. The harness sees it only because the file's count leaves it out: every test of that file that took 0 ms is then read as not run | `test.failing`: written as a pass, **cannot be told apart** | `jest.retryTimes`: written as a pass, **cannot be told apart** |
| vitest | skipped | skipped | `it.fails`: written as a pass, **cannot be told apart** | `retry`: written as a pass, **cannot be told apart** |
| mocha + mocha-junit-reporter | left out of the report unless `includePending=true`; absent is not a pass | as skip | none | `this.retries()`: written as a pass, **cannot be told apart** |
| Playwright | `skip`, `fixme`: skipped | none | `test.fail`: read as skipped, like pytest's xfail | `retries`: written as a pass, **cannot be told apart**. With `PLAYWRIGHT_JUNIT_INCLUDE_RETRIES=1` the report shows the failed attempts (`flakyFailure`), and the harness reads the test as passed after retry: not a pass |

What to do:

1. Never cite an obligation in a `todo`, `test.failing`, `it.fails` or `test.fail` test. A known bug is a failing
   test, or a hole in the contract with an owner and a date.
2. Record a run with retries off (or, for Playwright, with `PLAYWRIGHT_JUNIT_INCLUDE_RETRIES=1`; that switch was
   read in Playwright 1.65's source, not run here): no `jest.retryTimes`, `--retry=0` for vitest, `--retries=0` for Playwright, no
   `this.retries()` for mocha.
3. Keep `test.todo` out of the files the recorded run includes. One todo anywhere in a file, even one unrelated to
   any obligation, makes every passing test of that file that took 0 ms read as not run, so an obligation they cite
   cannot pass. The reason: jest-junit writes the todo as a passing case of 0 ms and leaves it out of the file's
   count, and nothing else marks it, so the harness cannot tell which 0 ms pass is the todo (real jest 30.5.2 with
   jest-junit 17.0.0). Delete the todo, or move it to a file the recorded run does not include, then run jest again.
4. Tests with the same title (`test.each(rows)("adds")` without a `%s` placeholder, an `it` or a node:test `test`
   in a `for` loop, at the top of a file or inside a `describe`) are separate tests, read as such: each row is a
   case, any failing row fails the obligation. Only a report that shows a rerun is read as one: pytest with
   pytest-rerunfailures, or a `flakyFailure` element. A placeholder in the title
   makes the report easier to read. Leave jest-junit's root name (`JEST_SUITE_NAME`) at `jest tests`: the reader uses
   it to tell a todo from a rerun, and reads a report it cannot place both ways.

## 4. Flaky tests

If a test passes in one recorded run and fails in another, on the same code, the ledger shows it flaky. Only a
person may quarantine it. A retry inside one run is never that evidence: run the tests again and record each run.
