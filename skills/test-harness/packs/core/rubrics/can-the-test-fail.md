# Review lens: can the test fail?

1. Does any assertion compare the output with a value computed by the same code? That check cannot fail.
2. Does any check assert only that no exception was thrown?
3. Pick the most important claim. Describe one plausible bug. Which check catches it? Run it if you can.
4. Is there a fail-first record or a mutation kill for the new checks?

Report as in `core/claim-coverage`, lens `can-the-test-fail`.
