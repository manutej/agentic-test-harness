# Agentic Test Harness

A skill and a small command-line gate that let AI agents write tests without being the ones who decide the tests
passed.

Agents write claims, checks, proofs and planted bugs. Your test tools run them. One zero-dependency CLI **records
what the tools printed** and **decides**: commit, reject, invalid, or halt. It calls no model and opens no network
connection.

Built first for **Java** (JUnit 5, jqwik, PIT, Selenium, REST Assured) and **Python** (pytest, Hypothesis, mutmut,
Selenium/Playwright). Any runner that writes JUnit XML works. It installs as an Agent Skill for **GitHub Copilot**,
**Claude** and other agents.

## The idea in one picture

Every test answers two questions. Most confusion about "the testing pyramid" comes from mixing them.

```
                 how strong is the evidence?  (depth)
                 hole     policy    example    generated         proven
                 signed   a person  one case   many generated    checked for
                 gap      judged    in, out    inputs, seeded    all inputs
where is it      ───────────────────────────────────────────────────────────
checked?         product   the whole system through the UI      (UI, UX, end-to-end)
(scope)          service   one deployable with its real database (backend, API, integration)
                 logic     one function or module               (unit)
                 static    nothing runs                         (types, lints, scans)

two rails run beside every cell:
  kept         every confirmed failure is kept and rerun forever     (regression)
  calibration  new checks must fail first; planted bugs must be caught (mutation)
```

Regression is not a layer. It is a rule that applies to every layer. Property-based and metamorphic tests are a
*depth*, not a scope. Formal verification is the deepest depth, and it is only as good as the statement proven.
[`references/01-layers.md`](skills/test-harness/references/01-layers.md) explains each cell, what a pass means there,
and what it cannot see.

## Five minutes, with Python

```bash
git clone https://github.com/manutej/agentic-test-harness && cd agentic-test-harness
npm run example        # needs Node 18+; uses pytest + Hypothesis if installed, a recorded sample report if not
```

The example runs the whole loop on a ten-line booking service and prints each step:

1. The contract is checked and laid on the map.
2. The shared pack is searched before anything is written.
3. A past failure is kept as a permanent case.
4. The test report is recorded.
5. The gate **refuses**: nobody has signed the contract.
6. A person signs. The gate **commits**, and lists two open holes and what it did not establish.
7. A classic bug is planted (`<` becomes `<=`). The gate **rejects** at once: yesterday's green is not evidence for
   today's code.
8. The tests are rerun. Only the kept case catches the bug.

## Use it in your repository

```bash
# 1. install the skill where your agent looks for it
node tools/install.mjs --target copilot --dest /path/to/your/repo      # GitHub Copilot: .github/skills + agents + prompts
node tools/install.mjs --target claude  --dest /path/to/your/repo      # Claude: .claude/skills
node tools/install.mjs --target all     --dest /path/to/your/repo      # every agent
```

Then, in your repository, either ask your agent *"start the test harness for this story"*, or do it by hand:

```bash
alias harness='node .github/skills/test-harness/scripts/harness.mjs'

harness init                         # 1. creates .harness/ with a starter contract
#                                      2. write your story and claims in .harness/contract.json
harness check && harness map         # 3. validate; see where each claim is checked and how strongly
harness reuse search <words>         # 4. find a pattern, relation or recipe before writing a new one
harness sign --by "Your Name"        # 5. a person reads and signs (an agent cannot)

# 6. name tests for what they check, run them, record the report
pytest --junitxml=reports/pytest.xml --hypothesis-seed=20261207          # def test_C1_a__overlap_is_rejected(): ...
harness record --format junit --file reports/pytest.xml --seed 20261207

mvn -q test                                                              # void C1_a__overlapIsRejected() { ... }
harness record --format junit --file target/surefire-reports --seed 20261207

harness gate                         # 7. exit 0 commit · 2 reject · 3 invalid · 5 halt; report in .harness/GATE.md
harness keep add --title "..."       # 8. a confirmed bug becomes a kept (regression) case
harness capture --kind lesson ...    # 9. what you learned becomes a reusable pack item
```

With Claude, the plugin adds five role agents (planner, author, prover, breaker, reviewer):

```
/plugin marketplace add manutej/agentic-test-harness
/plugin install agentic-test-harness@agentic-test-harness
```

## What the gate will not let through

| Attempt | Result |
|---|---|
| Zero tests ran, or every test was skipped | refused or rejected: not a pass |
| Green results from before the last code change | rejected: evidence is bound to the exact revision |
| Editing the contract after it was signed (drop a claim, lower a depth, extend a hole) | invalid |
| Editing or deleting a line of the ledger | invalid |
| Deleting a kept regression case | invalid, once the lock is committed |
| Calling a failing test "flaky" | refused unless it both passed and failed at one revision, on record |
| A proof with `sorry`, `assume` or a new axiom | rejected: that is a hole |
| A proof of a weaker statement than the contract's | rejected |
| An agent reviewing its own tests | rejected |
| A snapshot or golden nobody approved | the contract is refused |

What it cannot do is written down too: [`references/10-limits.md`](skills/test-harness/references/10-limits.md).

## Reuse is built in

Nobody should rediscover the metamorphic relation that fits intervals, or why a snapshot test lied. Reusable parts
live in **packs**: versioned folders of patterns, relations, generators, mutant operators, review lenses, tool
recipes and lessons, in Java and Python side by side.

1. **Search before you write.** `harness reuse search booking overlap`
2. **Cite what you use.** Each obligation says `"uses": "core/symmetry"`, or `"novel": "<why nothing fit>"`.
3. **Capture what you learn.** `harness capture ...` adds an item to your repository's pack and updates the index.
4. **Share.** A pack is a folder: keep a team packs repository and `harness pack add` from it, or send useful items
   upstream to `packs/core`.

The starter pack has 30 items. [`references/08-reuse-and-packs.md`](skills/test-harness/references/08-reuse-and-packs.md).

## What is in the box

| Path | What |
|---|---|
| [`skills/test-harness/SKILL.md`](skills/test-harness/SKILL.md) | The instructions an agent follows: nine numbered steps. |
| `skills/test-harness/scripts/` | The CLI and its library. Node 18+, no dependencies. |
| `skills/test-harness/references/` | Layers, the run, roles, Python, Java, proof lanes, UI and API, reuse, CI, limits, glossary. |
| `skills/test-harness/packs/core/` | The starter pack. |
| `skills/test-harness/schemas/` | JSON Schemas for the contract, config, pack, ledger record and gate report. |
| `agents/`, `.claude-plugin/` | Claude plugin with five role agents. |
| `.github/agents/`, `.github/prompts/` | GitHub Copilot custom agents and prompt files. |
| `examples/booking-python/`, `examples/booking-java/` | The same story and contract in both languages. |
| [`docs/ONTOLOGY.md`](docs/ONTOLOGY.md) | Every law of the harness, as a tree, with its test. |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Why it is built this way, and who checked what. |

## Honest status (v0.1.0)

1. **Tested here:** the library and CLI (`npm test`), types (`npm run typecheck`), and the Python example end to
   end with real pytest and Hypothesis output (`npm run example`).
2. **Not run here:** the Java example and Java report readers (tested on hand-written Surefire, Gradle and PIT
   fixtures; the CI job `java-example` is their first real run) and the packaging inside a live Copilot or Claude
   session. The Triple Noether Harness export was checked by hand against the tnh binary, not in CI.
3. **By design:** the CLI records what a report says and cannot prove who signed. Record in CI and protect
   `.harness/contract.json` with CODEOWNERS.
4. **Not proven:** no law of the gate is machine-checked yet. They are held by example and seeded generated tests.

## Develop

```bash
npm ci
npm run check      # typecheck + tests + the worked example
```

See [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md). MIT licensed.
