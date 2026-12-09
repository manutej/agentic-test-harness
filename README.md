# Agentic Test Harness

<p align="center"><img src="docs/assets/banner.svg" width="100%" alt="Agentic Test Harness. Agents write the tests. The gate decides. A skill and a zero-dependency gate for Java and Python teams working with GitHub Copilot, Claude and other agents."></p>

Writing code is cheap now. Verifying it is the work.

This is a skill, and a small command-line gate, that let AI agents write tests **without being the ones who decide
the tests passed**. Agents write claims, checks, proofs and planted bugs. Your test tools run them. One
zero-dependency CLI records what the tools printed and decides: commit, reject, invalid input, or halt. It calls no
model and opens no network connection.

Built first for **Java** (JUnit 5, jqwik, PIT, Selenium, REST Assured) and **Python** (pytest, Hypothesis, mutmut,
Selenium, Playwright). Any runner that writes JUnit XML works. It installs as an Agent Skill for **GitHub
Copilot**, **Claude** and other agents.

The philosophy is Geoffrey Huntley's ["engineer away the slop"](https://ghuntley.com/slop/): when producing code
costs almost nothing, the engineering is in making it reliable. How each idea lands here:
[`references/00-why.md`](skills/test-harness/references/00-why.md).

**New here? See it decide first.** [`docs/index.html`](docs/index.html) is an interactive showcase: seven example
cases replayed from real runs of the CLI (ship a story, a planted bug, an agent cutting corners, a codebase with no
tests, a browser story, a backend form check, a proof), and a switchboard that says what the harness does itself
and what it leaves to your tools. [`docs/guide.html`](docs/guide.html) is the illustrated field guide. Open either
file in a browser; the `docs/` folder is a ready static site. The pages load their fonts from Google Fonts and fall
back to system fonts without a network; nothing else is fetched.

## Who decides

<p align="center"><img src="docs/assets/who-decides.svg" width="100%" alt="Agents write claims, checks, proofs and planted bugs. A person signs the contract. Your test tools run. Only their reports pass the wall to the CLI, which records them in a ledger and decides: commit, reject, invalid or halt. CI repeats the run on a clean checkout."></p>

## The idea in one picture

Every test answers two questions. Most confusion about "the testing pyramid" comes from mixing them.

<p align="center"><img src="docs/assets/grid.svg" width="100%" alt="One grid, two rails: four scopes (static, logic, service, product) by five depths (hole, policy, example, generated, proven). The testing pyramid is the front view of the grid. Kept cases and calibration run under every cell."></p>

<details><summary>The same grid as a table</summary>

| where it is checked ↓ / how strong the evidence → | `example`: one case in, one result out | `generated`: a rule on many generated inputs, seed recorded | `proven`: checked by a prover for all inputs, or exhaustively within stated bounds |
|---|---|---|---|
| **`product`** the whole system through the UI | Selenium or Playwright test of a user story | crawl every reachable page | — |
| **`service`** one deployable with its real database | API or integration test | schema-driven and stateful tests | model check of the protocol |
| **`logic`** one function or module | unit test | property-based and metamorphic test | proof in Lean 4 or Verus; a bounded Bend check |
| **`static`** nothing runs | type check, lint, scan | — | — |

</details>

For Lean 4, `proven` means Lean's check, run with your Lake and Lean, reported that the named theorem has exactly the
type of the signed statement read with its context modules, with no axiom beyond the standard three except those
listed. This holds against a careless author. It does not hold against a project written to attack the check, while
it is built or while it runs. Against such a project, neither the tripwire nor the list of files is complete. A Lean 4
proof the harness cannot pin passes only as "accepted by the checker, NOT PINNED", and every report says why
(`skills/test-harness/references/06-proof-lanes.md`).

Two more columns hold what is *not* machine evidence: `hole` (a gap someone signed for, with an owner and a date)
and `policy` (a named person's judgement). And two rails run beside every cell:

1. **kept**: every confirmed failure is kept and rerun for ever. This is regression testing. It is not a layer; it
   applies to all of them.
2. **calibration**: the checks must be able to fail. New checks fail first, and planted bugs get caught (mutation).

[`references/01-layers.md`](skills/test-harness/references/01-layers.md) explains each cell: what a pass means
there, and what it cannot see.

## Five minutes, with Python

```bash
git clone https://github.com/manutej/agentic-test-harness && cd agentic-test-harness
npm run example        # needs Node 18+; uses pytest + Hypothesis if installed, a recorded sample report if not
```

The example runs the loop on a ten-line booking service and prints each command. What to watch for:

1. The gate **refuses** while nobody has signed the contract.
2. Signed, it **commits**, and lists two open holes and everything it did not establish.
3. A classic bug is planted (`<` becomes `<=`). The gate **rejects** before any test is rerun: the evidence was for
   different code.
4. The tests are rerun. Five of six tests pass, and all four checked obligations still hold. Only the kept case
   catches the bug.

## Use it in your repository

<p align="center"><img src="docs/assets/loop.svg" width="78%" alt="The loop, ten steps for one story: frame, search before you write, stop for a person, write the checks, run and record, calibrate, review by someone else, lock by a person, gate, capture. What step ten captures, the next story finds at step two."></p>

```bash
# from a clone of this repository: install the skill where your agent looks for it
node tools/install.mjs --target copilot --dest /path/to/your/repo      # GitHub Copilot: .github/skills + agents + prompts
node tools/install.mjs --target claude  --dest /path/to/your/repo      # Claude: .claude/skills + .claude/agents
node tools/install.mjs --target all     --dest /path/to/your/repo      # every agent
```

Then ask your agent *"start the test harness for this story"*, or do it by hand from anywhere in your repository:

```bash
alias harness='node "$(git rev-parse --show-toplevel)/.github/skills/test-harness/scripts/harness.mjs"'

harness init                         # 1. creates .harness/ at the top of the repository, with a starter contract
```

2. Write your story and claims in `.harness/contract.json`. A claim is one sentence that could be shown false; an
   obligation says where and how strongly it is checked:

```json
{ "id": "C1", "statement": "No two confirmed bookings of one room overlap.",
  "obligations": [
    { "id": "C1.a", "scope": "logic", "depth": "example",   "oracle": "specified",  "uses": "core/no-double-allocation" },
    { "id": "C1.b", "scope": "logic", "depth": "generated", "oracle": "relational", "uses": "core/symmetry" },
    { "id": "C1.d", "scope": "service", "depth": "hole", "reason": "No concurrency check yet.", "owner": "booking-team", "expires": "2027-03-31" } ] }
```

```bash
harness check && harness map         # 3. validate; see where each claim is checked and how strongly
harness reuse search <words>         # 4. find a pattern, relation or recipe before writing a new one
harness sign --by "Your Name"        # 5. a person reads and signs (an agent cannot)

# 6. name tests for what they check; run them into a folder git ignores; record the report
pytest --junitxml=reports/pytest.xml --hypothesis-seed=20261207          # def test_C1_a__overlap_is_rejected(): ...
harness record --format junit --file reports/pytest.xml --seed 20261207 --author "who wrote the checks"

mvn -q clean test                                                        # void C1_a__overlapIsRejected() { ... }
harness record --format junit --file target/surefire-reports --seed 20261207 --author "who wrote the checks"

harness gate                         # 7. exit 0 commit · 2 reject · 3 invalid input · 5 halt; report in .harness/GATE.md
harness lock                         #    a person anchors the contract, settings and kept cases; commit .harness/lock.json
                                     #    (the CI templates run `harness lock --check`, which refuses until a lock exists)
harness keep add --title "..."       # 8. a confirmed bug becomes a kept (regression) case
harness capture --kind lesson ...    # 9. what you learned becomes a reusable pack item
```

Add `reports/`, `target/` and `build/` to `.gitignore`. Evidence counts for the exact content of your code: any
file git does not ignore is part of it. Committing does not disturb it; editing, adding or deleting a file does.
The full walk-through, with every command, is [`references/02-the-run.md`](skills/test-harness/references/02-the-run.md).

### No tests yet?

That is a fine place to start. The harness needs one claim, not a test suite, and its first product is an honest
map of what is not checked. `harness init` tells you when it finds no test files and points you to the first hour, below.
The first hour, step by step: [`references/11-starting-from-zero.md`](skills/test-harness/references/11-starting-from-zero.md).

<p align="center"><img src="docs/assets/day-one.svg" width="66%" alt="Day one in a codebase with no tests: one claim checked by an example and a generated rule, three signed holes, a person's signature, and a gate that commits while listing what it did not establish."></p>

### With GitHub Copilot

The install above gives Copilot the skill (cloud agent, Copilot code review, CLI, the Copilot app, VS Code agent
mode), two custom agents, and three prompt files (VS Code, Visual Studio and JetBrains only). With GitHub CLI 2.90
or later, `gh skill install manutej/agentic-test-harness test-harness` installs the skill folder alone. Four things
to know first (Copilot asks before running the CLI; signing stays with a person; give the cloud agent your test
tools; its own gate is a progress report): [`references/09-ci-and-agents.md`](skills/test-harness/references/09-ci-and-agents.md).

### With Claude

The plugin adds five role agents (planner, author, prover, breaker, reviewer):

```
/plugin marketplace add manutej/agentic-test-harness
/plugin install agentic-test-harness@agentic-test-harness
```

**The gate to trust is the one CI runs**, on a clean checkout, from its own test run
([`assets/ci-github-actions.yml`](skills/test-harness/assets/ci-github-actions.yml)). A gate run on a laptop or by
an agent tells you where you stand; the report says which kind it was. What a test run cannot make (a person's
judgement, a review, a fail-first record, a waiver, the flake evidence behind a quarantine) is written to
`.harness/attested.jsonl`, which is committed with the code, so CI's gate reads it too
([Records that travel](skills/test-harness/references/09-ci-and-agents.md#records-that-travel)).

## What the gate will not let through

<p align="center"><img src="docs/assets/verdicts.svg" width="100%" alt="The four verdicts: commit exits 0, reject exits 2, invalid exits 3, halt exits 5."></p>

| Attempt | Result |
|---|---|
| Zero tests ran, a test an obligation cites was skipped, or the report could not be read completely | refused or rejected: not a pass |
| A signed contract whose obligations are all holes | rejected: nothing was checked |
| Green results recorded for different code | rejected: evidence is tied to the content of the code |
| Yesterday's report file recorded again after the code changed | refused: that exact file was recorded for other code |
| Editing the contract after it was signed (drop a claim, lower a depth, extend a hole) | invalid |
| Editing a line of the ledger, or deleting a kept regression case once the lock exists | invalid |
| Calling a failing test "flaky" | refused unless the same test both passed and failed on the same code, on record; only a person may set it aside, and only that test: another test of the same obligation that fails still fails |
| A quarantine edited into `quarantine.json` by hand once a lock exists, one without `added`, `via` and `cases`, or one longer than 90 days | invalid |
| A test the report shows passing only after a retry (pytest-rerunfailures, JUnit `flakyFailure`) | not a pass: listed as passed after retry, and never counted as flake evidence |
| A proof with `sorry`, `assume` or a new axiom; a proof of some other statement | rejected |
| A review by whoever wrote the checks (when results say who wrote them, with `--author`) | refused when recorded; rejected by the gate |
| Review required, and results that do not say who wrote the checks | rejected |
| A snapshot or golden nobody approved | the contract is refused |
| A typo in an option, or a test command that could not start | refused: nothing is recorded |
| A misspelt or wrong-typed setting in `config.json` (`"requierd": true`) | refused: the gate names it instead of using the default |
| A test pass recorded by typing its exit code (`record --format exit --exit-code 0`) | not evidence: run it with `harness run`, or a person sets `evidence.require_run` to false and every report names it |
| A test result written into `.harness/attested.jsonl`, a line of it edited by hand, or one added without the lock following | invalid; a judgement made for other code or another contract is listed as stale and does not count |
| A record of `.harness/attested.jsonl` that tries to hide or take back a test result CI recorded | it takes back nothing: the file can never remove a ledger record |
| Any record of `.harness/attested.jsonl`, a quarantine added or a kept case retired, by anyone, at a terminal or not | written, but counts only once `harness lock` has listed every change in full and the person typed how many there are. The harness cannot tell a person from an agent that has a terminal: a human reads the changes to `.harness/` in the pull request |

What it cannot do is written down too: [`references/10-limits.md`](skills/test-harness/references/10-limits.md).
The short version: the CLI records what a report says and cannot prove who typed a command, so the defences that
matter are CI recording from its own run, a committed lock, and review of `.harness/` (CODEOWNERS). A record in
`.harness/attested.jsonl` is trusted exactly as far as the lock and the signature are, and no further.

## Reuse is built in

Nobody should rediscover the metamorphic relation that fits intervals, or why a snapshot test lied. Reusable parts
live in **packs**: versioned folders of patterns, relations, generators, mutant operators, review lenses, tool
recipes and lessons.

1. **Search before you write.** `harness reuse search booking overlap`
2. **Cite what you use.** Each obligation says `"uses": "core/symmetry"`, or `"novel": "<why nothing fit>"`.
3. **Capture what you learn.** `harness capture ...` adds an item to your repository's pack and updates the index.
4. **Share.** `harness pack export --as payments --to ../team-test-packs`, and another repository takes it with
   `harness pack add`. An update never silently drops items the receiver has.

The starter pack has 36 items. Every relation has a worked example in Python and in Java.
[`references/08-reuse-and-packs.md`](skills/test-harness/references/08-reuse-and-packs.md).

<!-- maps:start -->
<!-- Generated by npm run docs from maps/*.json. Edit the maps, not this section. -->
## Maps: every key workflow has a diagram

If it has steps, it has a map. Each drawing below is generated from a JSON file in [`maps/`](maps/), names the text
it describes, and fails `node tools/maps.mjs check` once that text changes until somebody reads the map again: in the
commit hook if you installed it, and in CI on every pull request and every push to main. Walk them step by
step in [`docs/maps.html`](docs/maps.html); the protocol is [`docs/MAPS.md`](docs/MAPS.md).

1. Every key skill, workflow and pipeline has a map.
2. The drawing is made from the map, never by hand.
3. A map names the text it describes, and carries its digest.
4. Nine laws are checked.
5. On every commit, the hook checks first.
6. Re-read, then edit or confirm.
7. CI repeats it, and shows the reviewer the drawings.

<details open>
<summary><b>The gate in your CI</b> · pipeline · <code>maps/ci-gate.json</code></summary>
<p align="center"><img src="docs/assets/maps/ci-gate.svg" width="100%" alt="The gate in your CI. 1. Check out and install, by CI. 2. Empty the report folder, by CI. 3. Run the tests, by your tools. 4. Was a report written?, by CI. 5. Record, by the CLI. 6. Check the lock, by the CLI. 7. Gate, by the CLI. 8. Publish the report, by CI. It can stop as: job_red_no_report, job_red_lock_drift, job_green, job_red_reject, job_red_invalid, job_red_halt."></p>
</details>

<details>
<summary><b>How the gate decides</b> · workflow · <code>maps/gate-decision.json</code></summary>
<p align="center"><img src="docs/assets/maps/gate-decision.svg" width="100%" alt="How the gate decides. 1. Read the inputs, by the CLI. 2. Evidence for this code, by the CLI. 3. Judge every obligation, by the CLI. 4. Decide, by the CLI. 5. Write the report, by the CLI. It can stop as: exit_3_invalid, exit_5_halt, exit_2_reject, exit_0_commit."></p>
</details>

<details>
<summary><b>Maps on every commit</b> · workflow · <code>maps/maps-on-commit.json</code></summary>
<p align="center"><img src="docs/assets/maps/maps-on-commit.svg" width="100%" alt="Maps on every commit. 1. Change something, by the agent. 2. Check the maps, by your tools. 3. Re-read the map, by the agent. 4. Edit the map, by the agent. 5. Confirm, by the agent. 6. Draw, by your tools. 7. Commit, by your tools. 8. CI repeats it, by CI. It can stop as: mapped_and_merged, ci_refused."></p>
</details>

<details>
<summary><b>This repository's own CI</b> · pipeline · <code>maps/repo-ci.json</code></summary>
<p align="center"><img src="docs/assets/maps/repo-ci.svg" width="100%" alt="This repository's own CI. 1. Set up nine runners, by CI. 2. Check the types, by your tools. 3. Run the tests, by your tools. 4. Run the worked example, by your tools. 5. Show the maps touched, by CI. It can stop as: ci_red_types, ci_red_tests, ci_red_example, ci_green."></p>
</details>

<details>
<summary><b>The loop: one story, ten steps</b> · skill · <code>maps/the-loop.json</code></summary>
<p align="center"><img src="docs/assets/maps/the-loop.svg" width="100%" alt="The loop: one story, ten steps. 1. Frame, by the agent. 2. Search before you write, by the agent. 3. Stop for a person, by a person. 4. Write the checks, by the agent. 5. Run and record, by your tools. 6. Calibrate, by your tools. 7. Review, by someone else, by the agent. 8. Lock, by a person, by a person. 9. Gate, by the CLI. 10. Capture, by the agent. It can stop as: awaiting_signature, awaiting_lock, halted_hard_stop, story_done."></p>
</details>
<!-- maps:end -->

## What is in the box

| Path | What |
|---|---|
| [`skills/test-harness/SKILL.md`](skills/test-harness/SKILL.md) | The instructions an agent follows: ten numbered steps and ten rules. |
| `skills/test-harness/scripts/` | The CLI and its library. Node 18+, no dependencies. |
| `skills/test-harness/references/` | Why, layers, the run, roles, Python, Java, proof lanes, UI and API, reuse, CI and agents, limits, starting from zero, glossary. |
| `skills/test-harness/packs/core/` | The starter pack. |
| `skills/test-harness/schemas/` | JSON Schemas for the contract, settings, pack, ledger record and gate report. |
| `skills/test-harness/assets/` | To copy into your repository: CI workflow, Copilot setup steps, pre-commit hooks, AGENTS.md block. |
| `agents/`, `.claude-plugin/` | Claude plugin with five role agents. |
| `.github/agents/`, `.github/prompts/` | GitHub Copilot custom agents and prompt files. |
| `examples/booking-python/`, `examples/booking-java/` | The same story and contract in both languages. |
| [`docs/index.html`](docs/index.html), [`docs/guide.html`](docs/guide.html), `docs/assets/` | The showcase, the illustrated field guide, and their drawings as SVG: banner, mark, diagrams, verdict stamps and a [set of 24 icons](docs/assets/icons.svg). `npm run demo` records the cases; `npm run docs` builds the pages. |
| `examples/day-one-python/`, `examples/samples-handwritten/` | A module on the day it gets its first tests; and three hand-written sample reports, labelled as such. |
| [`docs/ONTOLOGY.md`](docs/ONTOLOGY.md) | Every law of the harness, as a tree, with its test. |
| [`docs/REVIEW.md`](docs/REVIEW.md) | What independent reviewers found, round by round, and what was done about each finding. |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Why it is built this way. |

## Honest status (v0.2.0, not released)

1. **Tested here:** the library and CLI (`npm test`), types (`npm run typecheck`), the Python example end to end
   with real pytest and Hypothesis output (`npm run example`), the Triple Noether Harness export against the tnh
   binary (by hand), and the proof lane against real Lean 4 (with Lake), z3 and Bend.
2. **Not run here:** the Java example and the Java report readers (tested on hand-written Surefire, Gradle and PIT
   fixtures; the CI job `java-example` is their first real run); the CI templates for GitLab, Jenkins, Azure
   Pipelines and CircleCI (written from each host's documentation); Verus, Kani, Dafny, TLA+ and the other proof
   checkers (rules written from their documentation, tested on source files only); anything on Windows or macOS
   (the Windows command line is checked by a unit test that builds it, not by running it); and the packaging
   inside a live Copilot or Claude session. The Copilot files were checked against GitHub's documentation and the
   Agent Skills specification on 7 December 2026, and a test holds those rules.
3. **By design:** the CLI records what a report says and cannot prove who signed. Record in CI, commit the lock,
   and protect `.harness/` with CODEOWNERS.
4. **Not proven:** no law of the gate is machine-checked yet. They are held by example and seeded generated tests.

## Develop

Run `npm run hooks` once per clone. A commit is then refused while what it stages makes a map disagree with the text
it describes, and each commit names the maps it touches ([`docs/MAPS.md`](docs/MAPS.md)). The hooks are opt-in and
`--no-verify` skips them; CI runs the same check on every pull request and every push to main, and that is the one
that counts.

```bash
npm ci
npm run check      # typecheck + tests + the worked example
```

See [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md). MIT licensed.
