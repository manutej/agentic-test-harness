# What this harness cannot guarantee

Stated plainly, so nobody discovers them in production.

## About the gate

1. **It records; it does not run.** `harness record` stores what a report says. A hand-written report is accepted.
   The defence is who records (CI, from its own run), not the file format.
2. **The signature is a statement, not a proof of identity.** `harness sign` refuses without a terminal, but anyone
   who can edit `contract.json` can compute the hash and write a signature block. The defence is code review on
   that file (`CODEOWNERS`).
3. **The ledger is tamper-evident, not tamper-proof.** Editing or deleting a line breaks the chain. Rewriting the
   whole chain consistently does not. The defence is `lock.json` committed in Git and checked in CI.
4. **A commit means "nothing recorded contradicts the signed claims".** It does not mean the claims are the right
   ones, or that the checks are good. Calibration and review narrow that gap; they do not close it.
5. **The proof scan is a text search.** See `06-proof-lanes.md`.
6. **`--as-of` and `--rev` are trusted inputs.** They exist so reports can be reproduced. In CI, do not pass them.

## About this release

1. **Python is exercised for real.** The example suite runs under pytest and Hypothesis and its report is a test fixture.
2. **Java is not.** The Surefire, Gradle and PIT readers are tested against hand-written fixtures in those layouts.
   The Java example project was never built where this was written (no access to Maven Central); its main sources
   compile.
3. **Mutation-testing-elements** (Stryker family) input is tested against a hand-written document.
4. **The tnh export** was run through the tnh binary by hand (one committing and one rejecting example agree). It is not exercised in CI.
5. **Copilot and Claude packaging** follows their published folder conventions; it has not been exercised inside a
   live Copilot or Claude session.
6. **No law of the gate is machine-proven.** The gate's laws are held by example and seeded generated tests
   (`docs/ONTOLOGY.md` lists each law, its tier and its test). A Lean or Bend model of `decide` is an open hole.
7. **The JUnit reader is a tokenizer, not an XML parser.** It handles the layouts above, comments and CDATA.
   Exotic XML (DTD entities, namespaces on `testcase`) is not supported.

## About testing with agents

1. An agent that writes the code and the test can make both wrong in the same way. Roles and fences reduce this;
   only a person reading the contract removes it.
2. Generated tests sample. A pass says the sampled inputs held.
3. A mutation score is relative to the operators used. High scores with a narrow operator set mean little.
4. Browser checks are the least stable evidence there is. Keep them few and tied to acceptance lines.
