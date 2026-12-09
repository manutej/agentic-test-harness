// @ts-check
// Facts the pages state in more than one place, kept in one place: numbers written as words, and what was not run.
// A test (X4, R-15) checks that the README says the same about what was not run.

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
/** A count as a word, as the pages write small numbers. @param {number} n */
export const words = (n) => WORDS[n] ?? String(n);
/** The same, capitalised, to start a sentence. @param {number} n */
export const Words = (n) => { const w = words(n); return w[0].toUpperCase() + w.slice(1); };

/** What this repository did not run, said wherever the pages say what the tool supports (as 10-limits.md does). */
export const NOT_RUN = [
  "The CI templates for GitLab, Jenkins, Azure Pipelines and CircleCI were written from each host's documentation and not run. The GitHub Actions workflow is the one in use.",
  "Proof checkers run for real: Lean 4, z3 and Bend. Verus, Kani, Dafny, TLA+ and the rest follow rules written from their documentation and tested on source files only. Bend is a bounded check over a finite domain, not a proof. Lean's own check of a proof holds against a careless author, not against a project that attacks it while it is built or checked. The harness reads the files it finds from the import lines, as it reads them, for known spellings of code that runs at build time; what it finds makes the proof not pinned until a person waives it. It is a tripwire, not a guarantee: a project written to attack the check can make Lean read a file this list does not name. A statement whose words come from a package Lake fetched, such as Mathlib, is never pinned.",
  "Nothing was run on Windows or macOS. The Windows command line is checked by a unit test that builds it, not by running it.",
  "Java against a real Maven build, and the packaging inside a live Copilot or Claude session.",
];
