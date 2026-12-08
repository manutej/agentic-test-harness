#!/usr/bin/env node
// @ts-check
/**
 * Maps: every key skill, workflow and pipeline has a diagram, and the diagram is kept true.
 *
 *   node tools/maps.mjs check                       every law below, for every map; exit 1 names what is wrong
 *   node tools/maps.mjs list                        the maps, and what each one covers
 *   node tools/maps.mjs confirm <name> --by <who>   "I re-read this map against its source": stamp the digest
 *   node tools/maps.mjs draw [--out <folder>]      an SVG per map (default docs/assets/maps), for another repository
 *   node tools/maps.mjs touched [--staged | --base <rev>] [--summary]   the maps a change touches
 *
 * A map is data: maps/<name>.json (steps, lines, the condition on each line, a few walks). The drawings are
 * generated from it by `npm run docs`. Each map names the text it describes (`covers`) and carries a digest of
 * that text. When the text changes, the digest no longer matches and `check` fails until somebody re-reads the
 * map and either edits it or confirms it. The laws are MP1 to MP9 in docs/ONTOLOGY.md.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { walkMap } from "./docs/map-walk.mjs";

/** @typedef {import("./docs/map-walk.mjs").FlowMap} FlowMap */

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/**
 * What another repository copies to use the protocol (R-10). `protocol`: check, confirm, touched and both hooks; no
 * package and nothing from the harness. `drawing`: also `node tools/maps.mjs draw`. A test copies exactly these into
 * a fresh repository and commits through the hooks; MAPS.md and maps.html name them.
 */
export const PORTABLE = {
  protocol: ["tools/maps.mjs", "tools/docs/map-walk.mjs", "tools/hooks/"],
  drawing: ["tools/docs/map-draw.mjs", "tools/docs/draw.mjs", "tools/docs/wordmark.mjs"],
};
export const WHO = ["agent", "person", "tools", "cli", "ci"];
export const KINDS = ["skill", "workflow", "pipeline"];
/** MP1: words a reader takes for "always". Only the exact word `always` means it; these are refused, so MP3 and MP4 cannot be dodged by spelling. */
const ALWAYS_LIKE = ["always", "otherwise", "else", "true", "default", "any", "anyway", "unconditional", "unconditionally"];
/** @param {unknown} s */
const blank = (s) => typeof s !== "string" || s.trim() === "";

/** Every map file, read: the map, or why it could not be read. @param {string} root @returns {{ file: string, map?: FlowMap, error?: string }[]} */
function readMaps(root) {
  const dir = join(root, "maps");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json").sort().map((f) => {
    try {
      const map = JSON.parse(readFileSync(join(dir, f), "utf8"));
      return map && typeof map === "object" && !Array.isArray(map) ? { file: f, map } : { file: f, error: `maps/${f} is not a JSON object` };
    } catch (e) { return { file: f, error: `maps/${f} is not valid JSON: ${/** @type {Error} */ (e).message}` }; }
  });
}

/** Every map. Throws a named error, never a bare parse error, when one cannot be read. @param {string} root @returns {FlowMap[]} */
export function loadMaps(root = REPO) {
  return readMaps(root).map((r) => { if (!r.map) throw new Error(`MP1 ${r.error}`); return r.map; });
}

/** HTML elements that never have a closing tag. */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

/**
 * MP8 (R-1, VB-1): which lines of a Markdown text can be headings. The rule errs late: a line is a heading only when
 * Markdown would surely render it as one outside any block. So no line counts that is inside
 *   1. a fenced code block (\`\`\` or ~~~, closed by the same character at least as long, CommonMark);
 *   2. an HTML comment, `<?...?>`, `<!X...>` or `<![CDATA[...]]>`;
 *   3. a raw `<pre>`, `<script>`, `<style>` or `<textarea>`, up to its closing tag;
 *   4. an HTML block: a line that starts with a tag opens one, and it runs to the next blank line (CommonMark 6 and 7);
 *   5. an HTML element that was opened and not yet closed (`<details>`, `<div>` ...), even across blank lines, where
 *      Markdown may render a heading, but inside the element. Tags inside code spans do not count;
 *   6. front matter at the top of the file.
 * Anything unclosed runs to the end. Every doubt makes the section longer, which only makes a map go stale more often.
 * @param {string[]} lines @returns {boolean[]}
 */
function headingLines(lines) {
  /** @type {boolean[]} */
  const can = [];
  /** @type {{ ch: string, n: number } | null} */
  let fence = null;
  /** @type {string | null} the text that ends the construct we are in (a comment, a raw element, <?, <!, CDATA) */
  let until = null;
  let block = false; // inside an HTML block that ends at a blank line
  /** @type {Map<string, number>} elements open across lines */
  const open = new Map();
  const inside = () => [...open.values()].some((n) => n > 0);
  /** count the tags of a line that is not raw text; returns the end marker of a construct left open, if any @param {string} line */
  const tags = (line) => {
    let rest = line.replace(/(`+)[^`]*?\1/g, ""); // code spans are text
    for (;;) {
      const m = /<!--|<\?|<!\[CDATA\[|<![A-Za-z]|<(\/?)([A-Za-z][A-Za-z0-9-]*)(?=[\s/>]|$)/.exec(rest);
      if (!m) return null;
      const after = rest.slice(m.index + m[0].length);
      const ender = m[0] === "<!--" ? "-->" : m[0] === "<?" ? "?>" : m[0] === "<![CDATA[" ? "]]>" : m[0].startsWith("<!") ? ">" : null;
      if (ender) {
        const k = after.indexOf(ender);
        if (k < 0) return ender;
        rest = after.slice(k + ender.length);
        continue;
      }
      const name = m[2].toLowerCase();
      const gt = after.indexOf(">");
      const selfClosing = gt >= 0 && after[gt - 1] === "/";
      if (m[1] === "/") open.set(name, Math.max(0, (open.get(name) ?? 0) - 1));
      else if (!VOID.has(name) && !selfClosing) {
        if (["pre", "script", "style", "textarea"].includes(name)) {
          const close = after.toLowerCase().indexOf(`</${name}`);
          if (close < 0) return `</${name}`;
          rest = after.slice(close + name.length + 2);
          continue;
        }
        open.set(name, (open.get(name) ?? 0) + 1);
      }
      rest = gt >= 0 ? after.slice(gt + 1) : after;
    }
  };
  let i = 0;
  // 6. front matter: a first line of --- up to the next --- or ...
  if (lines[0] === "---") {
    const close = lines.findIndex((l, k) => k > 0 && (l === "---" || l === "..."));
    const last = close < 0 ? lines.length - 1 : close;
    for (; i <= last; i++) can.push(false);
  }
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1][0] === fence.ch && close[1].length >= fence.n) fence = null;
      can.push(false);
      continue;
    }
    if (until) {
      const k = line.toLowerCase().indexOf(until);
      can.push(false);
      if (k >= 0) until = tags(line.slice(k + until.length));
      continue;
    }
    if (block && line.trim() === "") block = false;
    const fenceOpen = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fenceOpen && !(fenceOpen[1][0] === "`" && fenceOpen[2].includes("`"))) { fence = { ch: fenceOpen[1][0], n: fenceOpen[1].length }; can.push(false); continue; }
    const wasInside = block || inside();
    // 4. an HTML block that ends at a blank line starts here; comments, <?, <!, CDATA and raw elements end at their marker (2, 3)
    if (/^ {0,3}<\/?[A-Za-z]/.test(line) && !/^ {0,3}<(pre|script|style|textarea)(?=[\s>]|$)/i.test(line)) block = true;
    can.push(!wasInside && !block);
    until = tags(line);
  }
  return can;
}

/**
 * One section of a Markdown text: from its heading line to the next real heading of the same or a higher level.
 * The heading must occur exactly once outside code blocks and comments. MP8. Also used by the docs build, so the two
 * cannot read the same section differently.
 * @param {string} text @param {string} heading the whole heading line, such as "## The loop" @param {string} [where] names the file in a refusal
 */
export function sectionOf(text, heading, where = "the text") {
  const h = /^(#{1,6}) \S/.exec(heading);
  if (!h) throw new Error(`the section "${heading}" in ${where} is not a Markdown heading line (one to six # and a space)`);
  const lines = text.replace(/\r\n/g, "\n").split("\n"), can = headingLines(lines);
  const at = lines.flatMap((l, i) => (can[i] && l === heading ? [i] : []));
  if (at.length === 0) throw new Error(`${where} has no heading "${heading}"`);
  if (at.length > 1) throw new Error(`${where} has the heading "${heading}" ${at.length} times: make it unique, so the section watched is not a guess`);
  const depth = h[1].length;
  let end = lines.length;
  for (let i = at[0] + 1; i < lines.length; i++) { const m = /^(#{1,6}) /.exec(lines[i]); if (can[i] && m && m[1].length <= depth) { end = i; break; } }
  return lines.slice(at[0], end).join("\n");
}

/** The text a map says it describes: whole files, or one section of a Markdown file. MP8. @param {FlowMap} map @param {string} root */
export function coveredText(map, root = REPO) {
  return map.covers.map((c) => {
    const f = join(root, c.file);
    if (!existsSync(f)) throw new Error(`${map.name}: covers ${c.file}, which does not exist`);
    const text = readFileSync(f, "utf8").replace(/\r\n/g, "\n");
    if (!c.section) return text;
    try { return sectionOf(text, c.section, c.file); } catch (e) { throw new Error(`${map.name}: ${/** @type {Error} */ (e).message}`); }
  }).join("\n\u0000\n");
}
/** @param {FlowMap} map @param {string} [root] */
export const digestOf = (map, root = REPO) => createHash("sha256").update(coveredText(map, root)).digest("hex").slice(0, 16);

/**
 * The laws of one map that need nothing but the map. MP1 to MP7.
 * @param {FlowMap} m
 * @returns {string[]} problems, each starting with the law it breaks
 */
export function mapProblems(m) {
  /** @type {string[]} */
  const p = [];
  // MP1 the shape first, so that nothing below meets a missing list (R-17)
  for (const k of /** @type {const} */ (["nodes", "edges", "walks"])) if (!Array.isArray(m[k])) p.push(`MP1 ${k} must be a list`);
  if (!Array.isArray(m.covers)) p.push("MP1 covers must be a list of { file, section? }");
  else if (m.covers.length === 0) p.push("MP1 covers is empty: name the text this map describes, or the map watches nothing");
  else for (const c of m.covers) {
    if (!c || typeof c.file !== "string" || c.file.trim() === "" || (c.section !== undefined && typeof c.section !== "string")) p.push("MP1 covers: each entry names a file, and may name one section");
    else {
      // VB-7: a path inside the repository, read the way the file system would read it
      const f = posix.normalize(c.file.replace(/\\/g, "/"));
      if (f.startsWith("/") || /^[A-Za-z]:/.test(f) || f === ".." || f.startsWith("../")) p.push(`MP1 covers ${c.file}: name a file inside the repository, relative to its top`);
      else if (/^maps\//.test(f)) p.push(`MP1 covers ${c.file}: a map may not watch the maps, whose digests it would change by being confirmed`);
    }
  }
  if (Array.isArray(m.nodes) && m.nodes.some((n) => !n || typeof n !== "object")) p.push("MP1 every step is an object");
  if (Array.isArray(m.edges) && m.edges.some((e) => !e || typeof e !== "object")) p.push("MP1 every line is an object");
  if (Array.isArray(m.walks) && m.walks.some((w) => !w || typeof w !== "object" || !Array.isArray(w.takes))) p.push("MP1 every walk is an object with a list of takes");
  if (p.length) return p;
  const names = m.nodes.map((n) => n.name), has = new Set(names);
  // MP1 well formed
  if (m.format !== "ath-map/v1") p.push(`MP1 format is ${m.format}, not ath-map/v1`);
  if (!/^[a-z][a-z0-9-]*$/.test(m.name ?? "")) p.push("MP1 name must be lowercase letters, digits and hyphens");
  if (blank(m.title)) p.push("MP1 the map has no title");
  if (blank(m.question)) p.push("MP1 the map has no question: say what a reader asks of it");
  if (!KINDS.includes(m.kind)) p.push(`MP1 kind is ${m.kind}; use ${KINDS.join(", ")}`);
  if (has.size !== names.length) p.push("MP1 two steps share a name");
  if (!has.has(m.start)) p.push(`MP1 start "${m.start}" is not a step`);
  for (const n of m.nodes) {
    if (/^end$/i.test(String(n.name).trim())) p.push(`MP1 a step is named ${n.name}: END is where a run stops, so no step may take that name`);
    if (blank(n.label)) p.push(`MP1 step ${n.name} has no label`);
    // VB-7: the marks the laws read are true or false, never a word that happens to be truthy
    for (const k of /** @type {const} */ (["gate", "effect", "repeatable"])) if (n[k] !== undefined && typeof n[k] !== "boolean") p.push(`MP1 step ${n.name}: ${k} must be true or false`);
    if (n.gate) {
      const whens = m.edges.filter((e) => e.from === n.name).map((e) => e.when);
      if (!Array.isArray(n.passes) || n.passes.length === 0) p.push(`MP1 step ${n.name} is a gate and names no passing condition: list in "passes" the lines that let the run through`);
      else {
        for (const w of n.passes) if (!whens.includes(w)) p.push(`MP1 step ${n.name} passes on "${w}", which is not one of its lines`);
        // VB-6: a gate refuses on some line, or it is not a gate and MP6 would hold for nothing
        if (n.passes.includes("always")) p.push(`MP1 step ${n.name} is a gate that passes on always: it never refuses. Name the lines that let the run through, or do not mark it a gate`);
        else if (whens.length > 0 && whens.every((w) => (n.passes ?? []).includes(w))) p.push(`MP1 step ${n.name} is a gate that passes on every line: it never refuses. Name the lines that let the run through, or do not mark it a gate`);
      }
    }
    if (!WHO.includes(n.who)) p.push(`MP1 step ${n.name}: who is ${n.who}; use ${WHO.join(", ")}`);
    if (typeof n.does !== "string" || n.does.trim() === "" || n.does.length > 132) p.push(`MP1 step ${n.name}: say what it does in at most 132 characters`);
  }
  for (const e of m.edges) {
    if (!has.has(e.from)) p.push(`MP1 a line leaves "${e.from}", which is not a step`);
    if (e.to !== "END" && !has.has(e.to)) p.push(`MP1 a line goes to "${e.to}", which is not a step`);
    if (blank(e.when)) p.push(`MP1 the line ${e.from} to ${e.to} has no condition`);
    // VB-5: a condition is one lowercase word, so punctuation or a look-alike letter cannot stand in for always
    else if (typeof e.when !== "string" || !/^[a-z][a-z0-9_]*$/.test(e.when)) p.push(`MP1 the line ${e.from} to ${e.to} is marked "${String(e.when)}": a condition is one lowercase word (letters a-z, digits, _), such as approved or report_exists`);
    else if (e.when !== "always" && ALWAYS_LIKE.includes(e.when.trim().toLowerCase())) p.push(`MP1 the line ${e.from} to ${e.to} is marked "${e.when}": write always for a line that is always taken, or name a condition that can turn false`);
    if (e.to === "END" && !e.stop) p.push(`MP1 the line ${e.from} to END (${e.when}) names no stop reason`);
  }
  if (p.length) return p;
  /** @param {string} n */
  const out = (n) => m.edges.filter((e) => e.from === n);
  // MP2 every step can be reached, and every step can reach END
  /** @param {string} from @param {(e: import("./docs/map-walk.mjs").MapEdge) => boolean} [use] */
  const reach = (from, use = () => true) => { const seen = new Set([from]), q = [from]; while (q.length) { const c = /** @type {string} */ (q.pop()); for (const e of out(c)) if (use(e) && !seen.has(e.to)) { seen.add(e.to); q.push(e.to); } } return seen; };
  const fromStart = reach(m.start);
  for (const n of names) {
    if (!fromStart.has(n)) p.push(`MP2 step ${n} is never reached`);
    if (!reach(n).has("END")) p.push(`MP2 from step ${n} the run can never end`);
  }
  // MP3 the first line that holds wins: `always` comes last and alone, and no condition is listed twice
  for (const n of names) {
    const o = out(n), whens = o.map((e) => e.when);
    if (new Set(whens).size !== whens.length) p.push(`MP3 step ${n} lists a condition twice`);
    const a = whens.indexOf("always");
    if (a >= 0 && a !== whens.length - 1) p.push(`MP3 step ${n}: the line marked always is not last, so the lines after it can never be taken`);
  }
  // MP4 every way back carries a condition that can turn false: no loop made of `always` lines alone
  for (const n of names) if ([...reach(n, (e) => e.when === "always")].some((x) => out(x).some((e) => e.when === "always" && e.to === n))) p.push(`MP4 step ${n} is on a way back made only of lines marked always: give one of them a condition that can turn false`);
  // MP5 a person may not answer: the line for "waiting" reaches END without coming back to the same step
  for (const n of m.nodes) {
    if (n.who !== "person") continue;
    const w = out(n.name).find((e) => e.when === "waiting");
    if (!w) p.push(`MP5 step ${n.name} asks a person and has no line for "waiting" (nobody answered)`);
    else if (w.to !== "END" && (w.to === n.name || !reach(w.to, (e) => e.to !== n.name).has("END"))) p.push(`MP5 step ${n.name}: the line for "waiting" comes back to ${n.name} before the run can end, so the run would wait for ever`);
  }
  // MP6 nothing with a side effect before a gate lets the run through, and no side effect twice unless it is safe to repeat.
  // "Through" means along one of the gate's `passes` lines; a refusing line out of a gate leaves the run ungated. A map
  // with no gate at all leaves every step ungated.
  /** @type {Map<string, Set<string>>} */
  const passes = new Map(m.nodes.filter((n) => n.gate).map((n) => [n.name, new Set(n.passes ?? [])]));
  /** @type {Set<string>} */
  const ungated = new Set([m.start]);
  for (const q = [m.start]; q.length;) { const c = /** @type {string} */ (q.pop()); for (const e of out(c)) if (e.to !== "END" && !passes.get(c)?.has(e.when) && !ungated.has(e.to)) { ungated.add(e.to); q.push(e.to); } }
  for (const n of m.nodes) {
    if (!n.effect) continue;
    if (ungated.has(n.name)) p.push(`MP6 step ${n.name} has a side effect and can be reached without passing a gate`);
    if (!n.repeatable && out(n.name).some((e) => e.to !== "END" && reach(e.to).has(n.name))) p.push(`MP6 step ${n.name} has a side effect and can run twice; mark it repeatable only if that is safe`);
  }
  // MP7 the walks: each ends where it says, and between them they take every line
  const taken = new Set();
  if (!m.walks?.length) p.push("MP7 the map has no walk");
  for (const w of m.walks ?? []) {
    const r = walkMap(m, w.takes);
    if (r.problem) p.push(`MP7 walk "${w.name}": ${r.problem}`);
    else if (r.reason !== w.ends) p.push(`MP7 walk "${w.name}" ends ${r.reason}, not ${w.ends}`);
    for (const f of r.frames) if (f.kind === "edge") taken.add(f.edge);
  }
  m.edges.forEach((e, i) => { if (!taken.has(i)) p.push(`MP7 no walk takes the line ${e.from} to ${e.to} (${e.when})`); });
  return p;
}

/** @param {string} pattern a path with * inside one segment */
const glob = (pattern) => new RegExp("^" + pattern.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$");

/**
 * MP9, touched (VB-2): the paths a Git command lists, as written. With -z Git neither quotes nor escapes a path
 * (core.quotePath would print "d\303\251ploy.yml" in quotes), so a name with a non-ASCII letter, a tab or a quote is
 * read as itself. Throws when Git fails.
 * @param {string} root @param {string[]} args a Git command that lists paths (ls-files, diff --name-only)
 * @returns {string[]}
 */
export function gitPaths(root, args) {
  const r = spawnSync("git", [...args, "-z"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error((r.stderr || r.error?.message || "").trim().split("\n")[0]);
  return r.stdout.split("\0").filter(Boolean);
}

/** Every tracked file, relative, with forward slashes. Throws when Git cannot list them: MP9 is not checked against nothing. @param {string} root */
function tracked(root) {
  try { return gitPaths(root, ["ls-files", "--cached", "--others", "--exclude-standard"]); } catch (e) { throw new Error(`could not list the files of ${root} with Git (${/** @type {Error} */ (e).message}). MP9 needs a Git repository`); }
}

/**
 * Every problem in the repository's maps. MP1 to MP9.
 * @param {string} [root]
 * @returns {string[]}
 */
export function problems(root = REPO) {
  /** @type {string[]} */
  const p = [];
  /** @type {FlowMap[]} */
  const maps = [];
  for (const r of readMaps(root)) { if (r.map) maps.push(r.map); else p.push(`MP1 ${r.error}`); }
  for (const m of maps) {
    for (const x of mapProblems(m)) p.push(`${m.name}: ${x}`);
    try {
      const d = digestOf(m, root);
      if (m.seen?.digest !== d) p.push(`${m.name}: MP8 ${m.covers.map((c) => c.file).join(", ")} changed since this map was last confirmed. Re-read maps/${m.name}.json against it, edit the map if a step or a line changed, then run: node tools/maps.mjs confirm ${m.name} --by "<your name>"`);
      if (!m.seen?.by) p.push(`${m.name}: MP8 nobody is named as having confirmed this map`);
    } catch (e) { p.push(`MP8 ${/** @type {Error} */ (e).message}`); }
  }
  /** @type {{ key: string[], exempt: { file: string, reason: string }[] }} */
  let index;
  const at = join(root, "maps", "index.json");
  if (!existsSync(at)) return [...p, "MP9 maps/index.json is missing: it lists the key file patterns and the exemptions (format in docs/MAPS.md)"];
  try { index = JSON.parse(readFileSync(at, "utf8")); } catch (e) { return [...p, `MP9 maps/index.json is not valid JSON: ${/** @type {Error} */ (e).message}`]; }
  if (!index || !Array.isArray(index.key) || !index.key.every((k) => typeof k === "string") || !Array.isArray(index.exempt) || !index.exempt.every((x) => x && typeof x.file === "string")) return [...p, 'MP9 maps/index.json must hold "key": a list of patterns, and "exempt": a list of { file, reason }'];
  // MP9 every key file has a map, or a reason not to
  const covered = new Set(maps.flatMap((m) => (Array.isArray(m.covers) ? m.covers.map((c) => c?.file) : [])));
  /** @type {string[]} */
  let files;
  try { files = tracked(root); } catch (e) { return [...p, `MP9 ${/** @type {Error} */ (e).message}`]; }
  const all = new Set(files);
  for (const ex of index.exempt) {
    if (typeof ex.reason !== "string" || ex.reason.trim().length < 12) p.push(`MP9 ${ex.file} is exempt without a reason`);
    if (covered.has(ex.file)) p.push(`MP9 ${ex.file} is both covered by a map and exempt`);
    if (!all.has(ex.file)) p.push(`MP9 ${ex.file} is exempt but does not exist: remove the exemption`);
    else if (!index.key.some((k) => glob(k).test(ex.file))) p.push(`MP9 ${ex.file} is exempt but matches no key pattern: only a key file needs an exemption`);
  }
  const exempt = new Set(index.exempt.map((e) => e.file));
  for (const k of index.key) for (const f of files.filter((x) => glob(k).test(x))) if (!covered.has(f) && !exempt.has(f)) p.push(`MP9 ${f} is a key file (${k}) with no map. Add maps/<name>.json that covers it, or exempt it in maps/index.json with a reason.`);
  return p;
}

/** The maps a set of changed files touches: a covered file, or the map itself. @param {string[]} changed @param {string} [root] */
export function touched(changed, root = REPO) {
  const set = new Set(changed.map((f) => f.replace(/\\/g, "/")));
  return loadMaps(root).filter((m) => set.has(`maps/${m.name}.json`) || m.covers.some((c) => set.has(c.file)));
}

/**
 * What a change to maps/index.json does, for a reviewer: exemptions added (with the reason) and removed, key patterns
 * added and removed. R-4: an exemption added in the same change as a new key file would otherwise pass unseen.
 * @param {any} before the old index, or null when there was none @param {any} after
 * @returns {string[]}
 */
export function indexChanges(before, after) {
  /** @param {any} x @returns {{ key: string[], exempt: { file: string, reason: string }[] }} */
  const norm = (x) => ({ key: Array.isArray(x?.key) ? x.key : [], exempt: Array.isArray(x?.exempt) ? x.exempt : [] });
  const b = norm(before), a = norm(after);
  const was = new Map(b.exempt.map((e) => [e.file, e.reason])), now = new Map(a.exempt.map((e) => [e.file, e.reason]));
  return [
    ...a.exempt.filter((e) => was.get(e.file) !== e.reason).map((e) => `${was.has(e.file) ? "Exempt for a new reason" : "Exempt from now on"}: \`${e.file}\`, because: ${e.reason}`),
    ...b.exempt.filter((e) => !now.has(e.file)).map((e) => `No longer exempt: \`${e.file}\``),
    ...a.key.filter((k) => !b.key.includes(k)).map((k) => `New key pattern: \`${k}\``),
    ...b.key.filter((k) => !a.key.includes(k)).map((k) => `Key pattern removed: \`${k}\``),
  ];
}

const isMain = (() => { try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  try { main(); } catch (e) { process.stderr.write(`${/** @type {Error} */ (e).message}\n`); process.exit(3); }
}
function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  /** @param {string} flag */
  const value = (flag) => { const i = rest.indexOf(flag); return i >= 0 ? rest[i + 1] : undefined; };
  /** @param {string} s @returns {never} */
  const refuse = (s) => { process.stderr.write(s + "\n"); process.exit(3); };
  if (cmd === "check") {
    const p = problems();
    if (p.length) { process.stderr.write(`${p.length} problem(s) in the maps:\n  ${p.join("\n  ")}\n`); process.exit(1); }
    process.stdout.write(`${loadMaps().length} maps hold: every law, every source unchanged since it was confirmed, every key file covered.\n`);
  } else if (cmd === "list") {
    for (const m of loadMaps()) process.stdout.write(`${m.name.padEnd(18)} ${m.kind.padEnd(9)} ${m.covers.map((c) => c.file + (c.section ? ` (${c.section})` : "")).join(", ")}\n`);
  } else if (cmd === "confirm") {
    const name = rest[0], by = value("--by");
    const m = loadMaps().find((x) => x.name === name);
    if (!m) refuse(`no map named ${name}. Run: node tools/maps.mjs list`);
    else if (!by) refuse('say who re-read the map: --by "<your name>"');
    else {
      const own = mapProblems(m);
      if (own.length) refuse(`fix the map first:\n  ${own.join("\n  ")}`);
      m.seen = { digest: digestOf(m), by };
      writeFileSync(join(REPO, "maps", `${m.name}.json`), JSON.stringify(m, null, 2) + "\n");
      process.stdout.write(`${m.name}: confirmed by ${by} against ${m.seen.digest}. Now redraw: npm run docs in agentic-test-harness, or node tools/maps.mjs draw elsewhere\n`);
    }
  } else if (cmd === "draw") {
    // the drawing alone, for a repository that has only the PORTABLE files; this repository draws with npm run docs
    const outDir = resolve(REPO, value("--out") ?? join("docs", "assets", "maps"));
    const maps = loadMaps();
    const bad = maps.flatMap((m) => mapProblems(m).map((x) => `${m.name}: ${x}`));
    if (bad.length) refuse(`fix the maps first:\n  ${bad.join("\n  ")}`);
    return import("./docs/map-draw.mjs").then(async ({ mapSvg }) => {
      const { standalone } = await import("./docs/draw.mjs");
      mkdirSync(outDir, { recursive: true });
      for (const m of maps) { const d = mapSvg(m, true); writeFileSync(join(outDir, `${m.name}.svg`), standalone(d.markup, d.w, d.h)); }
      process.stdout.write(`drew ${maps.length} map(s) into ${outDir}\n`);
    }).catch((e) => { process.stderr.write(`${e.message}\n`); process.exit(3); });
  } else if (cmd === "touched") {
    // R-4: when the change cannot be computed, say so; never report "touches no map" for a change nobody looked at
    const staged = rest.includes("--staged"), base = value("--base");
    /** @param {string} why @returns {never} */
    const unknown = (why) => {
      process.stdout.write(rest.includes("--summary") ? `## Maps\n\nCould not tell which maps this change touches: ${why}. Read the changed files under \`maps/\` and the files the maps cover by hand.\n` : `could not tell which maps this change touches: ${why}\n`);
      process.exit(1);
    };
    if (!staged && base !== undefined && (base.trim() === "" || /^0+$/.test(base.trim()))) unknown(base.trim() === "" ? "no base commit was given (the event had none)" : `the base commit is ${base.trim()}, all zeros (the first push of a branch)`);
    const from = staged ? "HEAD" : base ?? "HEAD~1";
    if (!staged && spawnSync("git", ["cat-file", "-e", `${from}^{commit}`], { cwd: REPO }).status !== 0) unknown(`the base commit ${from} is not in this clone (not fetched, or rewritten by a force push)`);
    /** @type {string[]} */
    let changed = [];
    try { changed = gitPaths(REPO, staged ? ["diff", "--cached", "--name-only"] : ["diff", "--name-only", from, "HEAD"]); } catch (e) { unknown(`git diff against ${from} failed: ${/** @type {Error} */ (e).message}`); }
    const maps = touched(changed);
    /** @type {string[]} */
    let idx = [];
    if (changed.includes("maps/index.json")) {
      /** @param {string} spec */
      const show = (spec) => { const x = spawnSync("git", ["show", spec], { cwd: REPO, encoding: "utf8" }); try { return x.status === 0 ? JSON.parse(x.stdout) : null; } catch { return null; } };
      idx = indexChanges(show(`${from}:maps/index.json`), show(staged ? ":maps/index.json" : "HEAD:maps/index.json"));
    }
    if (rest.includes("--summary")) {
      const raw = process.env.GITHUB_REPOSITORY && process.env.GITHUB_SHA ? `https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY}/${process.env.GITHUB_SHA}/` : "";
      process.stdout.write(maps.length ? `## Maps this change touches\n\n${maps.map((m) => `### ${m.title}\n\n\`maps/${m.name}.json\` · ${m.kind} · confirmed by ${m.seen.by}\n\n![${m.title}](${raw}docs/assets/maps/${m.name}.svg)\n`).join("\n")}` : "## Maps\n\nThis change touches no mapped skill, workflow or pipeline.\n");
      if (idx.length) process.stdout.write(`\n### Changes to what must have a map (\`maps/index.json\`)\n\n${idx.map((x) => `- ${x}`).join("\n")}\n`);
    } else process.stdout.write(maps.map((m) => m.name).join(", ") + (maps.length ? "\n" : ""));
  } else refuse("Usage: node tools/maps.mjs check | list | confirm <name> --by <who> | draw [--out <folder>] | touched [--staged | --base <rev>] [--summary]");
}
