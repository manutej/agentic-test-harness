# Changelog

## 0.1.0 — 2026-12-07

First release.

- The `test-harness` Agent Skill: nine-step loop, twelve references, five JSON Schemas, assets for AGENTS.md, CI and pre-commit.
- `harness` CLI (Node 18+, zero dependencies): `init`, `check`, `map`, `guide`, `record`, `run`, `keep`,
  `quarantine`, `sign`, `gate`, `lock`, `reuse`, `pack`, `capture`, `index`, `export-tnh`.
- Evidence readers: JUnit XML (pytest, Maven Surefire, Gradle layouts), PIT `mutations.xml`,
  mutation-testing-elements JSON, proof-checker runs with a per-engine scan for unproven assumptions.
- The gate: a pure function holding global laws G1-G7, with kept (regression) and calibration rails.
- Reuse: packs, `uses` / `novel` on every obligation, capture, export, and a starter pack with Java and Python examples.
- Packaging for GitHub Copilot (skill, two custom agents, three prompt files) and Claude (plugin, five role agents).
- Examples: the booking story in Python (run for real) and Java (not run where it was written).

Changed after four independent reviews (`docs/REVIEW.md`), before the first release:

- Evidence is tied to the content of the code, not the commit; the ledger is a per-run file and CI is the recorder that counts.
- The lock follows every append; signing, retiring, judging, quarantining and retracting need a terminal.
- New commands: `quarantine lift`, `record --format retract`, `pack export`, `lock --with-ledger`.
- New settings: `calibration.min_runs` (determinism), `evidence.uncited_failures`, `proof.forbid`.
- Options are never dropped silently; the same report is refused for different code; reports that cannot be read completely are refused.
- Philosophy made explicit ("engineer away the slop"): `references/00-why.md`, deterministic simulation, pre-commit analyzers, adversarial review and anti-slop lessons in the pack (35 items).

Known limits are listed in `skills/test-harness/references/10-limits.md` and as holes in `docs/ONTOLOGY.md`.
