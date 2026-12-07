# Reuse: packs, capture, sharing

Most testing effort is spent rediscovering things: the relation that fits intervals, the generator that does not
discard half its draws, the reason a snapshot test lied. The harness treats those as shared, versioned parts, so
that each story leaves the next one cheaper.

The loop is: **Frame → Search → Do → Review → Capture → Index.** Search and Capture are the two steps that make it
compound; they are steps 2 and 9 of the skill's loop.

## What a pack is

A folder with an index and one file per item.

```
packs/core/
  pack.json
  relations/symmetry.md
  patterns/no-double-allocation.md
  ...
```

```json
{
  "format": "ath-pack/v1",
  "name": "core",
  "version": "0.1.0",
  "description": "Starter commons.",
  "items": [
    { "id": "symmetry", "kind": "relation", "title": "Symmetry: f(a, b) = f(b, a)",
      "summary": "Swapping the arguments must not change the answer.", "tags": ["metamorphic", "overlap"],
      "file": "relations/symmetry.md", "status": "active", "reviewed": "2026-12-07" }
  ]
}
```

| Kind | What it holds | Example |
|---|---|---|
| `pattern` | A claim with the obligations that make it believable | no double allocation |
| `relation` | A rule that needs no expected value | symmetry, round trip, idempotence |
| `generator` | How to generate valid inputs for a domain | intervals, money, addresses |
| `operator` | Bugs worth planting | boundary flip, removed call |
| `rubric` | A review lens with its questions | can the test fail? |
| `adapter` | A recipe from one tool to recorded evidence | pytest, Maven, PIT |
| `lesson` | Something learned the hard way, in ten lines | a golden records what happened |

Items are plain Markdown with code blocks. They can hold Java and Python side by side.

## Where packs live

1. **Shipped:** `<skill-folder>/packs/core/`. Travels with the skill.
2. **Repository:** `.harness/packs/<name>/`. Committed with the code. A repository pack with the same name as a
   shipped one replaces it.

```bash
harness pack list
harness pack add ../team-test-packs/payments      # copy a pack into .harness/packs/
```

## Search before you write

```bash
harness reuse search idempotent retry
harness reuse search booking --kind pattern
harness reuse show core/idempotent-create
```

Then, in the contract, each evidence obligation says one of:

```json
{ "uses": "core/idempotent-create" }
{ "novel": "our retry semantics differ: the second call must return 409, not the first result" }
```

`uses` must name an installed item, or the gate is invalid. `novel` is a one-line reason. With
`"reuse": { "require": "warn" }` (the default) an obligation with neither is listed in the report; with `require`
it fails the gate.

## Capture after you learn

```bash
harness capture --kind relation --id price-monotone-in-quantity \
  --title "Price never drops when quantity rises" \
  --summary "For a fixed product and customer, total price is non-decreasing in quantity." \
  --tags pricing,monotonic --from tests/properties/price_monotone.md --origin "S-14 / C2.b" --by "Ana Souza"
harness index
```

1. Capture writes to `.harness/packs/local/` unless you pass `--pack <name>`.
2. It never overwrites an item. It bumps the pack's version and updates the index in the same step.
3. A good item is short and stands alone: what the rule is, when to use it, one worked example in each language
   you use, and what it cannot see.

Capture when:

1. you wrote a property, generator or recipe that is not specific to this story;
2. a bug got through and you now know why;
3. a reviewer's finding would apply to the next story too.

## Share across repositories

A pack is a folder, so sharing is whatever your team already does with folders.

1. **A team packs repository.** One Git repository, one folder per pack. Consumers run `harness pack add <path>`
   and commit the copy. Updating is running it again and reading the diff.
2. **A Git submodule or subtree** at `.harness/packs/<name>` when you want updates to be an explicit commit.
3. **Upstream.** Items useful to anyone go into `packs/core` of this repository by pull request.

`harness lock` records each pack's version and a digest of its index; `harness lock --check` reports when a pack
changed underneath a signed contract.

## Keeping it from rotting

1. Every item has a `reviewed` date. When an item misleads someone, fix it and move the date, or set
   `"status": "deprecated"`; deprecated items stop appearing in search.
2. Once a quarter, sort a pack by `reviewed` and read the oldest ten.
3. `.harness/INDEX.md`, written by `harness index`, is the one file an agent should read first in a repository: the
   story, the claims, what is kept, and every reusable item by kind.
