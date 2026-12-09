# Maps: the protocol

If it has steps, it has a map. If it changed, so did the map.

A diagram is a claim about the code. Drawn by hand, it is true on the day it is drawn and nobody knows for how long
after. So this repository treats a diagram the way the harness treats a test: it is written as data, generated from
that data, bound to the exact text it describes, and checked in CI on every pull request and every push to main (and by a commit hook, once installed).

Walk the maps in [`maps.html`](maps.html). The drawings are in [`assets/maps/`](assets/maps/), the blocks to paste
into a page are in [`blocks/`](blocks/), and the data is in [`../maps/`](../maps/).

## The protocol, in order

1. **Every key skill, workflow and pipeline has a map.** `maps/index.json` lists which files are key
   (`skills/*/SKILL.md`, workflows and CI templates ending in `.yml`, `.yaml` or `Jenkinsfile`) and which are exempt,
   each with a reason.
2. **The drawing is made from the map, never by hand.** `npm run docs` draws each map three ways: an SVG for
   Markdown, a walkable block for a page, and a section of the README. A test fails while any of them is stale.
3. **A map names the text it describes and carries its digest.** `covers` lists files, or the lines of a file between a
   start line and a stop line, each named exactly as written.
4. **Nine laws are checked**: eight on every map, one (MP9) on the repository. They are listed below.
5. **On every `git commit` and merge, the hook checks first.** It checks what is staged, and refuses the commit while
   a map disagrees with its source; a merge that needs no conflict resolution is checked the same way
   (`pre-merge-commit`). Git does not run either hook for `git cherry-pick`, `git revert`, `git am` or `git rebase`.
   CI's check catches all four. Locally, `pre-applypatch` refuses a `git am` patch the same way, and after a
   cherry-pick, a revert, a rebase or a commit made with `--no-verify`, `post-commit` runs the check and warns (it cannot
   refuse: the commit is made). `pre-rebase` sees no content, so nothing is claimed for it. The hooks are opt-in
   (`npm run hooks`, once per clone) and `--no-verify` skips the refusing ones.
6. **Re-read, then edit or confirm.** Whoever re-reads the map puts their name on it.
7. **CI repeats it** on a clean checkout. That is the check that counts. The job summary shows the drawing of every
   map the change touches, lists any exemption added or removed, names every map whose watched lines moved (with the
   line counts before and after), and says so when it cannot tell what changed.

## A map, field by field

```json
{
  "format": "ath-map/v1",
  "name": "the-loop",
  "kind": "skill",
  "title": "The loop: one story, ten steps",
  "question": "What does an agent do, in what order, and where does it have to stop?",
  "covers": [{ "file": "skills/test-harness/SKILL.md", "section": "## The loop", "until": "## Rules that are easy to break" }],
  "seen": { "digest": "…", "by": "who re-read it" },
  "start": "frame",
  "nodes": [{ "name": "sign", "label": "Stop for a person", "who": "person", "does": "A person reads the contract and signs it." }],
  "edges": [{ "from": "sign", "to": "write", "when": "signed" },
            { "from": "sign", "to": "END", "when": "waiting", "stop": "awaiting_signature" }],
  "walks": [{ "name": "Nobody signs", "takes": ["waiting"], "ends": "awaiting_signature" }]
}
```

| Field | Meaning |
|---|---|
| `kind` | `skill`, `workflow` or `pipeline`. |
| `covers` | The text this map describes: whole files, or the lines between two lines of a file. `section` names the line where the watched text starts (included); `until` names the line where it stops (not included). Each must occur exactly once in the file as a whole line, compared without a trailing carriage return or trailing spaces. Without `section` the text starts at the top; without `until` it runs to the end of the file. |
| `seen` | The digest of that text when the map was last read against it, and who read it. Written by `confirm`. |
| `nodes` | The steps, in the order they are drawn. `who` is `agent`, `person`, `tools`, `cli` or `ci`. Mark a step `"gate": true` if it decides, and list in `"passes"` the conditions of its lines that let the run through. Mark a step `"effect": true` if it changes something outside the run. |
| `edges` | The lines, in the order they are tried: the first whose condition holds is taken. A line to `END` names its `stop` reason. `always` is drawn without a label. |
| `walks` | Named runs through the map. `takes` lists the condition that holds at each step with a choice. |

## The nine laws

| Law | What must hold |
|---|---|
| MP1 | Well formed: a title and a question; named, labelled steps (none called END); lines between real steps, each with a condition, and a stop reason on every line to END; each condition one lowercase word, and only `always` means always; `covers` names at least one file inside the repository and outside `maps/`; a gate lists the lines that pass, and refuses on at least one. |
| MP2 | Every step can be reached, and from every step the run can end. |
| MP3 | The first line that holds wins: `always` comes last; no condition is listed twice at one step. |
| MP4 | Every way back carries a condition that can turn false: no loop is made of `always` lines alone. |
| MP5 | A step that asks a person has a line for `waiting` (nobody answered), and that line reaches END without coming back. |
| MP6 | A step with a side effect cannot be reached without going through a gate on one of its `passes` lines, and cannot run twice unless marked `repeatable`. |
| MP7 | Every walk ends where it says and uses every answer; together the walks take every line. |
| MP8 | The map's digest equals the digest of the text it covers, and somebody is named as having confirmed it. A covered part of a file runs from a named start line (included) to a named stop line (not included); each must occur exactly once in the file as a whole line, and no line is read as a heading, a fence or HTML. |
| MP9 | On the repository, not on one map: every key file is covered by a map, or exempt with a reason; an exempt file exists and is a key file. Files are listed by Git. |

## On every commit

Install the hooks once per clone:

```bash
npm run hooks        # git config core.hooksPath tools/hooks
```

1. `pre-commit` copies what is staged into a scratch folder and runs `node tools/maps.mjs check` there, then
   `node tools/build-docs.mjs --check` when that file exists. So a change that is staged but not saved in the working
   tree, or saved but not staged, is judged by what will be committed. It needs `node` on the `PATH`; some graphical
   Git clients do not have it, and the hook then says so.
2. `pre-applypatch` does the same for `git am` (and only warns during `git rebase --apply`, which cannot skip it);
   `post-commit`, `post-applypatch` and `post-rewrite` warn after a commit no refusing hook checked.
3. `prepare-commit-msg` adds a line such as `Maps: the-loop, ci-gate` naming every map the commit touches, and, for a
   map whose `covers` were edited so that it watches other lines, a line such as
   `Maps-covers-changed: the-loop (skills/test-harness/SKILL.md: 52 lines -> 40 lines)`. A map confirmed in the same
   commit as a shorter range would otherwise pass unseen: its digest matches the new, smaller range.

When the first hook refuses, the message says which of three things happened:

1. **The source changed** (MP8). Open `maps/<name>.json` beside the changed text.
   1. It still does what the map says: `node tools/maps.mjs confirm <name> --by "your name"`.
   2. A step, a line or a condition changed: edit the map, then confirm.
2. **A law is broken** (MP1 to MP7, MP9). Fix the map, or add the missing one, then confirm.
3. **A drawing is stale.** Run `npm run docs`.

After any of them: `npm run docs`, then commit again.

## Add a map

1. Write `maps/<name>.json`: the steps first, then the lines, then one walk for each way the run can end.
2. Point `covers` at the narrowest text that defines the steps: name the line where it starts (`section`) and the
   line just after it ends (`until`). A few lines are better than a whole file. Pick lines that occur once.
3. `node tools/maps.mjs check` and fix what it names. A condition or stop reason too long to fit the drawing is
   named by `npm run docs` (or `node tools/maps.mjs draw`), not by `check`.
4. `node tools/maps.mjs confirm <name> --by "your name"`, then `npm run docs`.
5. Open `docs/maps.html`, walk every walk, and read the drawing as a stranger would.

## Use it in another repository

The protocol does not depend on the harness. A test copies exactly these files into a fresh repository, makes one
map pass there and commits through the hooks.

1. Copy `tools/maps.mjs`, `tools/docs/map-walk.mjs` and `tools/hooks/` (keep the hooks executable).
2. To draw, copy `tools/docs/map-draw.mjs`, `tools/docs/draw.mjs` and `tools/docs/wordmark.mjs` too.
3. Write `maps/index.json`:
   ```json
   { "format": "ath-maps/v1",
     "key": ["RELEASE.md", ".github/workflows/*.yml"],
     "exempt": [{ "file": ".github/workflows/lint.yml", "reason": "One step, no branch: nothing to walk." }] }
   ```
   `key` lists patterns (`*` stays inside one folder); every file Git lists that matches one needs a map or an
   exemption. An exemption names a file that exists and matches a key pattern, with a reason of 12 characters or more:
   here `.github/workflows/lint.yml` must exist; leave `exempt` empty (`[]`) if it does not.
4. Write one complete map, `maps/release.json`. This one watches `RELEASE.md` from the line `## Steps` up to the line
   `## Notes` (write that file first: a title, `## Steps` with the steps, then `## Notes`). Copy it as it is, then
   change it to say what your file says:
   ```json
   {
     "format": "ath-map/v1",
     "name": "release",
     "kind": "workflow",
     "title": "Release",
     "question": "How does a release go out?",
     "covers": [
       {
         "file": "RELEASE.md",
         "section": "## Steps",
         "until": "## Notes"
       }
     ],
     "seen": {
       "digest": "",
       "by": ""
     },
     "start": "work",
     "nodes": [
       {
         "name": "work",
         "label": "Work",
         "who": "agent",
         "does": "Do the work."
       },
       {
         "name": "ask",
         "label": "Ask",
         "who": "person",
         "does": "A person decides.",
         "gate": true,
         "passes": [
           "approved"
         ]
       },
       {
         "name": "write",
         "label": "Write",
         "who": "tools",
         "does": "Write it down.",
         "effect": true
       }
     ],
     "edges": [
       {
         "from": "work",
         "to": "ask",
         "when": "always"
       },
       {
         "from": "ask",
         "to": "write",
         "when": "approved"
       },
       {
         "from": "ask",
         "to": "work",
         "when": "rejected"
       },
       {
         "from": "ask",
         "to": "END",
         "when": "waiting",
         "stop": "awaiting_human"
       },
       {
         "from": "write",
         "to": "END",
         "when": "always",
         "stop": "done_written"
       }
     ],
     "walks": [
       {
         "name": "yes",
         "takes": [
           "approved"
         ],
         "ends": "done_written"
       },
       {
         "name": "no, then yes",
         "takes": [
           "rejected",
           "approved"
         ],
         "ends": "done_written"
       },
       {
         "name": "nobody",
         "takes": [
           "waiting"
         ],
         "ends": "awaiting_human"
       }
     ]
   }
   ```
5. `git config core.hooksPath tools/hooks`. The hooks check every commit, and `pre-merge-commit` every merge that
   needs no conflict resolution (Git runs that hook, not `pre-commit`, for such a merge).
6. `node tools/maps.mjs confirm <name> --by "your name"`, then `node tools/maps.mjs draw` writes
   `docs/assets/maps/<name>.svg`.

Not carried over: the walkable blocks, `maps.html` and the stale-drawing check, which come from this repository's
docs build. There, `pre-commit` checks the maps only.

## Use a drawing

1. **In Markdown.** `<img src="docs/assets/maps/<name>.svg" width="100%" alt="…">`. GitHub runs no script in a README,
   so a README gets the picture. It follows the reader's light or dark setting.
2. **In a page or a slide.** Paste `docs/blocks/<name>.html`. It carries its own styles, the drawing, the data and
   the script that walks it. `window.__AUDIT_maps()` in the console checks the drawing on screen against its data.
3. **In a review.** The CI job summary shows the drawing of every map the change touches, and "Watched text
   changed" for any map whose range moved: read what fell out of a range that got shorter.

## What this does not show

1. A matching digest means the source has not changed since someone read the map. It does not mean the map is right.
2. Confirming is a statement by the person named. Nothing proves they read it.
3. A map covers the text its author chose. A step that lives in another file, or above the start line or below the
   stop line, is not watched. The tool does not know where a Markdown section ends: whoever writes the map names
   the stop line, and moves it (then confirms the map) when steps are added below it.
4. Line endings: a file is read with CRLF as LF, so turning every CRLF into LF (or back) does not make a map stale.
5. MP6 knows a side effect only where the author marked it `effect`. In `the-loop`, `sign` and `run` write files and
   are not marked, because a person signs and the run only appends evidence. `ci-gate` and `gate-decision` mark no
   effect and no gate: their report is written whatever the verdict.
6. The hook copies what is staged with `git checkout-index`, which applies smudge filters. In a Git LFS repository
   that may fetch LFS objects on each commit (read, not run here).
7. The five maps here were written and confirmed by the agent that built them. A person should read each one and
   confirm it under their own name.
