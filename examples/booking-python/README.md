# Booking example (Python: pytest + Hypothesis)

A ten-line booking core, five checks, and a contract that says what they are for.

```bash
pip install -r requirements-dev.txt
pytest --junitxml=reports/pytest.xml --hypothesis-seed=20261207
node ../../skills/test-harness/scripts/harness.mjs map
node ../../skills/test-harness/scripts/harness.mjs keep add --title "back-to-back slots are not a double booking" --target C1.a
node ../../skills/test-harness/scripts/harness.mjs record --format junit --file reports/pytest.xml --seed 20261207 --tool pytest --author "you"
node ../../skills/test-harness/scripts/harness.mjs gate        # INVALID: nobody has signed the contract
node ../../skills/test-harness/scripts/harness.mjs sign --by "<your name>"
node ../../skills/test-harness/scripts/harness.mjs gate        # COMMIT, with two open holes listed
```

Test names carry the link to the contract: `test_C1_b__overlap_is_symmetric` is evidence for obligation `C1.b`.

`reports-sample/pytest.sample.xml` is real output of this suite (pytest 9.1.1, Hypothesis, seed 20261207), kept so
`npm run example` works on a machine without Python.

Try breaking it: change `<` to `<=` in `booking/slots.py`. The gate rejects at once (the evidence is for the old
code), and after you rerun the tests the kept case `K1` fails.

The two holes in the contract expire on 2027-03-31. After that date the gate rejects until someone writes those checks or a person extends the holes and signs again: that is the point of an expiry.
