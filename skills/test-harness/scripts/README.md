# scripts

Zero dependencies, Node 18+, ES modules with JSDoc types checked by `tsc --strict`.

| File | Element | Laws (see `docs/ONTOLOGY.md` in the agentic-test-harness repository) |
|---|---|---|
| `harness.mjs` | The CLI: parses arguments, reads and writes `.harness/`, calls the library. | exit codes; refusals never crash |
| `lib/taxonomy.mjs` | The closed vocabularies, aliases, proof-engine scan lists, plain-language guide. | |
| `lib/types.mjs` | Typed contracts (JSDoc typedefs) shared by every module. | |
| `lib/canon.mjs` | Canonical JSON and SHA-256. | CAN1-CAN4 |
| `lib/chain.mjs` | Append-only hash chains for the ledger and the kept cases. | CH1-CH6 |
| `lib/junit.mjs` | JUnit XML reader (pytest, Surefire, Gradle layouts). | JU1-JU6 |
| `lib/contract.mjs` | Contract validation, signature, citations. | V0-V14, SG1-SG3, CT1-CT3 |
| `lib/ledger.mjs` | Evidence: verdicts, grouping by citation, mutation readers, proof scan, revision. | EV1-EV7 |
| `lib/gate.mjs` | The gate: a pure function from recorded facts to a decision. | G1-G7 |
| `lib/packs.mjs` | Reuse: load, search, add and capture pack items. | PK1-PK5 |
| `lib/report.mjs` | Markdown reports: map, gate, guide, index. | |
| `lib/tnh.mjs` | Export for the Triple Noether Harness. | TN1-TN3; checked by hand against the tnh binary |

The library never reads the clock, the network or a model. `gate.mjs` does not read files either: everything it
needs is passed in, which is what makes it testable as a function.
