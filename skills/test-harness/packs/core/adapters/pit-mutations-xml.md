# Java: PIT mutation report to calibration evidence

1. Ask PIT for XML: `<outputFormats><param>XML</param><param>HTML</param></outputFormats>` in the pitest-maven plugin, then
   `mvn test-compile org.pitest:pitest-maven:mutationCoverage`
2. Record it: `harness record --format mutation-pit --file target/pit-reports/mutations.xml --tool pitest --scope changed-lines`

**How statuses are counted.** KILLED is a kill. SURVIVED, TIMED_OUT and NO_COVERAGE count against the score. NON_VIABLE, MEMORY_ERROR and RUN_ERROR are not real mutants. PIT's own score treats a timeout as detected; this harness does not, on purpose.

When test methods are named `C1_a__...`, the harness reads PIT's killing test and reports which obligations never caught a planted bug.
