// @ts-check
/**
 * Packs: how work done once is found and reused by the next person.
 * A pack is a folder with a pack.json index and one small file per item (a claim pattern, a metamorphic relation,
 * a mutant operator, a review rubric, a lesson ...). Packs are plain files, so they travel by copy, git or pull request.
 * Laws: PK1 an item listed in pack.json has a file · PK2 item ids are unique in a pack · PK3 search is deterministic ·
 *       PK4 capture never overwrites an existing item · PK5 every capture updates the pack index (no orphan knowledge).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { PACK_KINDS, isOneOf } from "./taxonomy.mjs";

/**
 * @typedef {Object} PackItem
 * @property {string} id
 * @property {string} kind
 * @property {string} title
 * @property {string} summary
 * @property {string[]} tags
 * @property {string} file      path inside the pack
 * @property {string} [status]  active | deprecated
 * @property {string} [reviewed] YYYY-MM-DD: when someone last confirmed it is still right
 * @property {string} [origin]  where it came from: repo, story, ledger record
 * @property {string} [by]
 */
/**
 * @typedef {Object} Pack
 * @property {"ath-pack/v1"} format
 * @property {string} name
 * @property {string} version
 * @property {string} description
 * @property {PackItem[]} items
 * @property {string} dir       absolute path it was loaded from
 */
/** @typedef {PackItem & { ref: string, pack: string, version: string, path: string }} FoundItem */

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * @param {unknown} doc
 * @param {string} dir
 * @returns {string[]} problems; empty means the pack is well formed
 */
export function validatePack(doc, dir) {
  /** @type {string[]} */
  const out = [];
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) return ["pack.json must be a JSON object"];
  const p = /** @type {Record<string, unknown>} */ (doc);
  if (p.format !== "ath-pack/v1") out.push('format must be "ath-pack/v1"');
  if (!(typeof p.name === "string" && NAME.test(p.name))) out.push("name must be lowercase letters, digits and hyphens");
  if (!(typeof p.version === "string" && /^\d+\.\d+\.\d+$/.test(p.version))) out.push("version must be MAJOR.MINOR.PATCH");
  if (typeof p.description !== "string") out.push("description is required");
  if (!Array.isArray(p.items)) return [...out, "items must be a list"];
  const seen = new Set();
  p.items.forEach((it, i) => {
    if (it === null || typeof it !== "object") { out.push(`items[${i}] must be an object`); return; }
    const id = typeof it.id === "string" ? it.id : "";
    if (!NAME.test(id)) out.push(`items[${i}].id must be lowercase letters, digits and hyphens`);
    if (seen.has(id)) out.push(`item id ${id} is listed twice`);
    seen.add(id);
    if (!isOneOf(PACK_KINDS, it.kind)) out.push(`items[${i}].kind must be one of ${PACK_KINDS.join(", ")}`);
    if (typeof it.title !== "string" || it.title.trim() === "") out.push(`items[${i}].title is required`);
    if (typeof it.summary !== "string" || it.summary.trim() === "") out.push(`items[${i}].summary is required`);
    // C11: a misspelt status ("Deprecated") must not read as active
    if (it.status !== undefined && it.status !== "active" && it.status !== "deprecated") out.push(`items[${i}].status must be "active" or "deprecated"`);
    if (!Array.isArray(it.tags) || !it.tags.every((/** @type {unknown} */ t) => typeof t === "string")) out.push(`items[${i}].tags must be a list of words`);
    if (typeof it.file !== "string" || it.file.includes("..") || it.file.startsWith("/")) out.push(`items[${i}].file must be a path inside the pack`);
    else if (!existsSync(join(dir, it.file))) out.push(`items[${i}] lists ${it.file}, which does not exist`);
  });
  return out;
}

/**
 * Load every pack found directly under the given roots. Later roots win when two packs share a name,
 * so a repository can pin its own copy of a shared pack.
 * @param {string[]} roots
 * @returns {{ packs: Pack[], errors: string[] }}
 */
export function loadPacks(roots) {
  /** @type {Map<string, Pack>} */
  const byName = new Map();
  /** @type {string[]} */
  const errors = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root).sort()) {
      const dir = join(root, entry);
      const file = join(dir, "pack.json");
      // a dangling link or an unreadable entry in a packs folder is skipped, never a crash
      try { if (!statSync(dir).isDirectory() || !existsSync(file)) continue; } catch { continue; }
      try {
        const doc = JSON.parse(readFileSync(file, "utf8"));
        const problems = validatePack(doc, dir);
        if (problems.length) { errors.push(...problems.map((p) => `${file}: ${p}`)); continue; }
        byName.set(doc.name, { ...doc, dir });
      } catch {
        errors.push(`${file}: not valid JSON`);
      }
    }
  }
  return { packs: [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : 1)), errors };
}

/**
 * @param {Pack[]} packs
 * @returns {FoundItem[]}
 */
export function allItems(packs) {
  return packs.flatMap((p) => p.items.map((it) => ({ ...it, ref: `${p.name}/${it.id}`, pack: p.name, version: p.version, path: join(p.dir, it.file) })));
}

/**
 * @param {string} s
 * @returns {string[]}
 */
function words(s) {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
}

/**
 * PK3: rank items by how well they match the query. Title counts most, then tags, then id, then summary.
 * @param {FoundItem[]} items
 * @param {string} query
 * @param {string} [kind]
 * @returns {Array<FoundItem & { score: number }>}
 */
export function search(items, query, kind) {
  const q = [...new Set(words(query))];
  // "symmetric" finds "symmetry": two words match when they share their first five letters, or one begins with the other
  const near = (/** @type {string} */ a, /** @type {string} */ b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a) || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5))));
  /** @param {string[]} hay @param {string} w */
  const count = (hay, w) => hay.filter((x) => near(x, w)).length;
  return items
    .filter((it) => it.status !== "deprecated" && (!kind || it.kind === kind))
    .map((it) => {
      const title = words(it.title);
      const tags = it.tags.flatMap(words);
      const id = words(it.id);
      const summary = words(it.summary);
      let body = /** @type {string[]} */ ([]);
      try { body = [...new Set(words(readFileSync(it.path, "utf8")))]; } catch { body = []; }
      let score = 0;
      for (const w of q) score += 3 * count(title, w) + 2 * count(tags, w) + 2 * count(id, w) + count(summary, w) + (count(body, w) > 0 ? 1 : 0);
      return { ...it, score };
    })
    .filter((it) => it.score > 0)
    .sort((a, b) => b.score - a.score || (a.ref < b.ref ? -1 : 1));
}

/**
 * Copy a pack into a repository's .harness/packs so its items can be cited with "uses".
 * @param {string} srcDir
 * @param {string} destRoot
 * @returns {Pack & { previous: string | null }} `previous` is the version that was replaced, or null for a first add
 */
export function addPack(srcDir, destRoot) {
  const src = resolve(srcDir);
  const file = join(src, "pack.json");
  if (!existsSync(file)) throw new Error(`${src} is not a pack: no pack.json`);
  const doc = JSON.parse(readFileSync(file, "utf8"));
  const problems = validatePack(doc, src);
  if (problems.length) throw new Error(`refusing to add a malformed pack:\n  ${problems.join("\n  ")}`);
  // PK6: "local" is every repository's own scratch pack, so adding one would overwrite the receiver's captures
  if (doc.name === "local") throw new Error('a pack named "local" is a repository\'s own scratch pack. Share it under a team name first: harness pack export --pack local --as <team-name> --to <folder>');
  const dest = join(destRoot, doc.name);
  if (resolve(dest) === src) return { ...doc, dir: dest, previous: doc.version };
  /** @type {string | null} */
  let previous = null;
  if (existsSync(join(dest, "pack.json"))) {
    const old = JSON.parse(readFileSync(join(dest, "pack.json"), "utf8"));
    previous = String(old.version ?? "");
    const incoming = new Set(doc.items.map((/** @type {PackItem} */ it) => it.id));
    const lost = (Array.isArray(old.items) ? old.items : []).map((/** @type {PackItem} */ it) => it.id).filter((/** @type {string} */ id) => !incoming.has(id));
    // PK7: an update never silently drops items the repository already has (a contract may cite them)
    if (lost.length) throw new Error(`adding ${doc.name}@${doc.version} would drop item(s) this repository has: ${lost.join(", ")}. Merge them into the source pack first, or remove them here on purpose.`);
  }
  mkdirSync(destRoot, { recursive: true });
  cpSync(src, dest, { recursive: true });
  return { ...doc, dir: dest, previous };
}

/**
 * PK8: share a repository's pack under a new name. Copies the folder and rewrites only the name in its index.
 * @param {string} srcDir
 * @param {string} destRoot
 * @param {string} name
 * @returns {{ name: string, version: string, dir: string, items: number }}
 */
export function exportPack(srcDir, destRoot, name) {
  if (!NAME.test(name) || name === "local") throw new Error("the new pack name must be lowercase letters, digits and hyphens, and not \"local\"");
  const file = join(srcDir, "pack.json");
  if (!existsSync(file)) throw new Error(`${srcDir} is not a pack: no pack.json`);
  const doc = JSON.parse(readFileSync(file, "utf8"));
  const problems = validatePack(doc, srcDir);
  if (problems.length) throw new Error(`refusing to export a malformed pack:\n  ${problems.join("\n  ")}`);
  const dest = join(resolve(destRoot), name);
  if (existsSync(dest)) throw new Error(`${dest} already exists: merge by hand, or choose another name`);
  mkdirSync(resolve(destRoot), { recursive: true });
  cpSync(srcDir, dest, { recursive: true });
  writeFileSync(join(dest, "pack.json"), JSON.stringify({ ...doc, name }, null, 2) + "\n");
  return { name, version: String(doc.version), dir: dest, items: doc.items.length };
}

/**
 * @param {string} v MAJOR.MINOR.PATCH
 * @returns {string} the next patch version
 */
export function bumpPatch(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? `${m[1]}.${m[2]}.${Number(m[3]) + 1}` : "0.1.0";
}

/**
 * The compounding step: lift something written for one story into a pack so the next story can cite it.
 * PK4: an existing item is never overwritten. PK5: the index is updated in the same call.
 * @param {{ destRoot: string, pack: string, kind: string, id: string, title: string, summary: string, tags: string[], fromFile: string, origin?: string, by?: string, reviewed: string, reserved?: string[] }} a `reserved` are the names of shipped packs
 * @returns {{ ref: string, version: string, file: string }}
 */
export function capture(a) {
  if (!NAME.test(a.pack)) throw new Error("pack name must be lowercase letters, digits and hyphens");
  if (!NAME.test(a.id)) throw new Error("item id must be lowercase letters, digits and hyphens");
  if (!isOneOf(PACK_KINDS, a.kind)) throw new Error(`kind must be one of ${PACK_KINDS.join(", ")}`);
  if (a.title.trim() === "" || a.summary.trim() === "") throw new Error("a captured item needs a title and a one-line summary, or nobody will find it");
  if (!existsSync(a.fromFile)) throw new Error(`${a.fromFile} does not exist`);
  const dir = join(a.destRoot, a.pack);
  const indexFile = join(dir, "pack.json");
  // PK9: capturing into a shipped pack's name would create a repository pack that hides every shipped item
  if ((a.reserved ?? []).includes(a.pack) && !existsSync(indexFile)) throw new Error(`"${a.pack}" is a pack that ships with the skill. Capture into your own pack (the default is "local"), or copy the shipped pack here first with \`harness pack add\`.`);
  /** @type {Record<string, unknown> & { items: PackItem[], version: string }} */
  const doc = existsSync(indexFile)
    ? JSON.parse(readFileSync(indexFile, "utf8"))
    : { format: "ath-pack/v1", name: a.pack, version: "0.0.0", description: `Reusable pieces captured in this repository (${a.pack}).`, items: [] };
  if (doc.items.some((it) => it.id === a.id)) throw new Error(`${a.pack}/${a.id} already exists: pick a new id, or edit the item and its "reviewed" date by hand`);
  const ext = basename(a.fromFile).includes(".") ? basename(a.fromFile).slice(basename(a.fromFile).lastIndexOf(".")) : ".md";
  const rel = `${a.kind}s/${a.id}${ext}`;
  mkdirSync(join(dir, `${a.kind}s`), { recursive: true });
  cpSync(a.fromFile, join(dir, rel));
  /** @type {PackItem} */
  const item = { id: a.id, kind: a.kind, title: a.title, summary: a.summary, tags: a.tags, file: rel, status: "active", reviewed: a.reviewed };
  if (a.origin) item.origin = a.origin;
  if (a.by) item.by = a.by;
  doc.items.push(item);
  doc.items.sort((x, y) => (x.id < y.id ? -1 : 1));
  doc.version = bumpPatch(doc.version);
  writeFileSync(indexFile, JSON.stringify(doc, null, 2) + "\n");
  return { ref: `${a.pack}/${a.id}`, version: doc.version, file: join(dir, rel) };
}
