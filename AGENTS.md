# AGENTS.md

This repository ships one Agent Skill, `skills/test-harness/`, plus the packaging that lets GitHub Copilot, Claude
and other agents use it. Read `skills/test-harness/SKILL.md` to use the skill; read this file to change it.

## Layout

| Path | What it is |
|---|---|
| `skills/test-harness/SKILL.md` | The instructions an agent follows. |
| `skills/test-harness/scripts/` | The CLI (`harness.mjs`) and its library. Zero dependencies, Node 18+. |
| `skills/test-harness/references/` | One topic per file, loaded on demand. |
| `skills/test-harness/schemas/` | JSON Schemas of the contract, config, pack, ledger record, attested record and gate report. |
| `skills/test-harness/packs/core/` | The starter pack of reusable parts. |
| `skills/test-harness/assets/` | Files to copy into a repository: AGENTS block, CI workflows (GitHub Actions; GitLab, Jenkins, Azure, CircleCI not run), example contract. |
| `agents/`, `.claude-plugin/` | Claude plugin: five role agents and the manifest. |
| `.github/agents/`, `.github/prompts/` | GitHub Copilot custom agents and prompt files. |
| `examples/` | The booking story in Python (run for real) and Java (not run here). |
| `tests/` | `node:test` suites, one per element, titled by law id. |
| `maps/` | One map per key skill, workflow and pipeline, as data. Drawn by `npm run docs`; protocol in `docs/MAPS.md`. |
| `docs/ONTOLOGY.md` | The laws: global, then per element, each with its test and its tier. |
| `docs/index.html`, `docs/guide.html`, `docs/assets/` | The showcase, the guide and their drawings. Generated: edit `tools/docs/`, then `npm run docs`. The showcase's cases are recorded from the real CLI by `npm run demo`. |

## Working rules

1. `npm run check` (types, tests, the worked example) must pass.
2. Every behaviour is a law with an id. Add the id to the code comment, the test title and `docs/ONTOLOGY.md`.
3. The gate fails closed. A change that can turn a reject into a commit needs a test showing it cannot do so
   silently.
4. No new runtime dependency. Development dependencies are TypeScript and Node types only.
5. Write for a reader who is new to testing: plain words, numbered steps listed vertically, one idea per sentence.
6. State what was not run. `references/10-limits.md` is part of the product.
7. Code is reviewed by someone other than its author, human or agent.
8. The guide is built from the repository. After changing the loop in `SKILL.md`, the CLI help, the scopes and
   depths, or the core pack, run `npm run docs`. A test fails while `docs/` is stale.
9. If it has steps, it has a map, and if it changed, so did the map. Run `npm run hooks` once. When a commit is
   refused, re-read the map named, edit it or confirm it (`node tools/maps.mjs confirm <name> --by "<you>"`), then
   `npm run docs`. Never edit a drawing or the README's Maps section by hand.
10. The showcase shows only what the CLI really prints. After a change that alters a verdict or a message, run
   `npm run demo`. A test re-runs every recorded case and compares, byte for byte, what the CLI printed,
   the exit codes, the verdicts, the grid and the kept rail. Never edit `tools/docs/scenarios.json` by hand.
