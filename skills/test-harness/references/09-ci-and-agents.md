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
removes the ones that forge evidence. A forged signature written by hand, a record written by hand into
`.harness/attested.jsonl`, or a relaxed `config.json` when no lock is committed, survives CI: it is caught only by
review of `.harness/` (CODEOWNERS) and a committed lock.

**What CI cannot make: it reads it from the code.** Some records are made by a person or a reviewer, not by a
test run. CI cannot make them, and its own ledger never holds them. So their commands write them to
`.harness/attested.jsonl`, which is committed with the code, and every gate reads it: the one at your desk and the
one in CI. "Records that travel", below, says how, and walks it from a desk to CI.

The weaker alternative, for a team that cannot run tests in CI: commit the ledger (remove it from
`.harness/.gitignore`), anchor it with `harness lock --with-ledger`, and have CI run only `lock --check` and
`gate`. Evidence is tied to the content of the code, so a clean checkout of the same content finds it. This trusts
whoever can push.

### Records that travel

`.harness/attested.jsonl` holds the records only a person or a reviewer can make, so that they travel with the code:

1. a judgement of a `policy` obligation (`record --format judgement`, a person at a terminal);
2. a review (`record --format review`);
3. a fail-first record: observed (`run --fail-first --target <id> --by WHO -- <command>`: the harness runs the
   command you give, on the working tree as it is, and sees it fail; anyone may). Put the old code in place first
   (check it out, or put the bug back), run, then restore the new code: a fail-first record made at the code being
   gated does not count, because fail-first is evidence that the check fails on other code. Or attested by a person at a terminal
   (`record --format failfirst --by WHO --file <report>`; every report then says "attested by WHO, not observed");
4. a waiver of a proof scan marker (`record --format waiver`, a person at a terminal);
5. a retraction of one of these (`record --format retract`, a person at a terminal);
6. the flake evidence a quarantine rests on: `quarantine add` writes the runs it relied on (two runs at one revision,
   the same case passing in one and failing in the other).

`"fail_first": "require"` and `mutation.required` (and so `init --strict`'s calibration) can also be met by CI alone:
a check has shown it can fail when it killed a planted bug, so a mutation run the CI job makes and records itself
(the PIT lines in `assets/ci-github-actions.yml`) is enough.

Results of ordinary test runs never go in it: CI makes those itself. A `result` line in the file is refused, and the
runs inside a flake record are read only as flake evidence: they can justify a quarantine, never a pass.

What the gate does with the file:

1. A record from it counts exactly as the same record in the ledger would: a failing judgement is a veto, a failing
   judgement of a hard-stop obligation cannot be retracted, a waiver names one marker in one file's exact content.
   Nothing in the file can remove, replace or take back a record of the ledger: a retraction in the file takes back
   only a record of the file, so a test result CI recorded always stands.
2. Every record counts only for the contract version it was made for: a claim re-signed with one word changed needs
   its own judgement, review, waiver, fail-first record and flake evidence. A judgement and a review count only for
   the code they were made for. A fail-first record and flake evidence count from any revision of the code, but only
   for the obligation they name, and a fail-first record only while a case that failed is among the cases of that
   obligation run at this revision. Anything else is listed as **stale**, with the reason, and does not count.
   So a judgement or a review is about one state of the code: after the last code change of a pull request, the
   person judges (or the reviewer reviews) again, and commits the new record.
3. Each record carries its own content hash as its id. A line whose content does not match its id was edited after
   it was made: the gate refuses it (exit 3) and says to remove the line and make the record again.
4. The file is a set: line order does not matter, the same record twice counts once, Windows line endings and blank
   lines change nothing. `harness init` writes `.harness/.gitattributes` with `attested.jsonl merge=union`, so two
   branches that each add a record merge without a conflict in the file. After the merge the lock does not anchor
   the merged file: a person runs `harness lock`, which lists every change since the last lock, reads them, and types
   how many there are.
5. The records count only while the committed lock anchors the file exactly as it is. With no lock, or when the file
   changed since the lock, none of them counts: the gate is invalid, lists each one as "not anchored", and says what
   a person does next.
6. Every gate report lists each record it took from the file, in one place ("Records that travel" in `GATE.md`,
   `attested` in `gate.json`, and on the console): its kind, target, verdict, who made it, on which day, whether at a
   terminal or through the test switch, whether it was copied from a ledger, whether it is in the last commit, and
   its status: **used** (the decision read it), **unused** (current, but nothing read it), **stale**, **retracted**
   or **not anchored**. The records the decision rests on come first; the others are counted after them.

**Trust.** The file is exactly as trustworthy as the lock and the signature, and no more. A record in it is a
statement, not a proof of identity: anyone who can edit `.harness/` can write one by hand, with a correct id, and
anyone who can write `lock.json` can make the lock anchor it. The harness cannot tell a person at a terminal from an
agent that has one (an IDE's integrated terminal, an agent's terminal tool): that is true of `harness sign` and of
`harness lock` alike. The defence is a human reading the changes to `.harness/` in the pull request (`CODEOWNERS`)
together with `harness lock --check` in CI.

1. The lock covers the file. A record counts only while the committed lock anchors the file exactly as it is.
2. No command but `harness lock` moves the lock over a record, whatever its kind and however it was made: by a
   person at a terminal, an agent, a script or the test switch. A quarantine added and a kept case retired wait for
   it too. Until then the change is drift for `lock --check`, the gate is invalid, and none of the file's records
   counts. A line added, removed or edited by hand is the same.
3. `harness lock` lists, before it writes, every change since the last lock to what it anchors, in full and never
   cut. First each setting of `config.json` that changed (old value, new value, and "relaxed" where the new value makes
   the gate accept more), the contract (what changed in its obligations, and who signed it) or its signature alone,
   each pack added, removed or changed, and the ledger when the lock anchors it. Then each record
   added or removed (kind, target, what, by whom, how it was made and by which command, its id; for an observed
   fail-first record, the command the harness ran, its exit code and the code it ran on), each quarantine entry added or removed,
   and each kept case retired. Removals come first, then what only a person makes, then reviews and observed
   fail-first runs, so a flood of records an agent can make cannot push a person's record out of sight.
4. At a terminal it asks the person to type how many changes it listed (the number is in the listing's first line).
   A wrong number, an empty line or the end of the input writes nothing (exit 3). With nothing changed it says so and
   asks nothing.
5. A line written by hand can claim anything (`at a terminal`, any name), so the person reads `git diff .harness/`
   too.

So a person who records something (a judgement, a waiver, a retraction, a quarantine) runs one more command,
`harness lock`, and commits `.harness/lock.json` with the record.

**A project that recorded before 0.2.0.** Such records sit in the local ledger only. They still count at your desk,
and every report names them. This version never writes them there, so on a project that never ran an older version
such a record was written by hand. `harness attest --from-ledger` is a person's act at a terminal:

1. It refuses to copy anything from a ledger whose chain does not verify, or that changed after a lock anchoring it.
2. It lists each record it would copy: kind, target, verdict, who, what the ledger says about how it was made, the
   day, and whether it is for this contract and this code (a judgement or review made for other code will be listed
   as stale: judge again). The local ledger is not anchored, so anyone could have appended a record: read each one.
3. It asks the person to type `copy`.
4. It copies them, and the flake evidence of each quarantine already in `quarantine.json`, into the committed file.
   Each copy names the ledger record it came from, and every report marks it "copied from a ledger". An older
   fail-first record is not copied: it names no failing case, so the check is seen failing again.

The copy never removes its original: the gate at your desk reads both, and CI, with its own ledger, reads the copy.

#### The walk, from a desk to CI

Run for real with Git, pytest 9.1 and this skill installed with `--target copilot`, on 9 December 2026, every
person's act typed at a pseudo-terminal (`script -qec`), as a person types it. `harness` is
`node .github/skills/test-harness/scripts/harness.mjs`, as in the template.

At the desk: a contract with `C1.a` (an example), `C1.f` (an example with one test, `answers_fast`, that fails on a
loaded machine) and `C2.p` (a `policy` obligation Dana judges).

```
$ harness sign --by "Ana"
Type "sign" to sign these claims as yours: sign
Signed by Ana on 2026-12-09.
$ pytest --junitxml=reports/run1.xml;          harness record --format junit --file reports/run1.xml --author dev
C1.a  PASS  (1 case(s))  cff746dcda7a
C1.f  PASS  (2 case(s))  a4224735adda
$ SLOW=1 pytest --junitxml=reports/run2.xml;   harness record --format junit --file reports/run2.xml --author dev
C1.a  PASS  (1 case(s))  fee35db627ea
C1.f  FAIL  (2 case(s))  a982eba369f8
$ harness quarantine add --target C1.f --reason "answers_fast fails on a loaded machine" --owner dev --expires 2027-01-31
Note: the lock was not moved: only `harness lock` moves it. This record does not count until a person runs `harness lock` in a terminal, reads every change it lists, types how many there are, and comm ...
Flake evidence (2 run(s)) written to .harness/attested.jsonl  f46230bc2b08: commit it with quarantine.json.
C1.f quarantined until 2027-01-31. Set aside: tests.test_booking › test_C1_f__answers_fast.
$ harness record --format judgement --target C2.p --verdict pass --by Dana --note "read the refusal page"
Note: the lock was not moved: only `harness lock` moves it. This record does not count until a person runs `harness lock` in a terminal, reads every change it lists, types how many there are, and comm ...
C2.p  judged pass by Dana  69720ba9650e
Written to .harness/attested.jsonl: commit it with the code, and every gate reads it, CI's included.
$ harness lock
Since the last lock: 3 change(s) that only `harness lock` accepts (records of .harness/attested.jsonl, entries of quarantine.json, kept cases). Each line says how it claims it was made; a line written ...
  + flake C1.f flaky: tests.test_booking › test_C1_f__answers_fast by dev (at a terminal) on 2026-12-09  f46230bc2b08
  + judgement C2.p pass by Dana (at a terminal) on 2026-12-09  69720ba9650e
  + quarantine C1.f set aside: tests.test_booking › test_C1_f__answers_fast, until 2027-01-31, owner dev (at a terminal) added 2026-12-09: answers_fast fails on a loaded machine
Type the number of changes listed above to accept them and write the lock: 3
LOCK: written (3 obligation(s), kept 0, ledger not anchored). Commit .harness/lock.json.
$ git add -A && git commit -m "..."
```

What a person meets in this walk: **five commands** (`harness sign`, `harness quarantine add`,
`harness record --format judgement`, `harness lock`, `git commit`) and **two prompts**: "sign" when signing, and
the number of changes `harness lock` listed (3 here: the flake record, the quarantine entry and the judgement). The
quarantine and the judgement ask nothing, and neither moves the lock: only `harness lock` does. On a project that is
already locked, a person who records something therefore runs one more command than before 0.2.0: `harness lock`.

In CI: a fresh checkout of that commit (`git clone --depth 1` gives the same output), no ledger, and the template's
steps (`assets/ci-github-actions.yml`): run the tests into `$RUNNER_TEMP/reports`, record, `lock --check`, gate.

```
$ harness record --format junit --file $RUNNER_TEMP/reports/pytest.xml --seed 20261207 --tool pytest --author ci-bot
C1.a  PASS  (1 case(s))  a9dcafd56a9e
C1.f  PASS  (2 case(s))  c7e5ecaa6c3b
$ harness lock --check
LOCK: unchanged
$ harness gate
GATE: COMMIT (exit 0) for code state tree.8fb3297fbb17
  2 of 3 obligation(s) pass; 1 open; kept 0/0.
  from .harness/attested.jsonl (2):
    used      flake C1.f flaky: tests.test_booking › test_C1_f__answers_fast by dev on 2026-12-09  f46230bc2b08
    used      judgement C2.p pass by Dana on 2026-12-09  69720ba9650e
    2 used; not counted: 0 stale, 0 unused, 0 retracted, 0 not anchored
  Report: .harness/GATE.md
```

`C2.p` passes on Dana's committed judgement. The quarantine holds: its flake evidence came with it, and the other case
of `C1.f` ran at this code. Had that other case failed, `C1.f` would fail. The records the decision used are listed
first; anything that did not count is counted after them.

One line of `src/booking.py` changes, and CI runs again (a new job, so a fresh ledger):

```
$ harness gate
GATE: REJECT (exit 2) for code state tree.18d54687ccb1
  failed:  C2.p: no judgement recorded at this revision (judge: Dana). 1 judgement(s) in .harness/attested.jsonl do not count here: by Dana on 2026-12-09, made for other code (tree.8fb3297fbb17; chang ...
  1 of 3 obligation(s) pass; 1 open; kept 0/0.
  from .harness/attested.jsonl (2):
    used      flake C1.f flaky: tests.test_booking › test_C1_f__answers_fast by dev on 2026-12-09  f46230bc2b08
    1 used; not counted: 1 stale, 0 unused, 0 retracted, 0 not anchored; each listed in .harness/GATE.md
    STALE     judgement C2.p pass by Dana on 2026-12-09  69720ba9650e: made for other code (tree.8fb3297fbb17; changed, appeared or disappeared since, at the top of the repository: src/): the person m ...
  Report: .harness/GATE.md
```

Dana's judgement was about other code: it no longer counts, and the report says so. The flake evidence still counts
(it is evidence about the test, from any revision of the code, for the claim as it was signed).

Back on the committed code, someone edits the committed file by hand and turns the verdict into `fail`:

```
$ harness lock --check
LOCK: DRIFT
  .harness/attested.jsonl changed since the lock (a record made by any command, a line added, removed or edited by hand, or a merge); none of its records counts until a person reads them and runs `har ...
  what a person accepts with harness lock (1 change(s)):
    - judgement C2.p pass by Dana (at a terminal) on 2026-12-09  69720ba9650e
  refused: .harness/attested.jsonl line 2 (judgement C2.p by Dana): its content does not match its id, so it was edited after it was made (a verdict, a name, a date?). A record is never edited: remove ...
$ harness gate
GATE: INVALID (exit 3) for code state tree.8fb3297fbb17
  refused: .harness/attested.jsonl changed without the lock following: a record was made (only `harness lock` moves the lock), or a line was added, removed or edited by hand, or two branches were merg ...
  refused: .harness/attested.jsonl line 2 (judgement C2.p by Dana): its content does not match its id, so it was edited after it was made (a verdict, a name, a date?). A record is never edited: remove ...
  failed:  C1.f: quarantined, but its flake evidence in .harness/attested.jsonl is not anchored by the lock, so it does not count here: a person reads it (harness lock lists it) and runs harness lock ...
  failed:  C2.p: no judgement recorded at this revision (judge: Dana). That record is made by a person or a reviewer: the harness command writes it to .harness/attested.jsonl, which goes into Git with ...
  1 of 3 obligation(s) pass; 0 open; kept 0/0.
  from .harness/attested.jsonl (1):
    0 used; not counted: 0 stale, 0 unused, 0 retracted, 1 not anchored; each listed in .harness/GATE.md
    NOT ANCHORED flake C1.f flaky: tests.test_booking › test_C1_f__answers_fast by dev on 2026-12-09  f46230bc2b08: not anchored by the lock: the lock is missing or does not anchor the file as it is n ...
```

`tests/attested.test.mjs` plays the same walk on every `npm test`, with the template's own steps.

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
/.harness/attested.jsonl  @your-org/test-owners
/.harness/.gitattributes  @your-org/test-owners
/.harness/lock.json       @your-org/test-owners
```

## Using it with the Triple Noether Harness

`harness export-tnh --before <previous failure count>` writes `.harness/tnh/lens.yaml` and `bundle.json` for
`tnh cycle`: one critical lens per obligation and kept case, one soft lens per review lens. It needs at least one
recorded review. Checked against the tnh binary (built from source at commit f569e41): `tnh validate` accepts the
lens file and `tnh cycle` reaches the same decision on a committing and on a rejecting example. Holes and
quarantines have no tnh lens; they stay visible in `GATE.md` only, and the command lists them.
