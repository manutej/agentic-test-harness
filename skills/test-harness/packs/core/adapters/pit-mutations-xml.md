# Java: PIT mutation report to calibration evidence

1. Configure the pitest-maven plugin. JUnit 5 and jqwik tests are only found with the JUnit 5 plugin for PIT:

   ```xml
   <plugin>
     <groupId>org.pitest</groupId>
     <artifactId>pitest-maven</artifactId>
     <dependencies>
       <dependency>
         <groupId>org.pitest</groupId>
         <artifactId>pitest-junit5-plugin</artifactId>
         <version><!-- the version matching your PIT --></version>
       </dependency>
     </dependencies>
     <configuration>
       <outputFormats><param>XML</param><param>HTML</param></outputFormats>
       <timestampedReports>false</timestampedReports>
     </configuration>
   </plugin>
   ```

   Then `mvn test-compile org.pitest:pitest-maven:mutationCoverage`.
2. Record it: `harness record --format mutation-pit --file target/pit-reports/mutations.xml --tool pitest --scope all`
   (`--scope` is a note for readers: say what was mutated.)

**How statuses are counted.** KILLED is a kill. SURVIVED, TIMED_OUT and NO_COVERAGE count against the score. NON_VIABLE, MEMORY_ERROR and RUN_ERROR are not real mutants. PIT's own score treats a timeout as detected; this harness does not, on purpose.

When test methods are named `C1_a__...`, the harness reads PIT's killing test and reports which obligations never caught a planted bug.
