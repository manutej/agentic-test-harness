// @ts-check
// Local laws of the reuse element: PK1-PK5, and the shipped starter pack is itself valid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addPack, allItems, bumpPatch, capture, loadPacks, search, validatePack } from "../skills/test-harness/scripts/lib/packs.mjs";
import { REPO, tmp } from "./helpers.mjs";

const CORE = join(REPO, "skills", "test-harness", "packs");

test("PK1: the shipped core pack is valid, every item file exists, and ids are unique", () => {
  const { packs, errors } = loadPacks([CORE]);
  assert.deepEqual(errors, []);
  assert.equal(packs.length, 1);
  const items = allItems(packs);
  assert.ok(items.length >= 25);
  assert.equal(new Set(items.map((i) => i.ref)).size, items.length);
  for (const it of items) assert.ok(existsSync(it.path), it.ref);
  for (const kind of ["pattern", "relation", "generator", "operator", "rubric", "adapter", "lesson"]) assert.ok(items.some((i) => i.kind === kind), `core has a ${kind}`);
});

test("PK1: a pack whose index names a missing file, an unknown kind or a duplicate id is refused with every problem", () => {
  const dir = tmp();
  const bad = { format: "ath-pack/v1", name: "bad", version: "1.0.0", description: "d", items: [
    { id: "a", kind: "relation", title: "A", summary: "s", tags: [], file: "relations/a.md" },
    { id: "a", kind: "spell", title: "A2", summary: "s", tags: [], file: "relations/a.md" },
  ] };
  assert.ok(validatePack(bad, dir).length >= 3);
});

test("PK2: search is deterministic, ranks title and tags over summary, and filters by kind", () => {
  const items = allItems(loadPacks([CORE]).packs);
  const a = search(items, "overlap booking", undefined).map((i) => i.ref);
  const b = search(items, "overlap booking", undefined).map((i) => i.ref);
  assert.deepEqual(a, b);
  assert.ok(a.includes("core/no-double-allocation"));
  assert.ok(search(items, "java", "adapter").every((i) => i.kind === "adapter"));
  assert.ok(search(items, "pytest", undefined)[0].ref === "core/junit-from-pytest");
  assert.deepEqual(search(items, "zzzzqq xyzzy", undefined), []);
});

test("PK3: a repository pack is found next to the shipped one, and a later root overrides an earlier pack of the same name", () => {
  const root = tmp();
  mkdirSync(join(root, "core", "lessons"), { recursive: true });
  writeFileSync(join(root, "core", "lessons", "x.md"), "# x\n");
  writeFileSync(join(root, "core", "pack.json"), JSON.stringify({ format: "ath-pack/v1", name: "core", version: "9.0.0", description: "override", items: [{ id: "x", kind: "lesson", title: "X", summary: "s", tags: [], file: "lessons/x.md" }] }));
  const { packs } = loadPacks([CORE, root]);
  assert.equal(packs.length, 1);
  assert.equal(packs[0].version, "9.0.0");
});

test("PK4-PK5: capture never overwrites, bumps the version, and updates the index in the same call", () => {
  const root = tmp();
  const from = join(root, "note.md");
  writeFileSync(from, "# Touching intervals are not overlaps\n");
  const args = { destRoot: join(root, "packs"), pack: "local", kind: "lesson", id: "touching-intervals", title: "Touching intervals", summary: "Half-open slots that touch do not overlap.", tags: ["interval"], fromFile: from, reviewed: "2026-12-07", origin: "K1", by: "ana" };
  const first = capture(args);
  assert.equal(first.ref, "local/touching-intervals");
  assert.equal(first.version, "0.0.1");
  const idx = JSON.parse(readFileSync(join(root, "packs", "local", "pack.json"), "utf8"));
  assert.equal(idx.items.length, 1);
  assert.equal(idx.items[0].origin, "K1");
  assert.throws(() => capture(args), /already exists/);
  assert.throws(() => capture({ ...args, id: "Bad Id" }), /lowercase/);
  assert.throws(() => capture({ ...args, id: "b", summary: " " }), /summary/);
  const found = allItems(loadPacks([join(root, "packs")]).packs);
  assert.deepEqual(found.map((i) => i.ref), ["local/touching-intervals"]);
  assert.equal(bumpPatch("1.2.9"), "1.2.10");
});

test("PK: adding a pack copies it whole and refuses an invalid one", () => {
  const root = tmp();
  const added = addPack(join(CORE, "core"), join(root, "packs"));
  assert.equal(added.name, "core");
  assert.ok(existsSync(join(root, "packs", "core", "relations", "symmetry.md")));
  const junk = join(root, "junk");
  mkdirSync(junk);
  writeFileSync(join(junk, "pack.json"), "{}");
  assert.throws(() => addPack(junk, join(root, "packs")));
});
