#!/usr/bin/env node
// @ts-check
/**
 * Builds the showcase, the illustrated guide and their drawings from the repository itself.
 *
 *   node tools/build-docs.mjs            write docs/index.html (showcase), docs/guide.html and docs/assets/
 *   node tools/build-docs.mjs --check    exit 1 and name every file that is stale
 *
 * No dependencies and no clock: the same repository gives the same bytes. The step names come from
 * SKILL.md, the scopes and depths from the code's own vocabulary, the command reference from `harness help`,
 * and the pack numbers from the starter pack, so the guide cannot quietly disagree with the skill.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEPTHS, SCOPES } from "../skills/test-harness/scripts/lib/taxonomy.mjs";
import { ICONS, bannerSvg, flowSvg, gridSvg, iconFile, iconsSvg, loopSvg, markSvg, socialSvg, stampsSvg, standalone, zeroSvg } from "./docs/draw.mjs";
import { LOOP, page } from "./docs/page.mjs";
import { showcase } from "./docs/showcase.mjs";
import { mapSvg } from "./docs/map-draw.mjs";
import { mapFragment, mapsPage, readmeSection } from "./docs/maps-page.mjs";
import { loadMaps, rangeOf } from "./maps.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = join(REPO, "skills", "test-harness");
/** @param {...string} p */
const read = (...p) => readFileSync(join(...p), "utf8").replace(/\r\n/g, "\n");

/** What each station of the loop shows in the drawing: an icon, and who acts. */
const STATIONS = [
  ["claim", "agent writes the contract"], ["search", "agent reuses the pack"], ["sign", "a person, at a terminal"],
  ["check", "agent, named for obligations"], ["record", "your tools, then the CLI"], ["calibrate", "fail-first or mutation"],
  ["review", "someone who did not write it"], ["person", "a person reads, then locks"], ["gate", "the CLI decides"], ["capture", "agent keeps what was learned"],
];

/**
 * Every generated file, by its path from the top of the repository.
 * @returns {Record<string, string>}
 */
export function build() {
  const version = String(JSON.parse(read(REPO, "package.json")).version);
  const skill = read(SKILL, "SKILL.md");
  // the same lines the-loop map watches (MP8), read by the same function, so the two cannot see different text
  const loopCover = loadMaps().find((m) => m.name === "the-loop")?.covers.find((c) => c.file === "skills/test-harness/SKILL.md");
  if (!loopCover) throw new Error("maps/the-loop.json does not cover skills/test-harness/SKILL.md: the guide reads the loop through that map");
  const stepTitles = [...rangeOf(skill, loopCover, "skills/test-harness/SKILL.md").matchAll(/^\d+\. \*\*(.+?)\.\*\*/gm)].map((m) => m[1]);
  if (stepTitles.length !== STATIONS.length || stepTitles.length !== LOOP.length) throw new Error(`SKILL.md lists ${stepTitles.length} steps in "The loop"; the guide draws ${STATIONS.length}. Update tools/docs/page.mjs and tools/build-docs.mjs together.`);
  const help = spawnSync(process.execPath, [join(SKILL, "scripts", "harness.mjs"), "help"], { encoding: "utf8" });
  if (help.status !== 0) throw new Error(`harness help failed: ${help.stderr}`);
  /** @type {{ items: { kind: string }[] }} */
  const pack = JSON.parse(read(SKILL, "packs", "core", "pack.json"));
  /** @type {Record<string, number>} */
  const kinds = {};
  for (const it of pack.items) kinds[it.kind] = (kinds[it.kind] ?? 0) + 1;

  const stations = stepTitles.map((title, i) => ({ title, who: /** @type {"agent" | "other" | "cli"} */ (LOOP[i].who), icon: STATIONS[i][0], says: STATIONS[i][1] }));
  /** @type {Record<string, string>} */
  const out = {};
  /** @type {{ scenarios: import("./docs/showcase.mjs").Case[] }} */
  const demo = JSON.parse(read(REPO, "tools", "docs", "scenarios.json"));
  out["docs/index.html"] = showcase({
    version, cases: demo.scenarios, items: pack.items.length, loopSteps: stepTitles.length,
    data: JSON.stringify(demo.scenarios).replace(/</g, "\\u003c"),
    css: read(REPO, "tools", "docs", "page.css") + "\n" + read(REPO, "tools", "docs", "showcase.css"),
    js: read(REPO, "tools", "docs", "page.js") + "\n" + read(REPO, "tools", "docs", "showcase.js"),
  });
  // Plate VII shows two gate outputs exactly as the recorder stored them, cut only where marked
  const bug = demo.scenarios.find((c) => c.id === "bug"), gates = (bug?.steps ?? []).filter((x) => x.verdict);
  if (gates.length < 2) throw new Error('tools/docs/scenarios.json has no case "bug" with two gate steps: the guide shows them in Plate VII');
  /** @param {string} o */
  const cut = (o) => { const ls = o.split("\n"), f = ls.filter((l) => /^\s+failed:/.test(l)); return f.length <= 1 ? o : [...ls.slice(0, ls.indexOf(f[0]) + 1), `  … ${f.length - 1} more failed line(s) like it`, ...ls.slice(ls.indexOf(f[f.length - 1]) + 1)].join("\n"); };
  const narrow = (/** @type {string} */ o) => o.split("\n").map((l) => (l.length > 92 ? `${l.slice(0, 90)} …` : l)).join("\n");
  const verdictSample = gates.slice(0, 2).map((x) => `$ ${x.cmd}\n${narrow(cut(x.out))}`).join("\n\n");
  const listDir = (/** @type {string} */ d, /** @type {string} */ suffix) => readdirSync(join(REPO, d)).filter((f) => f.endsWith(suffix)).sort();
  const packaging = { copilotAgents: listDir(".github/agents", ".agent.md"), prompts: listDir(".github/prompts", ".prompt.md"), roleAgents: listDir("agents", ".md").map((f) => f.replace(/^test-/, "").replace(/\.md$/, "")) };
  out["docs/guide.html"] = page({
    version, stepTitles, verdictSample, packaging, help: help.stdout.replace(/\r\n/g, "\n"), kinds, items: pack.items.length,
    references: readdirSync(join(SKILL, "references")).length,
    css: read(REPO, "tools", "docs", "page.css"), js: read(REPO, "tools", "docs", "page.js"),
    drawings: { flow: flowSvg(), grid: gridSvg(SCOPES, DEPTHS), loop: loopSvg(stations), zero: zeroSvg(SCOPES, DEPTHS) },
  });
  /** @param {string} name @param {string} markup */
  const file = (name, markup) => {
    const box = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(markup);
    if (!box) throw new Error(`${name}: no viewBox`);
    out[`docs/assets/${name}.svg`] = standalone(markup, Number(box[1]), Number(box[2]));
  };
  file("mark", markSvg(true));
  file("banner", bannerSvg(version));
  file("social-preview", socialSvg(version));
  file("who-decides", flowSvg(true));
  file("grid", gridSvg(SCOPES, DEPTHS, true));
  file("loop", loopSvg(stations, true));
  file("day-one", zeroSvg(SCOPES, DEPTHS, true));
  file("verdicts", stampsSvg(true));
  file("icons", iconsSvg(true));
  for (const name of Object.keys(ICONS)) out[`docs/assets/icons/${name}.svg`] = iconFile(name);

  // the maps: a drawing for Markdown, a block to paste into a page, one page that walks them all, and the README's section
  const maps = loadMaps(REPO);
  const mapCss = read(REPO, "tools", "docs", "map.css");
  const walker = read(REPO, "tools", "docs", "map-walk.mjs").replace(/^export /gm, "").replace(/^\/\/ @ts-check\n/, "");
  const mapJs = read(REPO, "tools", "docs", "map-ui.js").replace("/*WALK*/", walker.trim());
  for (const m of maps) {
    const d = mapSvg(m, true);
    out[`docs/assets/maps/${m.name}.svg`] = standalone(d.markup, d.w, d.h);
    out[`docs/blocks/${m.name}.html`] = mapFragment(m, mapCss, mapJs);
  }
  out["docs/maps.html"] = mapsPage({ version, maps, css: read(REPO, "tools", "docs", "page.css") + "\n" + mapCss, js: read(REPO, "tools", "docs", "page.js") + "\n" + mapJs });
  const readme = read(REPO, "README.md"), a = readme.indexOf("<!-- maps:start -->"), b = readme.indexOf("<!-- maps:end -->");
  if (a < 0 || b < a) throw new Error("README.md has lost its <!-- maps:start --> and <!-- maps:end --> markers");
  out["README.md"] = readme.slice(0, a) + "<!-- maps:start -->\n<!-- Generated by npm run docs from maps/*.json. Edit the maps, not this section. -->\n" + readmeSection(maps) + readme.slice(b);
  return out;
}

/** The folders whose every file is generated from a map. R-16. */
const MAP_OUTPUT = ["docs/assets/maps", "docs/blocks"];
/**
 * Files in the folders generated from the maps that the build did not produce: a drawing or block left behind by a
 * renamed or deleted map. R-16. @param {Record<string, string>} files @param {string} [root] @returns {string[]}
 */
export function leftovers(files, root = REPO) {
  return MAP_OUTPUT.flatMap((d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).map((f) => `${d}/${f}`) : [])).filter((rel) => !(rel in files)).sort();
}

// compare real paths: a clone under a symlinked folder must still run
const isMain = (() => { try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  const unknown = process.argv.slice(2).filter((a) => a !== "--check");
  if (unknown.length) { process.stderr.write(`unknown option ${unknown[0]}. Usage: node tools/build-docs.mjs [--check]\n`); process.exit(3); }
  /** @type {Record<string, string>} */
  let files;
  // a named refusal, never a stack trace: a map label that does not fit, a lost README marker (R-17 item 1)
  try { files = build(); } catch (e) { process.stderr.write(`npm run docs could not build: ${/** @type {Error} */ (e).message}\n`); process.exit(1); }
  const left = leftovers(files);
  if (process.argv.includes("--check")) {
    const stale = Object.entries(files).filter(([rel, text]) => !existsSync(join(REPO, rel)) || read(REPO, rel) !== text).map(([rel]) => rel);
    if (stale.length || left.length) {
      process.stderr.write([stale.length ? `stale, run \`npm run docs\`:\n  ${stale.join("\n  ")}` : "", left.length ? `no map makes these any more; \`npm run docs\` removes them:\n  ${left.join("\n  ")}` : ""].filter(Boolean).join("\n") + "\n");
      process.exit(1);
    }
    process.stdout.write(`${Object.keys(files).length} generated files are up to date.\n`);
  } else {
    for (const [rel, text] of Object.entries(files)) { mkdirSync(dirname(join(REPO, rel)), { recursive: true }); writeFileSync(join(REPO, rel), text); }
    for (const rel of left) rmSync(join(REPO, rel));
    process.stdout.write(`wrote ${Object.keys(files).length} files under docs/${left.length ? `, removed ${left.join(", ")}` : ""}\n`);
  }
}
