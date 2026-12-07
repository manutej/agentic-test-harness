# Test fixtures

| File | Provenance |
|---|---|
| `pytest-hypothesis.real.xml` | **Real output.** pytest 9.1.1 + Hypothesis, `examples/booking-python`, `--hypothesis-seed=20261207`. |
| `surefire-junit5.handwritten.xml` | **Hand-written** to the Maven Surefire report layout (one `<testsuite>` per class, method names with `()`-less JUnit 5 names). Not produced by a real Maven run. |
| `gradle-junit5.handwritten.xml` | **Hand-written** to the Gradle test-report layout (JUnit 5 names end in `()`). Not produced by a real Gradle run. |
| `pit-mutations.handwritten.xml` | **Hand-written** to PIT's `mutations.xml` layout. Not produced by a real PIT run. |

Replace a hand-written fixture with real tool output when you have it; the tests only assert what the harness derives from the file.
