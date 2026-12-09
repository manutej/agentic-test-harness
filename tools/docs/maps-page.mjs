// @ts-check
// The maps page: the protocol in numbered steps, then every map as a walkable block. Also one self-contained
// block per map, to paste into any other page, and the section of the README that shows the same drawings.
import { LIGHT, DARK, PAGE_FONTS, TOKENS, drawingCss, esc, markSvg } from "./draw.mjs";
import { mapAlt, mapBlock } from "./map-draw.mjs";
import { PORTABLE } from "../maps.mjs";
import { Words, words } from "./facts.mjs";

/** @typedef {import("./map-walk.mjs").FlowMap} FlowMap */



/** The nine laws in brief. docs/MAPS.md shows the same table (a test compares them); docs/ONTOLOGY.md states them in full. */
export const LAWS = [
  ["MP1", "Well formed: a title and a question; named, labelled steps (none called END); lines between real steps, each with a condition, and a stop reason on every line to END; each condition one lowercase word, and only <code>always</code> means always; <code>covers</code> names at least one file inside the repository and outside <code>maps/</code>; a gate lists the lines that pass, and refuses on at least one."],
  ["MP2", "Every step can be reached, and from every step the run can end."],
  ["MP3", "The first line that holds wins: <code>always</code> comes last; no condition is listed twice at one step."],
  ["MP4", "Every way back carries a condition that can turn false: no loop is made of <code>always</code> lines alone."],
  ["MP5", "A step that asks a person has a line for <code>waiting</code> (nobody answered), and that line reaches END without coming back."],
  ["MP6", "A step with a side effect cannot be reached without going through a gate on one of its <code>passes</code> lines, and cannot run twice unless marked <code>repeatable</code>."],
  ["MP7", "Every walk ends where it says and uses every answer; together the walks take every line."],
  ["MP8", "The map's digest equals the digest of the text it covers, and somebody is named as having confirmed it. A covered part of a file runs from a named start line (included) to a named stop line (not included); each must occur exactly once in the file as a whole line, and no line is read as a heading, a fence or HTML."],
  ["MP9", "On the repository, not on one map: every key file is covered by a map, or exempt with a reason; an exempt file exists and is a key file. Files are listed by Git."],
];

/** The protocol, as the steps a person or an agent follows. Shown on the page and in the README. */
export const PROTOCOL = [
  ["Every key skill, workflow and pipeline has a map", "A map is data: <code>maps/&lt;name&gt;.json</code> holds the steps, the lines between them, the condition on each line, and a few walks. <code>maps/index.json</code> says which files are key, and which are exempt and why."],
  ["The drawing is made from the map, never by hand", "<code>npm run docs</code> draws every map as an SVG for the README, as a walkable block for a page, and rewrites the README section. A test fails while any of them is older than its map."],
  ["A map names the text it describes, and carries its digest", "<code>covers</code> lists files, or one section of a file. When that text changes, the digest no longer matches and the check fails until somebody re-reads the map."],
  [`${Words(LAWS.length)} laws are checked`, `${Words(LAWS.length - 1)} on every map, one on the repository. Every step has a way out. Every way back carries a condition. A person step has a line for nobody answering. Nothing with a side effect comes before a gate lets the run through. The walks take every line.`],
  ["On every commit, the hook checks first", "<code>npm run hooks</code> installs the hooks, once per clone; until then nothing runs, and <code>--no-verify</code> skips the ones that refuse. <code>pre-commit</code> checks what is staged and refuses the commit while a map disagrees with its source or a drawing is stale; <code>pre-merge-commit</code> does the same for a merge that needs no conflict resolution, and <code>pre-applypatch</code> for <code>git am</code>. Git runs none of them for <code>git cherry-pick</code>, <code>git revert</code> or <code>git rebase</code>: after those, <code>post-commit</code> runs the check and warns, and CI's check catches them. <code>prepare-commit-msg</code> adds a <code>Maps:</code> line naming the maps the commit touches, and a <code>Maps-covers-changed:</code> line for a map whose watched lines moved."],
  ["Re-read, then edit or confirm", "If the source still does what the map says: <code>node tools/maps.mjs confirm &lt;name&gt; --by \"you\"</code>. If a step or a line changed: edit the map, then confirm. Either way your name goes on it."],
  ["CI repeats it, and shows the reviewer the drawings", "The same check runs on a clean checkout, and that is the check that counts. The job summary shows the drawing of every map the change touches, lists any exemption added or removed, and says so when it cannot tell what the change touches."],
];

/** @param {FlowMap} m */
const covers = (m) => m.covers.map((c) => `<code>${esc(c.file)}${c.section ? ` § ${esc(c.section.replace(/^#+ /, ""))}` : ""}</code>`).join("");

/**
 * @param {{ version: string, maps: FlowMap[], css: string, js: string }} g
 * @returns {string}
 */
export function mapsPage(g) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agentic Test Harness Maps</title>
<meta name="claude:search" content="The maps of the Agentic Test Harness: one diagram for every key skill, workflow and pipeline in the repository, each drawn from a JSON file and kept true by a check that CI runs on every pull request and every push to main (and a commit hook, where installed). Pick a walk and step through a map to see which line is taken and where the run stops. The page also lists the ${words(PROTOCOL.length)} steps of the protocol and the ${words(LAWS.length)} laws the maps must hold. Drawn as blueprint sheets with numbered steps down the page.">
<meta name="description" content="Every key skill, workflow and pipeline of the Agentic Test Harness as a walkable diagram, with the protocol that checks each diagram against its source.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600;700&family=Kalam:wght@400&display=swap" rel="stylesheet">
<style>
${g.css.trim()}
${drawingCss(TOKENS, PAGE_FONTS)}
</style>
</head>
<body>
<nav class="nav" aria-label="Sections"><div class="nav-in">
  <a class="brand" href="#top">${markSvg(false, "mark-nav").replace('class="dw"', 'class="dw" width="26" height="26"')}Test Harness</a>
  <ul><li><a href="index.html">← See it work</a></li><li><a href="guide.html">Field guide</a></li><li><a href="#protocol">Protocol</a></li>${g.maps.map((m) => `<li><a href="#${m.name}">${esc(m.name)}</a></li>`).join("")}<li><a href="#embed">Embed</a></li></ul>
</div></nav>
<main class="page" id="top">

<header class="top">
  <div>
    <p class="eyebrow">Maps · v${g.version} · drawn from data, checked in CI on every pull request</p>
    <h1>Maps</h1>
    <p class="sub">If it has steps, it has a map. If it changed, so did the map.</p>
    <p class="lead">One diagram for every key skill, workflow and pipeline in this repository. Each is drawn from a small JSON file, names the text it describes, and fails a check the moment that text changes without the map being read again. Pick a walk beside any map and step through it.</p>
  </div>
  <dl class="tb" aria-label="Title block">
    <div><dt>Maps</dt><dd><b>${g.maps.length}</b>${g.maps.map((m) => m.kind).filter((k, i, a) => a.indexOf(k) === i).join(", ")}</dd></div>
    <div><dt>Walks</dt><dd><b>${g.maps.reduce((n, m) => n + m.walks.length, 0)}</b>taking every line</dd></div>
    <div><dt>Laws</dt><dd><b>${LAWS.length}</b>checked by CI on every pull request</dd></div>
    <div><dt>Drawn by hand</dt><dd><b>0</b><code>npm run docs</code> draws them</dd></div>
  </dl>
</header>

<section class="plate" id="protocol" aria-labelledby="protocol-h">
  <div class="ph"><p class="eyebrow">The protocol <span class="src"><code>docs/MAPS.md</code><code>tools/maps.mjs</code></span></p><h2 id="protocol-h">${Words(PROTOCOL.length)} steps, in order</h2>
  <p>The same rule the harness applies to tests is applied to its own diagrams: a drawing is a claim about the code, so it is bound to the code it describes.</p></div>
  <div class="two">
    <ol class="steps">
${PROTOCOL.map(([t, d]) => `      <li><div><h3>${t}</h3><p>${d}</p></div></li>`).join("\n")}
    </ol>
    <div class="scroll"><table>
      <thead><tr><th>Law</th><th>What must hold for every map</th></tr></thead>
      <tbody>
${LAWS.map(([id, t]) => `        <tr><td class="v">${id}</td><td>${t}</td></tr>`).join("\n")}
      </tbody>
    </table></div>
  </div>
</section>

${g.maps.map((m, i) => `<section class="plate" id="${m.name}" aria-labelledby="${m.name}-h">
  <div class="ph"><p class="eyebrow">Map ${i + 1} · ${m.kind} <span class="src">${covers(m)}</span></p><h2 id="${m.name}-h">${esc(m.title)}</h2>
  <p>${esc(m.question)} Confirmed against its source by ${esc(m.seen.by)}.</p></div>
  ${mapBlock(m)}
</section>`).join("\n\n")}

<section class="plate" id="embed" aria-labelledby="embed-h">
  <div class="ph"><p class="eyebrow">Reuse <span class="src"><code>docs/blocks/</code><code>docs/assets/maps/</code></span></p><h2 id="embed-h">Put a map where people will read it</h2>
  <p>Each map is built three ways. All three come from the same JSON, so they cannot disagree.</p></div>
  <ol class="steps">
    <li><div><h3>In Markdown: the drawing as a file</h3><p>GitHub runs no script in a README, so a README gets the SVG. It follows the reader's light or dark setting.</p><pre class="cmd"><code>&lt;img src="docs/assets/maps/the-loop.svg" width="100%" alt="The loop: one story, nine steps"&gt;</code></pre></div></li>
    <li><div><h3>In a page or a slide: the walkable block</h3><p><code>docs/blocks/&lt;name&gt;.html</code> is one self-contained block: its own styles, the drawing, the data, and the script that walks it. Paste it into any HTML page. Without JavaScript the drawing is still complete.</p></div></li>
    <li><div><h3>In another repository: the protocol itself</h3><p>Copy ${PORTABLE.protocol.map((f) => `<code>${f}</code>`).join(", ")}. To draw too, add ${PORTABLE.drawing.map((f) => `<code>${f}</code>`).join(", ")}. Write <code>maps/index.json</code> and one map, run <code>git config core.hooksPath tools/hooks</code>, confirm the map, and <code>node tools/maps.mjs draw</code> writes its SVG. No package and nothing else from the harness is needed; a test does exactly this in a fresh repository. There the hook checks the maps only: the walkable blocks and the stale-drawing check come from this repository's own docs build.</p></div></li>
  </ol>
</section>

<footer class="imprint">
  <div>${markSvg(true, "mark-foot").replace('class="dw"', 'class="dw" width="72" height="72"')}</div>
  <div><h3>Drawn from</h3><ul>${g.maps.map((m) => `<li><code>maps/${m.name}.json</code></li>`).join("")}<li>Rebuilt by <code>npm run docs</code>; checked by <code>node tools/maps.mjs check</code>.</li></ul></div>
  <div><h3>What this does not show</h3><ul><li>A matching digest means the source has not changed since someone read the map. It does not mean the map is right.</li><li>Confirming is a statement by the person named. Nothing proves they read it.</li><li>A map covers the text its author chose. A step that lives elsewhere is not watched.</li><li>MP6 knows a side effect only where the author marked it <code>effect</code>. In <code>the-loop</code>, <code>sign</code> and <code>run</code> write files and are not marked; <code>ci-gate</code> and <code>gate-decision</code> mark none, because their report is written whatever the verdict.</li></ul></div>
</footer>
</main>
<script>
${g.js.trim()}
</script>
</body>
</html>
`;
}

/** One self-contained block, to paste into any page. @param {FlowMap} m @param {string} css map.css @param {string} js the walking script */
export function mapFragment(m, css, js) {
  /** @param {import("./draw.mjs").Palette} p */
  const vars = (p) => Object.entries(p).map(([k, v]) => `--${k}:${v}`).join(";");
  const fonts = `--display:"Iowan Old Style","Palatino Linotype",Georgia,serif;--body:"Helvetica Neue",Helvetica,Arial,sans-serif;--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;--hand:"Iowan Old Style",Georgia,serif`;
  return `<!-- Agentic Test Harness: the map "${m.name}" as one self-contained block.
     Generated by \`npm run docs\` from maps/${m.name}.json: edit the map, not this file.
     Paste everything below into any HTML page. Without JavaScript the drawing is still the whole diagram. -->
<style>
#block-${m.name}{${vars(LIGHT)};${fonts}}
@media (prefers-color-scheme:dark){#block-${m.name}{${vars(DARK)}}}
${css.trim()}
${drawingCss(TOKENS, PAGE_FONTS, `#block-${m.name} `)}
</style>
${mapBlock(m)}
<script>
${js.trim()}
</script>
`;
}

/** The README's own section: the protocol in brief, and every drawing in a block that folds. @param {FlowMap[]} maps */
export function readmeSection(maps) {
  return `## Maps: every key workflow has a diagram

If it has steps, it has a map. Each drawing below is generated from a JSON file in [\`maps/\`](maps/), names the text
it describes, and fails \`node tools/maps.mjs check\` once that text changes until somebody reads the map again: in the
commit hook if you installed it, and in CI on every pull request and every push to main. Walk them step by
step in [\`docs/maps.html\`](docs/maps.html); the protocol is [\`docs/MAPS.md\`](docs/MAPS.md).

${PROTOCOL.map(([t], i) => `${i + 1}. ${t}.`).join("\n")}

${maps.map((m, i) => `<details${i === 0 ? " open" : ""}>
<summary><b>${esc(m.title)}</b> · ${m.kind} · <code>maps/${m.name}.json</code></summary>
<p align="center"><img src="docs/assets/maps/${m.name}.svg" width="100%" alt="${esc(mapAlt(m))}"></p>
</details>`).join("\n\n")}
`;
}
