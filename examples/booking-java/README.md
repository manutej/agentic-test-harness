# Booking example (Java: JUnit 5 + jqwik + PIT)

The same story and the same contract as `../booking-python`, with Java checks.

```bash
mvn -q clean test
node ../../skills/test-harness/scripts/harness.mjs map
node ../../skills/test-harness/scripts/harness.mjs keep add --title "back-to-back slots are not a double booking" --target C1.a
node ../../skills/test-harness/scripts/harness.mjs record --format junit --file target/surefire-reports --seed 20261207 --tool maven-surefire --author "you"
mvn -q test-compile org.pitest:pitest-maven:mutationCoverage
node ../../skills/test-harness/scripts/harness.mjs record --format mutation-pit --file target/pit-reports/mutations.xml --tool pitest
node ../../skills/test-harness/scripts/harness.mjs sign --by "<your name>"
node ../../skills/test-harness/scripts/harness.mjs gate
```

Test method names carry the link to the contract: `C1_b__overlapIsSymmetric` is evidence for obligation `C1.b`.
Gradle writes its reports to `build/test-results/test/`; pass that directory to `--file` instead.

> **Not run where it was written.** The sandbox this repository was built in could not reach Maven Central, so
> this project was never compiled against JUnit or jqwik there and the dependency versions in `pom.xml` are
> unverified. The main sources compile with `javac`. The harness's Java report handling is tested against
> hand-written Surefire-, Gradle- and PIT-layout fixtures (`tests/fixtures/*.handwritten.xml`), not real output.
> If a real report is read wrongly, that is a bug: please open an issue with the file.

The two holes in the contract expire on 2027-03-31. After that date the gate rejects until someone writes those checks or a person extends the holes and signs again: that is the point of an expiry.
