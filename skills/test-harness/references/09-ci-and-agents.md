# CI and agents: Copilot, Claude and the rest

## What goes where

The skill is one folder: `SKILL.md`, `scripts/`, `references/`, `schemas/`, `assets/`, `packs/`. It follows the
open Agent Skills format, so the same folder works wherever skills are read.

| Agent | Project location | Personal location |
|---|---|---|
| GitHub Copilot (cloud agent, CLI, VS Code agent mode) | `.github/skills/test-harness/` | `~/.copilot/skills/test-harness/` |
| Claude Code and Claude | `.claude/skills/test-harness/`, or install the plugin | `~/.claude/skills/test-harness/` |
| Codex and other Agent Skills readers | `.agents/skills/test-harness/` | `~/.agents/skills/test-harness/` |

From a clone of the agentic-test-harness repository:

```bash
node tools/install.mjs --target copilot --dest /path/to/your/repo     # also copies the Copilot agents and prompts
node tools/install.mjs --target claude  --dest /path/to/your/repo     # also copies the role agents to .claude/agents/
node tools/install.mjs --target all     --dest /path/to/your/repo
node tools/install.mjs --target copilot --scope user                  # your home folder
```

## GitHub Copilot

Installing with `--target copilot` adds:

1. `.github/skills/test-harness/`: the skill. Copilot loads it when a request matches its description. Skills are
   read by the cloud agent, Copilot code review, the Copilot CLI, the Copilot app and agent mode in VS Code.
2. `.github/agents/test-harness.agent.md` and `test-reviewer.agent.md`: custom agents. Pick one from the agent
   menu, or `copilot --agent test-harness`. The reviewer is separate on purpose.
3. `.github/prompts/harness-*.prompt.md`: prompt files: `/harness-start`, `/harness-gate`, `/harness-capture`.
   Prompt files work in VS Code, Visual Studio and JetBrains IDEs only. Elsewhere, ask in words or pick the agent.

Add the block in `assets/AGENTS.block.md` to your `AGENTS.md` or `.github/copilot-instructions.md` so every agent
session knows the rules without loading the skill.

With GitHub CLI 2.90 or later the skill folder can also be installed straight from GitHub (`gh skill` is in
preview). This brings the skill only, not the custom agents or prompt files:

```bash
gh skill install manutej/agentic-test-harness test-harness
```

Four things to know before the first Copilot session:

1. **Copilot asks before it runs the CLI.** The skill does not pre-approve the shell (`allowed-tools`), on
   purpose: a pre-approved shell runs commands with no confirmation, and GitHub advises leaving it out when in
   doubt. Approve `node .github/skills/test-harness/scripts/harness.mjs ...` when asked. A team that has read the
   scripts may add `allowed-tools` to its own copy of `SKILL.md`; that is the team's decision, not the skill's.
2. **Signing stays with a person.** The cloud agent has no terminal, so `harness sign` is refused there. Either
   sign the contract before you assign the work, or let the agent open its pull request with the contract
   unsigned: check out the branch, read the contract, run `harness sign --by "<you>"`, push, and ask Copilot to
   continue.
3. **Give the cloud agent your test tools.** Its environment is a GitHub Actions runner. Node is there; your
   pytest plugins, JDK or Maven cache may not be. Copy `assets/copilot-setup-steps.yml` to
   `.github/workflows/copilot-setup-steps.yml` on the default branch. The job must keep the name
   `copilot-setup-steps`.
4. **The agent's own gate is a progress report.** Because the cloud agent works on an Actions runner, what it
   records is marked as recorded in CI, and its `GATE.md` cannot tell its own session from your workflow. The
   gate to trust is still the job in `assets/ci-github-actions.yml`, which runs the tests itself on the pull
   request.

## Claude

```
/plugin marketplace add manutej/agentic-test-harness
/plugin install agentic-test-harness@agentic-test-harness
```

The plugin carries the same skill plus five subagents: `test-planner`, `test-author`, `test-prover`,
`test-breaker`, `test-reviewer`.

## Continuous integration

The gate is one process with an exit code. `assets/ci-github-actions.yml` is a starting workflow:

1. run the team's tests and write JUnit XML;
2. `harness record` the reports;
3. `harness lock --check`, then `harness gate`;
4. upload `.harness/GATE.md` and add it to the job summary.

The gate writes `.harness/GATE.md` and `.harness/gate.json` itself; publish those. Never redirect its output into the
checkout (`harness gate --json > gate.json`, `harness gate | tee gate.log`): the shell creates that file before the
gate reads the revision, so the new file changes the revision and every result goes stale. Write such copies outside
the checkout (`$RUNNER_TEMP`). When evidence is stale, the gate names the top-level entries that changed.

**CI records, CI gates.** This is the set-up to use. The CI job checks out the code, empties its report folder,
runs the tests, fails if the test tool wrote no report, records that report, and gates. The ledger is not
committed; each run makes its own. Agents and developers record locally to see where they stand, and the report
says so: "recorded outside CI". Every undeserved green an independent red team found
needs an edit to the repository, and a pull request is one. CI recording from its own test run on a clean checkout
removes the ones that forge evidence. A forged signature written by hand, or a relaxed `config.json` when no lock is
committed, survives CI: it is caught only by review of `.harness/` (CODEOWNERS) and a committed lock.

**What CI cannot record.** Some records are made by a person or a reviewer, outside CI:

1. a judgement of a `policy` obligation (a person, at a terminal);
2. a review (`record --format review`);
3. a fail-first run with a planted bug or an old revision (`record --format failfirst`), when it is made by hand;
4. a retraction;
5. the flake evidence a quarantine needs: two runs at one revision, one passing and one failing, recorded in the
   ledger the gate reads;
6. a waiver of a proof scan marker (`record --format waiver`): a person, at a terminal, says one marker in one
   file's exact content is a false alarm.

With "CI records, CI gates" the ledger is made fresh by each CI run, so none of these reaches the CI gate. `quarantine.json`
is committed and does reach it, but the flake evidence behind it does not. So, under the default set-up, a contract
with a `policy` obligation, `review.required`, a quarantine, or a proof that needs a waiver, does not commit in CI.
The gate says so in each such failure, and names this section. `"fail_first": "require"` and `mutation.required`
(and so `init --strict`'s calibration) can be met in CI: a check has shown it can fail when it killed a planted bug,
so a mutation run the CI job makes and records itself (the PIT lines in `assets/ci-github-actions.yml`) is enough.

What to do, until the harness can carry person-made records into CI:

1. Leave those settings off for CI, and keep `policy` obligations out of contracts gated there; or
2. use the weaker set-up below, which commits the ledger, so local records reach CI; or
3. for a flaky check: a quarantine commits in CI only when the CI job's own runs show the flake (the same case
   passing in one recorded run and failing in another, at that code). Running it twice helps only when the flake
   shows in that job; when both runs pass, today the quarantined obligation is refused for want of flake evidence.
   Lifting the quarantine once the check is fixed is the way out;
4. for a proof scan marker that is a false alarm: for Lean 4 under the default settings, the markers that only
   change what the text means (an instance `variable`, `namespace`, `notation` ...) do not count, because Lean itself
   is asked what the theorem means, so they need no waiver. For a word the scan reads in a string (`"no sorry here"`),
   change the text. Otherwise the waiver reaches CI only with the weaker set-up below. Every waiver standing in the
   ledger the gate reads is listed in every report.

The weaker alternative, for a team that cannot run tests in CI: commit the ledger (remove it from
`.harness/.gitignore`), anchor it with `harness lock --with-ledger`, and have CI run only `lock --check` and
`gate`. Evidence is tied to the content of the code, so a clean checkout of the same content finds it. This trusts
whoever can push.

### Other CI hosts

The same job, for other hosts. Only the GitHub Actions file has been run (a test runs its harness steps); the others
were written from each host's documentation and say so in their first lines.

| Host | Template | Author variable | Marked as CI by |
|---|---|---|---|
| GitHub Actions | `assets/ci-github-actions.yml` | `$GITHUB_ACTOR` | `GITHUB_ACTIONS` |
| GitLab CI | `assets/ci-gitlab.yml` | `$GITLAB_USER_LOGIN` | `GITLAB_CI` |
| Jenkins | `assets/ci-jenkins.Jenkinsfile` | `$CHANGE_AUTHOR` (pull request builds) | `JENKINS_URL` |
| Azure Pipelines | `assets/ci-azure-pipelines.yml` | `$(Build.RequestedFor)` | `TF_BUILD` |
| CircleCI | `assets/ci-circleci.yml` | `$CIRCLE_USERNAME` | `CIRCLECI` |

Buildkite (`BUILDKITE`), TeamCity (`TEAMCITY_VERSION`), Bitbucket Pipelines (`BITBUCKET_BUILD_NUMBER`) and any host
that sets `CI=true` are marked as CI too; the record keeps the variable that matched (`ci_env`). On any host the job
needs five things:

1. a clean checkout every run (Jenkins keeps its workspace: `git clean -fdx` first);
2. a report folder outside the checkout, or one `.gitignore` leaves out;
3. the test step allowed to fail without stopping the job (`|| true`), so failures are recorded;
4. the author of the change, passed as `--author`;
5. `.harness/GATE.md` published whatever the verdict.

In CI, never pass `--rev` or `--as-of` to the gating command.

## Before the commit: analyzers and the contract

`assets/pre-commit-config.yaml` runs the language analyzers (ruff and mypy for Python; the compiler, Error Prone
and SpotBugs through the build for Java), then `harness check` and `harness lock --check`. See
`core/static-analyzers-pre-commit`. A hook can be skipped, so the analyzers are also `static` obligations the
gate holds.

Protect the files that weaken the gate when edited. In `CODEOWNERS`:

```
/.harness/contract.json   @your-org/test-owners
/.harness/config.json     @your-org/test-owners
/.harness/kept.jsonl      @your-org/test-owners
/.harness/quarantine.json @your-org/test-owners
```

## Using it with the Triple Noether Harness

`harness export-tnh --before <previous failure count>` writes `.harness/tnh/lens.yaml` and `bundle.json` for
`tnh cycle`: one critical lens per obligation and kept case, one soft lens per review lens. It needs at least one
recorded review. Checked against the tnh binary (built from source at commit f569e41): `tnh validate` accepts the
lens file and `tnh cycle` reaches the same decision on a committing and on a rejecting example. Holes and
quarantines have no tnh lens; they stay visible in `GATE.md` only, and the command lists them.
