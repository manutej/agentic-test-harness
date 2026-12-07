# Day one: a module with no tests

`invoices/totals.py` stands for code that existed before it had a single test. The rest of this folder is what the
first hour adds: one claim, two checks, three signed holes.

1. `.harness/contract.json`: the claim, where it is checked, and what is deliberately not checked yet.
2. `tests/test_totals.py`: one example from the story, and one rule checked on generated inputs.
3. `reports-sample/pytest.day-one.xml`: what pytest and Hypothesis printed for those two checks (real output).

The walk-through is `skills/test-harness/references/11-starting-from-zero.md`; the showcase page replays it.
