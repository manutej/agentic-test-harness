# Java: JUnit 5, jqwik, Selenium and REST Assured to evidence

1. Name each test method after the obligation, id first, then two underscores (display names are not reliably written to the XML report):
   `@Test void C1_a__anOverlappingSlotIsRejected() { ... }`
   `@Property(seed = "20261207") boolean C1_b__overlapIsSymmetric(@ForAll("slots") Slot a, @ForAll("slots") Slot b) { ... }`
2. Run the build. Reports land in `target/surefire-reports/` (Maven) or `build/test-results/test/` (Gradle), one XML file per class.
3. Record the whole directory:
   `harness record --format junit --file target/surefire-reports --seed 20261207 --tool "maven-surefire"`

Selenium and REST Assured tests are ordinary JUnit tests: same naming, same report, scope `product` and `service` in the contract.

**Traps.** A build with `-DskipTests` or an empty test selection writes no reports: the harness refuses a directory with no cases. `@Disabled` is a skip, and a skip is not a pass. Maven does not clean `target/surefire-reports` between runs: use `mvn clean test`, or yesterday's report is still there (the harness refuses a report it already recorded for different code). Record Surefire and Failsafe folders in one command (`--file target/surefire-reports --file target/failsafe-reports`).
