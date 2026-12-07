# Python: pytest and Hypothesis to evidence

1. Name each test after the obligation it holds, id first, then two underscores:
   `def test_C1_b__overlap_is_symmetric(a, b): ...`  Kept cases: `def test_K1__back_to_back_slots(): ...`
2. Run with a fixed seed and a JUnit report:
   `pytest --junitxml=reports/pytest.xml --hypothesis-seed=20261207`
3. Record it:
   `harness record --format junit --file reports/pytest.xml --seed 20261207 --tool pytest --author <who wrote the checks>`

Alternative to naming: `record_property("claim", "C1.b")` inside the test; the harness reads that property from the report.

**Traps.** A run that collects no tests exits with code 5, not 0, but a wrong `testpaths` can still collect the wrong ones: check the case count the harness prints. Skipped and xfailed tests are not passes. Write the report to a folder git ignores, and delete the old report before each run: the harness refuses a report it has already recorded for different code. `record_property` prints a warning under pytest's default `junit_family=xunit2`; it still works, but naming the test is cleaner.
