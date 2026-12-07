---
agent: 'agent'
description: 'Capture what this work taught us as a reusable pack item so the next story does not redo it'
---

Capture what is reusable from the work just done: ${input:what:What should be reusable? A property, a generator, a recipe, a lesson}

Follow `references/08-reuse-and-packs.md` of the test-harness skill. Use `node <skill-folder>/scripts/harness.mjs` as `harness`.

1. Run `harness reuse search <words>` first. If an item already covers it, tell me which, and stop.
2. Write the item as a short Markdown file: what it is, when to use it, one worked example in each language this
   repository uses, and what it cannot see.
3. Run `harness capture --kind <pattern|relation|generator|operator|rubric|adapter|lesson> --id <kebab-id> --title "<title>" --summary "<one line>" --tags <a,b> --from <file> --origin "<story / obligation>"`.
4. Run `harness index`.
5. Tell me the reference to cite (`<pack>/<id>`) and whether it belongs in the team's shared pack.
