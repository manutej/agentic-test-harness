# Tests that cannot fail are slop too

**Seen as.** Coverage goes up, the suite is green, and a planted bug changes nothing.

**Signs.**

1. No assertion, or only "does not throw".
2. The expected value is computed by the code under test.
3. The test asserts on its own mocks.
4. A snapshot of whatever came out, approved by nobody.
5. Ten tests that differ only in name.
6. A test edited until it passed.

**Rule.** Every check cites an obligation, takes its expected value from the contract, and has been seen to fail: on the old code (fail-first) or on a planted bug (a killed mutant). Delete a test that cannot fail, or make it able to. A few claims with deep evidence beat many tests with none.
