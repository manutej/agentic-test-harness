---
agent: 'agent'
description: 'Start the test harness for a user story: write the claims and obligations, search for reusable parts, and show the coverage map to sign'
---

Start the test harness for this story: ${input:story:Paste the user story or describe the change}

Follow the test-harness skill (`.github/skills/test-harness/SKILL.md`, `.claude/skills/test-harness/SKILL.md`,
`.agents/skills/test-harness/SKILL.md`, or `skills/test-harness/SKILL.md` in the agentic-test-harness repository).
Use `node <skill-folder>/scripts/harness.mjs` as `harness`.

1. If `.harness/` is missing, run `harness init`.
2. Write the story and one claim per promise in `.harness/contract.json`, each with obligations (scope and depth).
3. For each claim run `harness reuse search <words>` and cite a match with `uses`, or write `novel` with the reason.
4. Write every gap as a `hole` with a reason, an owner and an expiry date.
5. Run `harness check` until it is valid, then `harness map`.
6. Show me the map and its "Worth a look" list, numbered. Then stop: I will read the contract and run `harness sign`.

Do not write any test yet, and do not sign.
