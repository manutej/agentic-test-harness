# CI and agents: Copilot, Claude and the rest

## What goes where

The skill is one folder: `SKILL.md`, `scripts/`, `references/`, `schemas/`, `assets/`, `packs/`. It follows the
open Agent Skills format, so the same folder works wherever skills are read.

| Agent | Project location | Personal location |
|---|---|---|
| GitHub Copilot (cloud agent, CLI, VS Code agent mode) | `.github/skills/test-harness/` | `~/.copilot/skills/test-harness/` |
| Claude Code and Claude | `.claude/skills/test-harness/`, or install the plugin | `~/.claude/skills/test-harness/` |
| Codex and other Agent Skills readers | `.agents/skills/test-harness/` | `~/.agents/skills/test-harness/` |

```bash
node tools/install.mjs --target copilot --dest /path/to/your/repo     # also copies the Copilot agents and prompts
node tools/install.mjs --target claude  --dest /path/to/your/repo
node tools/install.mjs --target all     --dest /path/to/your/repo
node tools/install.mjs --target copilot --scope user                  # your home folder
```

## GitHub Copilot

Installing with `--target copilot` adds:

1. `.github/skills/test-harness/`: the skill. Copilot loads it when a request matches its description.
2. `.github/agents/test-harness.agent.md` and `test-reviewer.agent.md`: custom agents. Pick one from the agent
   menu, or `copilot --agent test-harness`. The reviewer is separate on purpose.
3. `.github/prompts/harness-*.prompt.md`: prompt files for VS Code: `/harness-start`, `/harness-gate`,
   `/harness-capture`.

Add the block in `assets/AGENTS.block.md` to your `AGENTS.md` or `.github/copilot-instructions.md` so every agent
session knows the rules without loading the skill.

The Copilot cloud agent needs Node 18+ on its runner to use the CLI; the default GitHub-hosted runners have it.

## Claude

```
/plugin marketplace add manutej/agentic-test-harness
/plugin install agentic-test-harness
```

The plugin carries the same skill plus five subagents: `test-planner`, `test-author`, `test-prover`,
`test-breaker`, `test-reviewer`.

## Continuous integration

The gate is one process with an exit code. `assets/ci-github-actions.yml` is a starting workflow:

1. run the team's tests and write JUnit XML;
2. `harness record` the reports;
3. `harness lock --check`, then `harness gate`;
4. upload `.harness/GATE.md` and add it to the job summary.

Decide who records. Two workable set-ups:

1. **CI records, CI gates.** The ledger entries that count are written by the CI job from its own test run. Agents
   and developers may record locally to see where they stand; CI does not trust those. This is the stronger set-up.
2. **Developers record, CI gates.** CI only runs `lock --check` and `gate`. Simpler; it trusts whoever can push.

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
