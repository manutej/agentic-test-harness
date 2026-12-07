# Java: JUnit 5, jqwik, PIT, Selenium, REST Assured

> The Java path was written and tested against hand-written report fixtures in the Surefire, Gradle and PIT
> layouts, not against output from a real build (see `10-limits.md`). The naming and commands below are the
> intended use; if a real report is read wrongly, treat it as a bug in the harness.

## Naming: how a test cites its obligation

Put the obligation id first in the **method name**, then two underscores:

```java
@Test
void C1_a__anOverlappingSlotIsRejected() { ... }

@Test
void K1__backToBackSlotsAreNotADoubleBooking() { ... }   // kept case K1
```

`C1_a` reads as `C1.a`. Use the method name, not `@DisplayName`: Maven and Gradle do not reliably write display
names into the XML report, and the report is what gets recorded. If your build does write display names, the
bracket form also works: `@DisplayName("[C1.a] an overlapping slot is rejected")`.

`@Nested` classes, `@ParameterizedTest` and dynamic tests are fine as long as the id is in the method name.

## Run and record

```bash
mvn -q test
harness record --format junit --file target/surefire-reports --seed 20261207 --tool maven-surefire

./gradlew test
harness record --format junit --file build/test-results/test --seed 20261207 --tool gradle
```

Pass the directory: the build writes one report per test class. Integration tests run by Failsafe land in
`target/failsafe-reports`; pass both with two `--file` flags.

1. `@Disabled` is a skip, and a skip is not a pass.
2. A build run with `-DskipTests`, or a test filter that matches nothing, writes no reports. The harness refuses an
   empty directory instead of recording a pass.
3. Add `target/`, `build/` and `.jqwik-database` to `.gitignore`.

## Generated depth with jqwik

```java
@Property(seed = "20261207")
boolean C1_b__overlapIsSymmetric(@ForAll("slots") Slot a, @ForAll("slots") Slot b) {
    return Slots.overlaps(a, b) == Slots.overlaps(b, a);
}

@Provide
Arbitrary<Slot> slots() {
    return Arbitraries.integers().between(0, 1439)
        .flatMap(s -> Arbitraries.integers().between(s + 1, 1440).map(e -> new Slot(s, e)));
}
```

1. Fix the seed and pass the same value to `harness record --seed`. jqwik prints the seed of every run; when a
   property fails, record that run too.
2. Build valid values with `flatMap` and combinators instead of `Assume`. A high discard ratio means few real cases.
3. jqwik reports the original and the shrunk failing sample. Turn the shrunk one into a plain `@Test` named for a
   new kept case and `harness keep add` it.
4. Stateful claims: generate a `List` of operations, or use jqwik's stateful testing, with the invariant as the claim.

## Service scope

1. REST Assured or Spring's test client against the running service with a real database (Testcontainers).
2. Consumer-driven contracts (Pact) when another team owns the consumer: the pact file is a `recorded` oracle and
   needs `approved_by`.
3. Architecture rules (ArchUnit) are `static` scope even though JUnit runs them.

## Product scope

Selenium or Playwright for Java, one test method per acceptance line, named for the obligation. See
`07-ui-and-service.md`.

## Calibration with PIT

```xml
<plugin>
  <groupId>org.pitest</groupId>
  <artifactId>pitest-maven</artifactId>
  <configuration>
    <outputFormats><param>XML</param><param>HTML</param></outputFormats>
    <timestampedReports>false</timestampedReports>
  </configuration>
</plugin>
```

```bash
mvn -q test-compile org.pitest:pitest-maven:mutationCoverage
harness record --format mutation-pit --file target/pit-reports/mutations.xml --tool pitest --scope changed-lines
```

How each PIT status is counted:

| PIT status | Counted as |
|---|---|
| `KILLED` | killed |
| `SURVIVED` | not killed |
| `TIMED_OUT` | not killed (PIT's own score counts it as detected; this harness does not, on purpose) |
| `NO_COVERAGE` | not killed |
| `NON_VIABLE`, `MEMORY_ERROR`, `RUN_ERROR` | not a real mutant; left out |

Because test methods are named for obligations, the harness reads PIT's killing test and lists the obligations no
planted bug ever hit.

## Common traps

1. `assertEquals(expected, actual)` where `expected` is computed by the method under test.
2. `assertDoesNotThrow` as the only assertion.
3. Mocking the class under test, or mocking so much that the test checks the mocks.
4. Tests that pass alone and fail together: shared static state. Record both runs; that is a flake on record.
