# Changelog

## 0.1.0 — 2026-12-07

First release.

- The `test-harness` Agent Skill: nine-step loop, eleven references, five JSON Schemas, assets for AGENTS.md and CI.
- `harness` CLI (Node 18+, zero dependencies): `init`, `check`, `map`, `guide`, `record`, `run`, `keep`,
  `quarantine`, `sign`, `gate`, `lock`, `reuse`, `pack`, `capture`, `index`, `export-tnh`.
- Evidence readers: JUnit XML (pytest, Maven Surefire, Gradle layouts), PIT `mutations.xml`,
  mutation-testing-elements JSON, proof-checker runs with a per-engine scan for unproven assumptions.
- The gate: a pure function holding global laws G1-G7, with kept (regression) and calibration rails.
- Reuse: packs, `uses` / `novel` on every obligation, capture, and a 30-item starter pack with Java and Python examples.
- Packaging for GitHub Copilot (skill, two custom agents, three prompt files) and Claude (plugin, five role agents).
- Examples: the booking story in Python (run for real) and Java (not run where it was written).

Known limits are listed in `skills/test-harness/references/10-limits.md` and as holes in `docs/ONTOLOGY.md`.
