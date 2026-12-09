# Changelog

## Unreleased

Fixed:

- `harness record --format junit` accepted a report that was cut off before a failure, and recorded the failing test
  as a pass; the gate then said commit. A report whose outermost element is never closed is now refused (JU9).
- A `failure`, `error` or `skipped` element the reader could not read, such as one with an unquoted attribute or a
  namespace, was skipped, so its test counted as a pass. Such a report is now refused (JU10).
- A report that declares its own XML entities is refused, because the reader does not expand them and one could hide
  a failure (JU11).
- Test output that printed `<!--` in one test case and `-->` in a later one swallowed the cases in between, and the
  report was refused as unreadable. Comments and CDATA are now removed in one pass.

Tests added for edges nothing checked before: a hole or quarantine on its expiry date, a mutation score and a review
score exactly at their minimum, and a model proof whose bridge is quarantined.

## 0.1.0 — 2026-12-07

First release.

- The `test-harness` Agent Skill: nine-step loop, thirteen references, five JSON Schemas, assets for AGENTS.md, CI and pre-commit.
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
- Philosophy made explicit ("engineer away the slop"): `references/00-why.md`, deterministic simulation, pre-commit analyzers, adversarial review and anti-slop lessons in the pack.

Added after a re-check against GitHub Copilot's documentation, before the first push:

- `harness init` creates the harness at the top of the repository from any folder (`--here` keeps it local), and
  says when the repository has no tests.
- Starting from zero: `references/11-starting-from-zero.md` and the `core/characterisation-first` pattern (36 items).
- `assets/copilot-setup-steps.yml` for the Copilot cloud agent; the Copilot section of `references/09-ci-and-agents.md`
  rewritten from GitHub's documentation; a test holds the published frontmatter rules.

- Maps: one diagram for every key skill, workflow and pipeline, written as data in `maps/`, drawn by `npm run docs`
  (SVG, a walkable block, `docs/maps.html`, a section of the README), bound to the text it describes by a digest,
  and checked by nine laws (MP1 to MP9) on every commit and in CI. Protocol: `docs/MAPS.md`.
- An interactive showcase, `docs/index.html`: seven example cases replayed from real runs of the CLI, recorded by
  `npm run demo` and re-run by a test; a switchboard of who does what; an honest "is it for you".
  New examples: `examples/day-one-python/` and a real failing report for the planted bug.
- An illustrated field guide, `docs/guide.html`, and its drawings in `docs/assets/`: banner, mark, four diagrams,
  verdict stamps and 24 icons. `npm run docs` builds them from `SKILL.md`, the code's vocabulary, `harness help` and
  the core pack; a test fails when they are stale.

Known limits are listed in `skills/test-harness/references/10-limits.md` and as holes in `docs/ONTOLOGY.md`.
