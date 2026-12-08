# Python: pytest, Hypothesis, mutation, browser

## Naming: how a test cites its obligation

Put the obligation id first in the function name, then two underscores:

```python
def test_C1_a__an_overlapping_slot_is_rejected(): ...
def test_K1__back_to_back_slots_are_not_a_double_booking(): ...   # kept case K1
```

`C1_a` reads as `C1.a`. When you cannot rename a test, cite from inside it instead:

```python
def test_reserve(record_property):
    record_property("claim", "C1.a")
```

(pytest prints a warning that `record_property` does not fit its default report family. It still writes the
property; a suite run with warnings as errors should name the test instead.)

Class-based and parametrised tests work the same way; every generated case of a parametrised test is evidence for
the id in its name.

## Run and record

```bash
pytest --junitxml=reports/pytest.xml --hypothesis-seed=20261207
harness record --format junit --file reports/pytest.xml --seed 20261207 --tool pytest --author "test-author"
```

1. Fix the seed in CI (`--hypothesis-seed`) and pass the same value to `--seed`. A generated obligation without a
   recorded seed fails the gate, because nobody could replay it.
2. Add `reports/`, `.hypothesis/`, `.pytest_cache/` and `__pycache__/` to `.gitignore`. Ignored files do not change
   the revision; untracked ones do.
3. Skipped and `xfail` tests are not passes. A skipped case makes its whole obligation fail, even when its other
   cases pass (a `skipif` on one platform included). Cite an obligation only in cases that run where CI runs.

## Generated depth with Hypothesis

```python
from hypothesis import given, strategies as st

starts = st.integers(min_value=0, max_value=24 * 60 - 1)
slots = starts.flatmap(lambda s: st.integers(min_value=s + 1, max_value=24 * 60).map(lambda e: Slot(s, e)))

@given(slots, slots)
def test_C1_b__overlap_is_symmetric(a, b):
    assert overlaps(a, b) == overlaps(b, a)
```

1. Build valid values directly (`flatmap`, `builds`) instead of filtering invalid ones away. Filtering is slow,
   skews which values get generated, and past a point Hypothesis gives up with a health-check failure.
2. Start from the relation catalogue: `harness reuse search --kind relation property`.
3. When Hypothesis finds a counterexample, add it as an explicit `@example(...)` and `harness keep add` it. The
   shrunk case is the most valuable test you will write that week.
4. Stateful claims (bookings, carts, accounts): `hypothesis.stateful.RuleBasedStateMachine`, with the invariant as
   the claim. See `core/invariant-after-any-sequence`.

## Service scope

1. Plain pytest with `httpx` or `requests` against a locally started service and a real database
   (`testcontainers`), not mocks of your own code.
2. Schema-driven generated checks: Schemathesis reads an OpenAPI document and generates requests. Oracle
   `implicit` (no 5xx, responses match the schema).
3. The form-field question ("does the API serve every field the form needs?") is `core/form-fields-served`. List
   the fields in the contract; do not read the list from the response you are checking.

## Product scope

Selenium or Playwright for Python, driven by pytest, one test per acceptance line. See `07-ui-and-service.md`.
Record with the same `--junitxml` report.

```python
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

def test_C1_e__second_member_sees_a_clear_refusal(driver, booked_room):
    driver.get(f"{BASE_URL}/rooms/{booked_room.id}")
    driver.find_element(By.ID, "start").send_keys("09:30")
    driver.find_element(By.ID, "end").send_keys("10:30")
    driver.find_element(By.CSS_SELECTOR, "button[type=submit]").click()
    alert = WebDriverWait(driver, 10).until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[role=alert]")))
    assert "already booked" in alert.text          # the words come from the acceptance line
```

## Calibration

```bash
mutmut run                          # the totals are in its summary; `mutmut results` lists the survivors
harness record --format mutation-summary --killed 41 --survived 6 --timeout 1 --no-coverage 2 --tool mutmut --scope "booking/"
```

mutmut's own report formats differ between versions, so the harness takes its counts. cosmic-ray works the same
way. Count a mutant as killed only when a test failed on an assertion.

## Static scope

```bash
harness run --target C3.a --expect "Success" -- mypy booking/
harness run --target C3.b -- ruff check .
```

## Common traps

1. A wrong `testpaths` or `-k` filter collects the wrong tests and still exits 0. Read the case counts
   `harness record` prints.
2. `pytest --lf` and reruns hide flakiness. Turn off `--reruns` (pytest-rerunfailures) and `@flaky` for the recorded
   run. A test written twice in one report is read as one case: passed after retry is not a pass, and is not flake
   evidence on its own. Record every run; let the gate see the disagreement between runs.
3. `assert result == compute_expected(input)` where `compute_expected` copies the implementation cannot fail.
4. Time, randomness and ordering: inject the clock, fix the seed, never depend on test order.
