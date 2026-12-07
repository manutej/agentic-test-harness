# Essential mutant operators

Plant these on changed lines first; widen only when the score is high.

1. **Boundary flip.** `<` to `<=`, `>=` to `>`. Caught by examples at the edge.
2. **Negated condition.** `if (ok)` to `if (!ok)`.
3. **Removed call.** Delete a validation, a save, an audit line.
4. **Changed constant.** 0 to 1, a limit off by one, an empty string to a space.
5. **Swapped arguments.** `f(a, b)` to `f(b, a)` where types allow.
6. **Early return.** Return a default before the work is done.
7. **Dropped await / unchecked result.** The call happens but nobody looks.
8. **Widened catch.** A specific error handler swallows everything.

**Counting rule.** Only a mutant killed by a failing assertion counts. Timeouts and mutants no test covers count against the score. A kill by a recorded (golden) oracle says little: goldens fail on almost any change.

Tools: PIT for Java (`core/pit-mutations-xml`), mutmut or cosmic-ray for Python, Stryker for JS, C# and Scala.
