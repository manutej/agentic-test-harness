# Contributing

## The quickest useful contribution: a pack item

If you wrote a property, a generator, a tool recipe or learned a lesson that another team would reuse, add it to
`skills/test-harness/packs/core/`.

1. Search first: `node skills/test-harness/scripts/harness.mjs reuse search <words>`.
2. Write one short Markdown file under the folder for its kind (`relations/`, `patterns/`, `generators/`,
   `operators/`, `rubrics/`, `adapters/`, `lessons/`): what it is, when to use it, one worked example in Java and
   in Python where both apply, and what it cannot see.
3. Add its entry to `pack.json` (keep items sorted by id) and bump the pack's patch version.
4. `npm test`. The pack is validated and every `core/<item>` named in the documentation must exist.

## Changing the engine

1. Every behaviour is a law with an id. Put the id in the code comment, in the title of the test that holds it,
   and in `docs/ONTOLOGY.md`. `tests/docs.test.mjs` fails when they disagree.
2. The gate fails closed. If your change can turn a reject into a commit, add the test that shows it cannot do so
   silently.
3. No runtime dependencies. JSDoc types must pass `npm run typecheck`.
4. If something is not run or not verified, say so in `skills/test-harness/references/10-limits.md`.
5. `npm run check` before you open a pull request.

## Real reports wanted

The Java readers were built from hand-written fixtures. A real `TEST-*.xml` from Surefire or Gradle, or a real PIT
`mutations.xml`, that the harness reads wrongly is the most valuable bug report you can file. Attach the file.

## Review

Changes are reviewed by someone other than their author. That applies to agents too: if an agent wrote the change,
a different agent or a person reviews it.
