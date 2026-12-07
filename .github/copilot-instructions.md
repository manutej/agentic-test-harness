# Copilot instructions for this repository

This repository *is* the test-harness skill and its plugin. The skill lives in `skills/test-harness/` and follows
the Agent Skills format (`SKILL.md` + `scripts/`, `references/`, `schemas/`, `assets/`, `packs/`).

- When asked to test something, decide whether a change is safe, or explain a testing layer, follow
  `skills/test-harness/SKILL.md`.
- When changing the engine (`skills/test-harness/scripts/`): keep it zero-dependency, keep JSDoc types passing
  `npm run typecheck`, and add a test in `tests/` named for the law it holds. A new rule is a new law id in
  `docs/ONTOLOGY.md`, the code comment and the test title together.
- The gate (`scripts/lib/gate.mjs`) is a pure function. It must not read files, the clock, the network or a model.
- Vocabulary changes go in `scripts/lib/taxonomy.mjs`, `schemas/` and `references/01-layers.md` together;
  `tests/docs.test.mjs` fails when they drift.
- Anything not run or not verified is written down in `skills/test-harness/references/10-limits.md`. Do not remove
  a limit without the test that retires it.
- Run `npm run check` before proposing a change.
