# Starting from zero: a codebase with no tests

The harness does not need an existing test suite. It needs one claim. A repository with no tests is the case where
it helps most, because the first thing it produces is an honest map of what is not checked.

Do not try to cover everything. Coverage written in a hurry is slop: it looks like safety and holds nothing.

## The first hour

1. **Pick one thing that must not break.** One user story, one calculation, one endpoint. If you cannot choose,
   pick what broke last, or what would cost most if it broke.
2. **Give the code a test runner.** The harness reads the report; the runner is yours.
   1. Python: `pip install pytest hypothesis`, then a `pytest.ini` with `testpaths = tests`, and
      `pythonpath = src` if your code is under `src/`.
   2. Java (Maven): add `org.junit.jupiter:junit-jupiter` and `net.jqwik:jqwik` as test dependencies. Surefire
      writes `target/surefire-reports/`. `examples/booking-java/pom.xml` in the agentic-test-harness repository on GitHub is a complete file (it is not
      installed with the skill).
   3. No build tool? Run each check as a program: `harness run --target C1.a --seed <n> -- java -cp out C1aCheck`.
      Its exit code is the verdict, and a failing run prints the end of its output.
   4. Add the report folder to `.gitignore`.
3. **`harness init`**, from anywhere in the repository. It creates `.harness/` at the top and tells you no tests
   were found.
4. **Write one to three claims** about the thing you picked, in `.harness/contract.json`. One sentence each, that
   could be shown false.
5. **Write down what you are not checking, as holes.** Every area you know is untested gets an obligation with
   `"depth": "hole"`, a reason, an owner and a date. This is the step people skip. Without it the gate would be
   green over a codebase nobody has looked at; with it, `harness map` shows the debt and each hole comes due.
6. **Search the pack** (`harness reuse search <words>`), then write the first checks. Start with:
   1. one `example` per claim, with the expected value taken from the story;
   2. one `generated` check if the claim is a rule (`harness reuse search --kind relation <words>`).
7. **A person signs.** `harness sign --by "<name>"`.
8. **Run, record, gate.** The gate will commit with a long "did not establish" list. That list is the plan.

## When nobody knows what the code should do

Old code often has no specification: the only description of the behaviour is the behaviour. Then the first
tests record what the code does today (characterisation tests). That is allowed, and it is marked for what it is.

1. Use `"oracle": "recorded"` and name the person who looked at the recorded output and accepted it
   (`"approved_by"`). A recording detects change, not correctness.
2. Write the claim as what you are protecting: "The invoice total for the March sample set does not change."
3. As you learn the real rule, add a claim that states it with a `specified` oracle, and retire the recording.

See `core/characterisation-first`.

## Showing the first checks can fail

A check of behaviour the code already has cannot "fail first". Show it can fail another way:

1. Plant one bug by hand in a scratch copy (`harness reuse show core/essential-mutants`), run the check, and record
   the failing report: `harness record --format failfirst --target C1.a --base-rev "planted: < became <=" --file <report>`.
2. Or run a mutation tool once the suite exists: PIT for Java, mutmut for Python.

## Growing from there

1. Leave the settings lenient at first. The report prints what each setting is letting through.
2. Every bug that reaches you becomes a kept case (`harness keep add`) before it is fixed.
3. Each sprint, close one hole or move one claim one column to the right on the map: example to generated,
   logic to service.
4. Tighten one setting at a time in `.harness/config.json`: reuse, then fail-first, then mutation, then review.
   Fail-first, review and `policy` judgements are made by a person or a reviewer, not by CI: their commands write
   them to `.harness/attested.jsonl`, which you commit, and CI's gate reads them ("Records that travel" in
   `09-ci-and-agents.md`). A judgement or a review is about one state of the code: after a code change, make it again.
5. Put the gate in CI early (`assets/ci-github-actions.yml`), even while it gates three claims. Have a person run
   `harness lock` in a terminal and commit `.harness/lock.json` first: the job's `lock --check` step refuses without it.

## What an agent should do in a repository with no tests

1. Do not generate a test file per source file. Ask which behaviour matters, or propose three candidate claims
   and stop for the person.
2. Mark anything it infers from the code alone as a candidate claim, or as a recorded oracle awaiting approval.
3. Write holes for what it saw and did not test.
