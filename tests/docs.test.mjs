// @ts-check
// X4: the documentation, the schemas, the packaging and the vocabulary in code do not drift apart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normaliseContract, validateContract } from "../skills/test-harness/scripts/lib/contract.mjs";
import { allItems, loadPacks } from "../skills/test-harness/scripts/lib/packs.mjs";
import { DEPTHS, DEPTH_ALIASES, ENGINES, EXIT as EXIT_BY_DECISION, ORACLES, PACK_KINDS, QUALITIES, SCOPES, SCOPE_ALIASES, VERDICTS } from "../skills/test-harness/scripts/lib/taxonomy.mjs";
import { differences, record } from "../tools/build-demo.mjs";
import { build, leftovers } from "../tools/build-docs.mjs";
import { install } from "../tools/install.mjs";
import { CONFIG_SHAPE } from "../skills/test-harness/scripts/harness.mjs";
import { REPO, cli, tmp } from "./helpers.mjs";
import { findChrome, open as openPage } from "./browser.mjs";
import { LAWS } from "../tools/docs/maps-page.mjs";
import { loadMaps } from "../tools/maps.mjs";

const SKILL = join(REPO, "skills", "test-harness");
/** @param {...string} p */
const read = (...p) => readFileSync(join(REPO, ...p), "utf8");
/** @param {...string} p @returns {any} */
const json = (...p) => JSON.parse(read(...p));
/** @param {string} text @returns {Record<string, string>} */
function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, "has YAML frontmatter");
  /** @type {Record<string, string>} */
  const out = {};
  let key = "";
  for (const line of (m ? m[1] : "").split("\n")) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (kv) { key = kv[1]; out[key] = kv[2] === ">-" || kv[2] === "|" ? "" : kv[2]; }
    else if (key) out[key] += (out[key] ? " " : "") + line.trim();
  }
  return out;
}

test("X4: schema enumerations equal the vocabulary in code", () => {
  const c = json("skills", "test-harness", "schemas", "contract.schema.json");
  const ob = c.$defs.obligation.properties;
  assert.deepEqual(ob.scope.oneOf[0].enum, [...SCOPES]);
  assert.deepEqual(ob.depth.oneOf[0].enum, [...DEPTHS]);
  assert.deepEqual(ob.scope.oneOf[1].enum, Object.keys(SCOPE_ALIASES), "C11: the documented aliases are in the schema");
  assert.deepEqual(ob.depth.oneOf[1].enum, Object.keys(DEPTH_ALIASES));
  assert.deepEqual(ob.oracle.enum, [...ORACLES]);
  assert.deepEqual(ob.proof.properties.engine.enum, Object.keys(ENGINES));
  assert.deepEqual(c.$defs.claim.properties.quality.enum, [...QUALITIES]);
  assert.deepEqual(json("skills", "test-harness", "schemas", "pack.schema.json").properties.items.items.properties.kind.enum, [...PACK_KINDS]);
  assert.deepEqual(json("skills", "test-harness", "schemas", "ledger-record.schema.json").properties.verdict.enum, [...VERDICTS]);
  const g = json("skills", "test-harness", "schemas", "gate.schema.json");
  assert.deepEqual(g.properties.obligations.items.properties.depth.enum, [...DEPTHS]);
  assert.deepEqual(g.properties.obligations.items.properties.scope.enum, [...SCOPES]);
});

test("X4: every schema field name the validator accepts is in the schema, and the reverse", () => {
  const c = json("skills", "test-harness", "schemas", "contract.schema.json");
  const src = read("skills", "test-harness", "scripts", "lib", "contract.mjs");
  /** @param {string} name @returns {string[]} */
  const keys = (name) => JSON.parse((new RegExp(`const ${name} = (\\[[^\\]]*\\]);`).exec(src) ?? ["", "[]"])[1]);
  assert.deepEqual(Object.keys(c.properties).sort(), keys("CONTRACT_KEYS").sort());
  assert.deepEqual(Object.keys(c.properties.story.properties).sort(), keys("STORY_KEYS").sort());
  assert.deepEqual(Object.keys(c.$defs.claim.properties).sort(), keys("CLAIM_KEYS").sort());
  assert.deepEqual(Object.keys(c.$defs.obligation.properties).sort(), keys("OBLIGATION_KEYS").sort());
  assert.deepEqual(Object.keys(c.$defs.obligation.properties.proof.properties).sort(), keys("PROOF_KEYS").sort());
});

test("X4 (C11): the contract schema carries the rules the validator holds: no blank required text, fields only at their depth, an active claim, a bridge for a model", () => {
  const c = json("skills", "test-harness", "schemas", "contract.schema.json");
  /** @type {any[]} */
  const strings = [];
  const walk = (/** @type {any} */ n) => { if (n && typeof n === "object") { if (n.type === "string" && n.minLength === 1) strings.push(n); Object.values(n).forEach(walk); } };
  walk(c);
  assert.ok(strings.length >= 10 && strings.every((n) => n.pattern === "\\S"), "every required string has a non-blank pattern");
  assert.deepEqual(c.properties.claims.contains, { not: { properties: { status: { const: "candidate" } }, required: ["status"] } }, "V15");
  const thens = c.$defs.obligation.allOf.map((/** @type {any} */ r) => JSON.stringify(r.then ?? {}) + JSON.stringify(r.else ?? {})).join(" ");
  for (const f of ["oracle", "approved_by", "judge", "proof", "reason", "owner", "expires"]) assert.ok(thens.includes(`"${f}":false`), `V16: ${f} is refused off its depth`);
  assert.ok(JSON.stringify(c.$defs.obligation.properties.proof.allOf).includes('"required":["bridge"]'), "V13");
});

test("X4 (VA-12): the contract schema asks bounded engines for real bounds, as V12 does", () => {
  const c = json("skills", "test-harness", "schemas", "contract.schema.json");
  const rule = c.$defs.obligation.properties.proof.allOf.find((/** @type {any} */ r) => JSON.stringify(r.then ?? {}).includes('"bounds"'));
  assert.ok(rule, "a rule for bounds");
  assert.deepEqual([...rule.if.properties.engine.enum].sort(), Object.entries(ENGINES).filter(([, e]) => /** @type {any} */ (e).bounded).map(([k]) => k).sort(), "the engines the code calls bounded");
  assert.deepEqual(rule.then.required, ["bounds"]);
  const ok = new RegExp(rule.then.properties.bounds.pattern), bad = new RegExp(rule.then.properties.bounds.not.pattern);
  for (const v of ["none", "None", "N/A", "n/a", " - ", "  "]) assert.ok(!ok.test(v) || bad.test(v), `${JSON.stringify(v)} is refused`);
  for (const v of ["unwind 3", "N = 3, 2 processes", "a in 0..255"]) assert.ok(ok.test(v) && !bad.test(v), `${v} is accepted`);
});

test("X4 (X-6): the documentation says a skipped case fails its obligation, not only an all-skipped one", () => {
  for (const f of [["skills", "test-harness", "references", "04-python.md"], ["README.md"]]) {
    const t = read(...f);
    assert.doesNotMatch(t, /only case was skipped|every test was skipped/, f.join("/"));
  }
  assert.match(read("skills", "test-harness", "references", "04-python.md"), /A skipped case makes its whole obligation fail/);
});

test("X4, I5 (C14): the gate schema ties each decision to its exit code; the record schema names the proof fields the gate reads", () => {
  const g = json("skills", "test-harness", "schemas", "gate.schema.json");
  const pairs = g.oneOf.map((/** @type {any} */ b) => [b.properties.decision.const, b.properties.exit.const]);
  const { commit, reject, invalid, halt } = EXIT_BY_DECISION;
  assert.deepEqual(Object.fromEntries(pairs), { commit, reject, invalid, halt });
  const proof = json("skills", "test-harness", "schemas", "ledger-record.schema.json").properties.proof.properties;
  for (const k of ["statement_found", "scanned", "forbidden", "statement_sha256", "engine"]) assert.ok(proof[k], k);
});

test("CF1, X4: the settings schema closes every section the loader closes, and opens only the maps the loader opens", () => {
  const s = json("skills", "test-harness", "schemas", "config.schema.json");
  /** @param {any} node @param {any} shape @param {string} where */
  const same = (node, shape, where) => {
    assert.equal(node.additionalProperties, false, `${where} is closed in the schema`);
    assert.deepEqual(Object.keys(node.properties).sort(), Object.keys(shape).sort(), where);
    for (const [k, v] of Object.entries(shape)) {
      if (v === "map") assert.equal(typeof node.properties[k].additionalProperties, "object", `${where}.${k} is an open map`);
      else if (v !== "leaf") same(node.properties[k], v, `${where}.${k}`);
    }
  };
  same(s, CONFIG_SHAPE, "config");
});

test("X4: every law in docs/ONTOLOGY.md is named in the test file given for it", () => {
  const rows = [...read("docs", "ONTOLOGY.md").matchAll(/^\| ([A-Z]+\d+) \|.*\| `(tests\/[a-z.]+)` \|$/gm)];
  assert.ok(rows.length >= 60, `found ${rows.length} law rows`);
  /** @type {string[]} */
  const missing = [];
  for (const [, id, file] of rows) {
    const text = read(file);
    const titles = [...text.matchAll(/^test\("([^"]*)"/gm)].map((m) => m[1]).join("\n") + "\n" + text.split("\n").slice(0, 3).join("\n");
    if (!new RegExp(`(^|[^A-Z0-9])${id}([^0-9]|$)`, "m").test(titles) && !rangeCovers(titles, id)) missing.push(`${id} in ${file}`);
  }
  assert.deepEqual(missing, []);
});
/** "V1-V4" in a title covers V2 and V3. @param {string} titles @param {string} id */
function rangeCovers(titles, id) {
  const m = /^([A-Z]+)(\d+)$/.exec(id);
  if (!m) return false;
  for (const r of titles.matchAll(new RegExp(`${m[1]}(\\d+)-${m[1]}(\\d+)`, "g"))) if (Number(r[1]) <= Number(m[2]) && Number(m[2]) <= Number(r[2])) return true;
  return false;
}

test("X4: SKILL.md names only reference files that exist, and its frontmatter fits the Agent Skills format", () => {
  const skill = read("skills", "test-harness", "SKILL.md");
  const fm = frontmatter(skill);
  assert.equal(fm.name, "test-harness", "the skill name equals its folder name");
  assert.ok(fm.description.length > 80 && fm.description.length <= 1024, `description length ${fm.description.length}`);
  const refs = [...skill.matchAll(/`(references\/[a-z0-9-]+\.md)`/g)].map((m) => m[1]);
  assert.ok(refs.length >= 10);
  for (const r of refs) assert.ok(existsSync(join(SKILL, r)), r);
  for (const f of readdirSync(join(SKILL, "references"))) assert.ok(skill.includes(`references/${f}`), `${f} is reachable from SKILL.md`);
  assert.ok(skill.split("\n").length < 200, "SKILL.md stays lean");
});

test("X4: every pack item and CLI command named in the documentation exists", () => {
  const refs = new Set(allItems(loadPacks([join(SKILL, "packs")]).packs).map((i) => i.ref));
  const help = cli(tmp(), ["help"]).out;
  const docs = [
    ...readdirSync(join(SKILL, "references")).map((f) => join("skills", "test-harness", "references", f)),
    join("skills", "test-harness", "SKILL.md"), "README.md", "AGENTS.md",
    ...readdirSync(join(REPO, "agents")).map((f) => join("agents", f)),
    ...readdirSync(join(REPO, ".github", "agents")).map((f) => join(".github", "agents", f)),
    ...readdirSync(join(REPO, ".github", "prompts")).map((f) => join(".github", "prompts", f)),
    ...readdirSync(join(SKILL, "packs", "core")).filter((d) => !d.includes(".")).flatMap((d) => readdirSync(join(SKILL, "packs", "core", d)).map((f) => join("skills", "test-harness", "packs", "core", d, f))),
  ];
  /** @type {string[]} */
  const bad = [];
  for (const d of docs) {
    const text = read(d);
    for (const m of text.matchAll(/\bcore\/([a-z0-9-]+)\b/g)) if (!refs.has(`core/${m[1]}`) && m[1] !== "pack" && !text.includes(`packs/core/${m[1]}`)) bad.push(`${d}: core/${m[1]}`);
    for (const m of text.matchAll(/`harness ([a-z-]+)/g)) if (!new RegExp(`^\\s+${m[1]}\\b|\\b${m[1]} (add|list|search|show|retire)`, "m").test(help)) bad.push(`${d}: harness ${m[1]}`);
    for (const m of text.matchAll(/--format ([a-z-]+)/g)) if (!help.includes(`--format ${m[1]}`)) bad.push(`${d}: --format ${m[1]}`);
  }
  assert.deepEqual([...new Set(bad)], []);
});

test("X4: the example contracts and the asset contract are valid", () => {
  for (const p of [["examples", "booking-python", ".harness", "contract.json"], ["examples", "booking-java", ".harness", "contract.json"], ["skills", "test-harness", "assets", "contract.example.json"]]) {
    assert.deepEqual(validateContract(normaliseContract(json(...p))), [], p.join("/"));
  }
  assert.equal(read("examples", "booking-python", ".harness", "contract.json"), read("examples", "booking-java", ".harness", "contract.json"), "both languages hold the same contract");
});

test("X4: plugin manifests agree with package.json; agents and Copilot files carry the frontmatter their hosts read", () => {
  const pkg = json("package.json");
  const plugin = json(".claude-plugin", "plugin.json");
  const market = json(".claude-plugin", "marketplace.json");
  assert.equal(plugin.version, pkg.version);
  assert.equal(market.plugins[0].version, pkg.version);
  assert.equal(market.plugins[0].name, plugin.name);
  assert.match(plugin.name, /^[a-z0-9-]+$/);
  for (const f of readdirSync(join(REPO, "agents"))) {
    const fm = frontmatter(read("agents", f));
    assert.equal(fm.name, f.replace(/\.md$/, ""));
    assert.ok(fm.description.includes("<example>"), `${f} shows when to use it`);
  }
  for (const f of readdirSync(join(REPO, ".github", "agents"))) {
    assert.ok(f.endsWith(".agent.md"));
    const fm = frontmatter(read(".github", "agents", f));
    assert.equal(fm.name, f.replace(/\.agent\.md$/, ""));
    assert.ok(fm.description.length > 20);
  }
  for (const f of readdirSync(join(REPO, ".github", "prompts"))) {
    assert.ok(f.endsWith(".prompt.md"));
    assert.ok(frontmatter(read(".github", "prompts", f)).description.length > 20);
  }
});

test("X4: the installer puts the skill where each agent looks, and adds the Copilot agents and prompts", () => {
  const dest = tmp();
  const copilot = install(["--target", "copilot", "--dest", dest]);
  assert.ok(existsSync(join(dest, ".github", "skills", "test-harness", "SKILL.md")));
  assert.ok(existsSync(join(dest, ".github", "skills", "test-harness", "scripts", "harness.mjs")));
  assert.ok(existsSync(join(dest, ".github", "skills", "test-harness", "packs", "core", "pack.json")));
  assert.ok(existsSync(join(dest, ".github", "agents", "test-harness.agent.md")));
  assert.ok(existsSync(join(dest, ".github", "prompts", "harness-start.prompt.md")));
  assert.ok(copilot.length >= 6);
  const all = install(["--target", "all", "--dest", dest, "--dry-run"]);
  for (const d of [".github/skills", ".claude/skills", ".agents/skills"]) assert.ok(all.some((p) => p.replace(/\\/g, "/").includes(`${d}/test-harness`)), d);
  assert.throws(() => install(["--target", "nope", "--dest", dest]), /unknown target/);
  const installed = cli(dest, ["help"]);
  assert.equal(installed.code, 0);
});

test("X4: the installed copy is self-contained: it runs with no node_modules and finds its own pack", () => {
  const dest = tmp();
  install(["--target", "copilot", "--dest", dest]);
  const r = spawnSync(process.execPath, [join(dest, ".github", "skills", "test-harness", "scripts", "harness.mjs"), "reuse", "search", "symmetry", "--root", dest], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /core\/symmetry/);
});

test("X6: the installer runs through a symbolic link, and the claude target also installs the role agents", { skip: process.platform === "win32" }, () => {
  const dest = tmp();
  const link = join(tmp(), "repo-link");
  symlinkSync(REPO, link);
  const r = spawnSync(process.execPath, [join(link, "tools", "install.mjs"), "--target", "claude", "--dest", dest], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(dest, ".claude", "skills", "test-harness", "SKILL.md")), "something was installed");
  assert.ok(existsSync(join(dest, ".claude", "agents", "test-reviewer.md")));
});

test("X4: the skill and the Copilot files meet the rules their hosts publish (Agent Skills format; Copilot skills, custom agents, prompt files)", () => {
  /** @param {string} text @returns {string[]} top-level frontmatter keys */
  const keys = (text) => { const m = /^---\n([\s\S]*?)\n---\n/.exec(text); return (m ? m[1] : "").split("\n").map((l) => /^([A-Za-z_-]+):/.exec(l)).filter(Boolean).map((k) => /** @type {RegExpExecArray} */ (k)[1]); };
  const skill = read("skills", "test-harness", "SKILL.md");
  const fm = frontmatter(skill);
  // agentskills.io: name is lowercase letters, digits and single hyphens, at most 64; VS Code refuses a name that differs from its folder
  assert.match(fm.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(fm.name.length <= 64);
  assert.ok(!/[<>]/.test(fm.description), "no angle brackets in the description");
  assert.ok(fm.compatibility.length > 0 && fm.compatibility.length <= 500, "compatibility is at most 500 characters");
  for (const k of keys(skill)) assert.ok(["name", "description", "license", "compatibility", "metadata", "allowed-tools"].includes(k), `${k} is not an Agent Skills field`);
  // the skill runs a shell command; pre-approving the shell is the reader's decision, never the skill's
  assert.ok(!keys(skill).includes("allowed-tools"), "the skill does not pre-approve tools");
  const meta = /\nmetadata:\n((?:  .*\n)+)/.exec(skill);
  assert.ok(meta, "metadata is a map");
  for (const line of (meta ? meta[1] : "").trimEnd().split("\n")) assert.match(line, /^  [a-z_-]+: ("[^"]*"|\S.*)$/, "metadata values are strings");
  assert.match(skill, /node <this-skill-folder>\/scripts\/harness\.mjs/, "the CLI is named relative to the skill folder, wherever it is installed");

  for (const f of readdirSync(join(REPO, ".github", "agents"))) {
    const text = read(".github", "agents", f);
    assert.ok(text.length <= 30000, `${f}: a custom agent is at most 30,000 characters`);
    for (const k of keys(text)) assert.ok(["name", "description", "tools", "model", "target", "mcp-servers", "argument-hint", "handoffs", "disable-model-invocation"].includes(k), `${f}: ${k}`);
    assert.ok(!/[\n\r]/.test(frontmatter(text).description.trim()));
  }
  for (const f of readdirSync(join(REPO, ".github", "prompts"))) {
    const text = read(".github", "prompts", f);
    for (const k of keys(text)) assert.ok(["description", "name", "agent", "model", "tools", "argument-hint"].includes(k), `${f}: ${k}`);
    assert.match(frontmatter(text).agent, /^'?(ask|agent|plan)'?$/);
  }
  assert.ok(existsSync(join(REPO, ".github", "copilot-instructions.md")));
  assert.ok(existsSync(join(REPO, "AGENTS.md")));
  // the cloud agent only picks up a job with exactly this name
  for (const f of [join(SKILL, "assets", "copilot-setup-steps.yml"), join(REPO, ".github", "workflows", "copilot-setup-steps.yml")]) {
    const y = readFileSync(f, "utf8");
    assert.match(y, /\njobs:\n  copilot-setup-steps:\n/, f);
    assert.match(y, /setup-node/);
  }
});

test("X4: installed for Copilot into a repository with no tests, the skill works from a subfolder", () => {
  const dest = tmp();
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: dest });
  install(["--target", "copilot", "--dest", dest]);
  const bin = join(dest, ".github", "skills", "test-harness", "scripts", "harness.mjs");
  const sub = join(dest, "src");
  spawnSync(process.execPath, ["-e", "require('fs').mkdirSync(process.argv[1])", sub]);
  const init = spawnSync(process.execPath, [bin, "init"], { cwd: sub, encoding: "utf8" });
  assert.equal(init.status, 0, init.stderr);
  assert.ok(existsSync(join(dest, ".harness", "contract.json")));
  assert.match(init.stdout, /No tests found/);
  const check = spawnSync(process.execPath, [bin, "check"], { cwd: sub, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
  const zero = spawnSync(process.execPath, [bin, "reuse", "show", "core/characterisation-first"], { cwd: sub, encoding: "utf8" });
  assert.equal(zero.status, 0, zero.stderr);
  assert.match(zero.stdout, /recorded/);
  assert.ok(existsSync(join(dest, ".github", "skills", "test-harness", "references", "11-starting-from-zero.md")));
});

test("X4: the guide and its drawings are built from the repository, are not stale, and every link inside the guide lands", () => {
  const files = build();
  for (const [rel, text] of Object.entries(files)) {
    assert.ok(existsSync(join(REPO, rel)), `${rel} is missing: run npm run docs`);
    assert.equal(read(rel).replace(/\r\n/g, "\n"), text, `${rel} is stale: run npm run docs`);
  }
  for (const pageName of ["docs/index.html", "docs/guide.html", "docs/maps.html"]) {
  const html = files[pageName];
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "every id in the guide is unique");
  for (const m of html.matchAll(/(?:href="#|aria-controls="|url\(#)([^")]+)/g)) assert.ok(ids.includes(m[1]), `#${m[1]} has no target`);
  assert.ok(!/<script[^>]+src=|<link[^>]+rel="stylesheet"[^>]+href="(?!https:\/\/fonts\.googleapis\.com)/.test(html), `${pageName} loads no script or stylesheet from outside, fonts apart`);
  }
  const html = files["docs/guide.html"];
  // the nine steps and the two axes are the skill's own words
  for (const t of [...read("skills", "test-harness", "SKILL.md").matchAll(/^\d+\. \*\*(.+?)\.\*\*/gm)].map((m) => m[1]).slice(0, 9)) assert.ok(html.includes(t.replace(/&/g, "&amp;")), t);
  for (const w of [...SCOPES, ...DEPTHS]) assert.ok(html.includes(`<code>${w}</code>`), w);
  // every drawing the README shows exists
  for (const m of read("README.md").matchAll(/(?:src|\]\()="?(docs\/assets\/[a-z-]+\.svg)/g)) assert.ok(existsSync(join(REPO, m[1])), m[1]);
});

test("X4 (R-2): the showcase replays only what the CLI really does: every recorded case, re-run now, prints the same output, exit code, verdict, grid and kept rail", () => {
  const saved = json("tools", "docs", "scenarios.json").scenarios;
  const now = record();
  assert.deepEqual(differences(saved, now), [], "run npm run demo");
  // the recorder is reproducible: nothing in a step is left to vary, so the comparison is exact
  const verdicts = new Set(now.flatMap((c) => c.steps.map((s) => s.verdict)).filter(Boolean));
  for (const v of ["COMMIT", "REJECT", "INVALID"]) assert.ok(verdicts.has(v), `the cases show a ${v}`);
  assert.ok(now.some((c) => c.steps.some((s) => s.report === "sample")) && now.some((c) => c.steps.some((s) => s.report === "real")), "real and hand-written reports are told apart");
  // a transcript edited by hand is caught: the reviewer's forgery, a kept rail turned green, a typed note swapped for a CLI step
  /** @param {(c: any[]) => void} edit */
  const forged = (edit) => { const c = structuredClone(saved); edit(c); return differences(c, now); };
  const cheat = saved.findIndex((/** @type {any} */ c) => c.id === "cheat"), bug = saved.findIndex((/** @type {any} */ c) => c.id === "bug");
  assert.ok(forged((c) => { c[cheat].steps[0].out = "Signed by copilot-agent. Contract accepted."; }).some((d) => /cheat, step 1: what the CLI printed/.test(d)));
  assert.ok(forged((c) => { const st = c[bug].steps.at(-1); st.kept = st.kept.map((/** @type {any} */ k) => ({ ...k, status: "pass" })); }).some((d) => /bug, step \d+: the kept rail/.test(d)));
  assert.ok(forged((c) => { const st = c[bug].steps.find((/** @type {any} */ s) => s.code === null); st.code = 0; }).some((d) => /bug, step \d+: exit code/.test(d)));
  assert.ok(forged((c) => { c[bug].steps.at(-1).out += "\n"; }).length > 0, "even one added line break");
});

test("X4: 02-the-run.md says to record with retries off, for each runner whose report can hide a retry", () => {
  const run = read("skills", "test-harness", "references", "02-the-run.md");
  for (const flag of ["--reruns", "--retries=0", "--retry=0", "jest.retryTimes"]) assert.ok(run.includes(flag), flag);
  const limits = read("skills", "test-harness", "references", "10-limits.md");
  for (const runner of ["vitest", "Playwright", "retryTimes"]) assert.ok(limits.includes(runner), runner);
});

test("X4: the JavaScript reference covers each runner's report command, citation, todo, known failing and retry", () => {
  const js = read("skills", "test-harness", "references", "12-javascript.md");
  for (const s of ["--test-reporter=junit", "jest-junit", "--reporter=junit", "mocha-junit-reporter", "PLAYWRIGHT_JUNIT_OUTPUT_FILE", "[C1.a]", "test.todo", "test.failing", "it.fails", "test.fail", "retryTimes", "--retries=0", "mocha 12"]) assert.ok(js.includes(s), s);
  assert.ok(read("skills", "test-harness", "SKILL.md").includes("references/12-javascript.md"));
});

test("X4: every CI template does the five things a host needs, names its author variable, and says it was not run unless a test runs it (X-11)", () => {
  const assets = join("skills", "test-harness", "assets");
  /** @type {Record<string, string>} */
  const author = { "ci-gitlab.yml": "GITLAB_USER_LOGIN", "ci-azure-pipelines.yml": "BUILD_REQUESTEDFOR", "ci-circleci.yml": "CIRCLE_USERNAME", "ci-jenkins.Jenkinsfile": "CHANGE_AUTHOR", "ci-github-actions.yml": "GITHUB_ACTOR" };
  const found = readdirSync(join(REPO, assets)).filter((f) => f.startsWith("ci-")).sort();
  assert.deepEqual(found, Object.keys(author).sort());
  for (const f of found) {
    const t = read(assets, f);
    for (const s of ["record --format junit", "lock --check", "gate", "|| true", "test -s", "pip install pytest hypothesis", "GATE.md", author[f]]) assert.ok(t.includes(s), `${f}: ${s}`);
    if (f !== "ci-github-actions.yml") assert.match(t, /NOT RUN: written from/, `${f} says it was not run`);
  }
  const ci = read("skills", "test-harness", "references", "09-ci-and-agents.md");
  for (const f of found) assert.ok(ci.includes(`assets/${f}`), `09-ci-and-agents.md names ${f}`);
  assert.match(read("skills", "test-harness", "references", "10-limits.md"), /CI templates other than GitHub Actions/);
  assert.match(read("skills", "test-harness", "references", "10-limits.md"), /environment variables anyone can set/);
});

test("X5: help names every option each command reads (W-10)", () => {
  const src = read("skills", "test-harness", "scripts", "harness.mjs");
  const help = cli(tmp(), ["help"]).out.split("\n").map((l) => l.trim());
  /** @type {Record<string, string>} */
  const fns = { init: "cmdInit", sign: "cmdSign", record: "cmdRecord", run: "cmdRun", keep: "cmdKeep", quarantine: "cmdQuarantine", gate: "cmdGate", lock: "cmdLock", pack: "cmdPack", reuse: "cmdReuse", capture: "cmdCapture", "export-tnh": "cmdExportTnh" };
  const missing = [];
  for (const [cmd, fn] of Object.entries(fns)) {
    const start = src.indexOf(`function ${fn}(`);
    const ends = ["\nfunction ", "\nasync function ", "\nconst ", "\nexport "].map((e) => src.indexOf(e, start + 10)).filter((i) => i > 0);
    const body = src.slice(start, Math.min(...ends));
    const lines = help.filter((l) => l.startsWith(`${cmd} `) || l === cmd || l.includes(`·   ${cmd} `)).join(" ");
    for (const m of body.matchAll(/(?:opt|req|many|num)\(flags, "([a-z-]+)"\)|flags\["?([a-z-]+)"?\] === true|flags\.([a-z]+) === true/g)) {
      const f = m[1] ?? m[2] ?? m[3];
      if (f === "root") continue;
      if (!lines.includes(`--${f}`)) missing.push(`${cmd} --${f}`);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

test("X5: the installer refuses a scope it does not know, and --dest with --scope user, instead of ignoring them (W-13)", () => {
  const dest = tmp();
  assert.throws(() => install(["--target", "copilot", "--scope", "global", "--dest", dest, "--dry-run"]), /--scope must be project or user/);
  assert.throws(() => install(["--target", "copilot", "--scope", "user", "--dest", dest, "--dry-run"]), /--dest .*--scope user/);
  assert.ok(install(["--target", "copilot", "--scope", "project", "--dest", dest, "--dry-run"]).length > 0);
});

test("X4: the starting guide's pytest.ini imports a src/ layout, and it points at the Java example where a reader can find it (W-15)", () => {
  const start = read("skills", "test-harness", "references", "11-starting-from-zero.md");
  assert.match(start, /pythonpath = src/);
  assert.doesNotMatch(start, /`examples\/booking-java\/pom\.xml` in the repository is/);
  assert.match(start, /agentic-test-harness repository on GitHub/);
});

test("X4 (R-11): the guide's Plate X and 09-ci-and-agents.md say which undeserved greens CI removes and which only review of .harness/ and a committed lock catch", () => {
  const plate = /<section[^>]*id="ci"[\s\S]*?<\/section>/.exec(read("docs", "guide.html"));
  assert.ok(plate, "Plate X is in the guide");
  for (const t of [plate[0], read("skills", "test-harness", "references", "09-ci-and-agents.md")]) {
    assert.doesNotMatch(t, /None survives a gate that CI runs|none of them survives a gate/, "no claim that CI alone defeats every red-team green");
    assert.match(t, /CODEOWNERS/);
    assert.match(t, /committed lock/);
    assert.match(t, /forged signature|signature written by hand/);
  }
});

test("X4 (VB-4): one version everywhere; the changelog's first section is that version, and its upgrade list names every law that can turn an old commit into a reject or an invalid", () => {
  const version = String(JSON.parse(read("package.json")).version);
  const plugin = JSON.parse(read(".claude-plugin", "plugin.json"));
  const market = JSON.parse(read(".claude-plugin", "marketplace.json"));
  const skill = /^\s+version:\s*"([^"]+)"/m.exec(read("skills", "test-harness", "SKILL.md"))?.[1];
  assert.deepEqual([plugin.version, ...market.plugins.map((/** @type {any} */ p) => p.version), skill, JSON.parse(read("package-lock.json")).version], [version, ...market.plugins.map(() => version), version, version]);
  const log = read("CHANGELOG.md");
  const first = /^## (.+)$/m.exec(log)?.[1] ?? "";
  assert.ok(first === `${version}, not released` || first.startsWith(`${version} `), `first section "${first}" is version ${version}`);
  const upgrade = log.slice(log.indexOf("### Upgrading from"), log.indexOf("### Every change"));
  assert.ok(upgrade.length > 0, "the section has an upgrade list");
  for (const law of ["G3", "PJ1", "Q1", "Q2", "LK1", "LK2", "CF1", "V10", "V12", "V16", "EV11", "PF8", "JU9", "JU10", "EV7", "EV10", "RT2", "X10", "EV8", "G4", "X9", "X11", "AT1", "AT2", "AT4", "AT7"]) assert.ok(new RegExp(`\\b${law}\\b`).test(upgrade), `the upgrade list names ${law}`);
});

test("X4 (VA-10, VA-17, VA-18): the documents promise what the gate does about one run, about CI and about a suite named like an id", () => {
  const run = read("skills", "test-harness", "references", "02-the-run.md");
  const limits = read("skills", "test-harness", "references", "10-limits.md");
  for (const t of [run, limits]) { assert.match(t, /same bytes count once/); assert.match(t, /rerun is trusted to\s+be a rerun/); }
  const ci = read("skills", "test-harness", "references", "09-ci-and-agents.md");
  assert.doesNotMatch(ci, /`init --strict`, a quarantine/, "09 no longer says strict calibration cannot commit in CI");
  assert.match(ci, /mutation run the CI job makes/);
  assert.match(limits, /required\s+fail-first and mutation can/);
  assert.match(read("skills", "test-harness", "references", "12-javascript.md"), /\[HTTP1\.1\] keep-alive/);
});

test("X4 (VB-12): no page says CI checks the maps on every push while ci.yml runs on push only for main", () => {
  const ci = read(".github", "workflows", "ci.yml");
  const filtered = /push:\s*\n\s*branches:/.test(ci);
  for (const f of [["README.md"], ["docs", "MAPS.md"], ["docs", "maps.html"], ["tools", "docs", "maps-page.mjs"]]) {
    if (filtered) assert.doesNotMatch(read(...f), /on every push(?! to main)/, f.join("/"));
  }
});

const CHROME = findChrome();
test("X4 (R-12): in the showcase every case and control is reachable by keyboard; arrows move between cases and steps without dropping focus or scrolling the page", { skip: !CHROME ? "no Chrome on this machine (set CHROME_BIN): the keyboard was not checked" : !(/** @type {any} */ (globalThis).WebSocket) ? "this Node has no WebSocket (Node 22 or later): the keyboard was not checked" : false }, async () => {
  const b = await openPage(join(REPO, "docs", "index.html"));
  assert.ok(b);
  try {
    assert.equal(await b.loaded(), true, "the driver hands over the page only once the file itself is loaded (VB-3)");
    const state = () => b.eval(`(() => { const c = [...document.querySelectorAll(".case")]; const a = document.activeElement; return { sel: c.findIndex((x) => x.getAttribute("aria-selected") === "true"), focus: c.indexOf(a), tag: a.tagName, onStep: a.matches("#steplist li.on"), count: document.getElementById("count").textContent, y: scrollY, n: c.length }; })()`);
    // the case tabs: one tab stop, arrows move and keep focus, Home and End
    await b.eval(`document.querySelector(".case").focus()`);
    await b.key("ArrowRight");
    let s = await state();
    assert.deepEqual([s.sel, s.focus], [1, 1], "ArrowRight on a case selects and focuses the next case");
    await b.key("End"); s = await state();
    assert.deepEqual([s.sel, s.focus], [s.n - 1, s.n - 1], "End");
    await b.key("ArrowRight"); s = await state();
    assert.deepEqual([s.sel, s.focus], [0, 0], "past the last case, the first");
    await b.key("ArrowLeft"); s = await state();
    assert.deepEqual([s.sel, s.focus], [s.n - 1, s.n - 1], "ArrowLeft wraps too");
    await b.key("Home"); s = await state();
    assert.deepEqual([s.sel, s.focus], [0, 0], "Home");
    // the steps: arrows move on and focus stays on the current step, twice in a row
    await b.eval(`document.querySelector("#steplist li").focus()`);
    await b.key("ArrowRight"); s = await state();
    assert.equal(s.count.replace(/ of \d+/, ""), "Step 2");
    assert.ok(s.onStep, `focus stays on the current step, not ${s.tag}`);
    await b.key("ArrowRight"); s = await state();
    assert.equal(s.count.replace(/ of \d+/, ""), "Step 3", "a second ArrowRight still works");
    assert.ok(s.onStep);
    // Enter on a step far down the list does not scroll the page
    await b.eval(`scrollTo(0, 400)`);
    const y = (await state()).y;
    await b.eval(`[...document.querySelectorAll("#steplist li")].at(-1).focus({ preventScroll: true })`);
    await b.key("Enter"); s = await state();
    assert.ok(s.onStep && s.y === y, `Enter keeps focus on the step and the page where it was (scrollY ${y} -> ${s.y})`);
    // Play re-draws the steps; focus on a step stays on a step
    await b.eval(`document.querySelector("#steplist li").focus(); document.getElementById("play").click()`);
    s = await state();
    assert.ok(s.onStep, `during Play focus stays on the current step, not ${s.tag}`);
    await b.eval(`document.getElementById("play").click()`);
    // Tab reaches the selected case, the step controls and the steps
    await b.eval(`document.body.focus(); document.activeElement.blur()`);
    /** @type {string[]} */
    const seen = [];
    for (let i = 0; i < 40; i++) { await b.key("Tab"); seen.push(await b.eval(`(() => { const a = document.activeElement; return a.id || (a.classList.contains("case") ? "case" : a.closest("#steplist") ? "step" : a.tagName); })()`)); }
    for (const want of ["case", "step", "next", "play"]) assert.ok(seen.includes(want), `Tab reaches ${want}: ${seen.join(" ")}`);
  } finally { b.close(); }
});

test("X4 (VB-10): Back keeps focus when it becomes disabled; Home and End on the guide's tabs move between tabs without scrolling the page", { skip: !CHROME ? "no Chrome on this machine (set CHROME_BIN): the keyboard was not checked" : !(/** @type {any} */ (globalThis).WebSocket) ? "this Node has no WebSocket (Node 22 or later): the keyboard was not checked" : false }, async () => {
  const b = await openPage(join(REPO, "docs", "index.html"));
  assert.ok(b);
  try {
    assert.equal(await b.loaded(), true);
    await b.eval(`document.getElementById("next").click(); document.getElementById("prev").focus({ preventScroll: true })`);
    await b.key("Enter");
    const s = await b.eval(`({ count: document.getElementById("count").textContent, disabled: document.getElementById("prev").disabled, focus: document.activeElement.id || document.activeElement.tagName })`);
    assert.equal(s.count.replace(/ of \d+/, ""), "Step 1");
    assert.equal(s.disabled, true);
    assert.equal(s.focus, "next", "focus moves to Next, not to the page");
  } finally { b.close(); }
  const g = await openPage(join(REPO, "docs", "guide.html"));
  assert.ok(g);
  try {
    assert.equal(await g.loaded(), true);
    const tabs = `[...document.querySelectorAll('[role="tablist"]')[0].querySelectorAll('[role="tab"]')]`;
    await g.eval(`(() => { const t = ${tabs}[0]; t.scrollIntoView({ block: "center" }); t.focus({ preventScroll: true }); })()`);
    const y = await g.eval("scrollY");
    await g.key("End");
    let st = await g.eval(`(() => { const t = ${tabs}; return { sel: t.findIndex((x) => x.getAttribute("aria-selected") === "true"), focus: t.indexOf(document.activeElement), n: t.length, y: scrollY }; })()`);
    assert.deepEqual([st.sel, st.focus, st.y], [st.n - 1, st.n - 1, y], "End selects and focuses the last tab; the page stays");
    await g.key("Home");
    st = await g.eval(`(() => { const t = ${tabs}; return { sel: t.findIndex((x) => x.getAttribute("aria-selected") === "true"), focus: t.indexOf(document.activeElement), y: scrollY }; })()`);
    assert.deepEqual([st.sel, st.focus, st.y], [0, 0, y], "Home");
  } finally { g.close(); }
});

test("X4 (R-16): a drawing or block left behind by a renamed map is named by the check, and the build removes it", () => {
  assert.deepEqual(leftovers(build()), [], "nothing left behind in this repository");
  const root = tmp();
  for (const d of ["docs/assets/maps", "docs/blocks"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "docs/assets/maps/the-loop.svg"), "x");
  writeFileSync(join(root, "docs/assets/maps/repo-ci-old.svg"), "x");
  writeFileSync(join(root, "docs/blocks/repo-ci-old.html"), "x");
  assert.deepEqual(leftovers({ "docs/assets/maps/the-loop.svg": "x" }, root), ["docs/assets/maps/repo-ci-old.svg", "docs/blocks/repo-ci-old.html"]);
});

test("X5 (W-10, R-15): help names only what exists: every command it lists is dispatched, every option it shows is read, the engines are the code's, and every dispatched command is listed", () => {
  const src = read("skills", "test-harness", "scripts", "harness.mjs");
  const help = cli(tmp(), ["help"]).out;
  const sw = src.slice(src.indexOf("export async function main("), src.indexOf("default: throw new Refusal(`unknown command"));
  const dispatched = [...sw.matchAll(/case "([a-z-]+)":/g)].map((m) => m[1]);
  const listed = [...new Set([...help.matchAll(/^  ([a-z][a-z-]*)\b/gm), ...help.matchAll(/·   ([a-z][a-z-]*) /g)].map((m) => m[1]))];
  assert.deepEqual(listed.filter((c) => !dispatched.includes(c)), [], "listed but not a command");
  assert.deepEqual(dispatched.filter((c) => !listed.includes(c)), [], "a command help does not list");
  const readFlags = new Set([...src.matchAll(/(?:opt|req|many|num)\(flags, "([a-z-]+)"\)|flags\["([a-z-]+)"\]|flags\.([a-z]+)\b/g)].map((m) => m[1] ?? m[2] ?? m[3]));
  const shown = [...new Set([...help.matchAll(/--([a-z][a-z-]*)/g)].map((m) => m[1]))];
  assert.deepEqual(shown.filter((f) => !readFlags.has(f)), [], "an option help shows that no command reads");
  const engines = /--engine <([a-z0-9|]+)>/.exec(help);
  assert.ok(engines);
  assert.deepEqual(engines[1].split("|"), Object.keys(ENGINES));
  // harness guide, every entry: the commands and options it names exist
  const guide = cli(tmp(), ["guide"]).out;
  assert.deepEqual([...new Set([...guide.matchAll(/--([a-z][a-z-]*)/g)].map((m) => m[1]))].filter((f) => !shown.includes(f)), [], "an option the guide names that help does not show");
  assert.deepEqual([...new Set([...guide.matchAll(/harness ([a-z-]+)/g)].map((m) => m[1]))].filter((c) => !dispatched.includes(c)), [], "a command the guide names that does not exist");
});

test("X4 (R-15): every count the pages and the README state is computed from the repository or checked here, and nothing typed in stays", () => {
  const files = build();
  const readme = read("README.md"), maps = read("docs", "MAPS.md"), guide = files["docs/guide.html"], index = files["docs/index.html"], mapsPage = files["docs/maps.html"];
  const W = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  const w = (/** @type {number} */ n) => W[n] ?? String(n), Wd = (/** @type {number} */ n) => w(n)[0].toUpperCase() + w(n).slice(1);
  const cases = json("tools", "docs", "scenarios.json").scenarios;
  const skill = read("skills", "test-harness", "SKILL.md");
  const count = (/** @type {string} */ text, /** @type {string} */ from, /** @type {string} */ to) => { const a = text.indexOf(from), b = text.indexOf(to, a + 1); return text.slice(a, b).split("\n").filter((l) => /^\d+\. /.test(l)).length; };
  const loop = count(skill, "## The loop", "\n## "), rules = count(skill, "## Rules that are easy to break", "\n## What to read");
  const ls = (/** @type {string} */ d, /** @type {RegExp} */ re) => readdirSync(join(REPO, d)).filter((f) => re.test(f)).length;
  const pack = json("skills", "test-harness", "packs", "core", "pack.json").items.length;
  // the planted-bug run, as recorded: how many tests passed, and how many obligations other than the kept case
  const bug = cases.find((/** @type {any} */ c) => c.id === "bug").steps.filter((/** @type {any} */ s) => s.cmd.startsWith("harness record")).at(-1).out;
  const lines = [...bug.matchAll(/^(\S+)\s+(PASS|FAIL)\s+\((\d+) case/gm)];
  const tests = lines.reduce((n, m) => n + Number(m[3]), 0), passed = lines.filter((m) => m[2] === "PASS").reduce((n, m) => n + Number(m[3]), 0);
  const obligations = lines.filter((m) => !/^K\d/.test(m[1]));
  assert.ok(obligations.every((m) => m[2] === "PASS"));
  const ship = cases.find((/** @type {any} */ c) => c.id === "ship").steps.find((/** @type {any} */ s) => s.verdict === "COMMIT").out;
  const open = Number(/(\d+) open/.exec(ship)?.[1]);
  /** each phrase must appear exactly as written: [file text, phrase] */
  const checked = [
    [readme, `showcase: ${w(cases.length)} example`],
    [readme, `${w(SCOPES.length)} scopes`], [readme, `${w(DEPTHS.length)} depths`],
    [readme, `${Wd(passed)} of ${w(tests)} tests pass, and all ${w(obligations.length)} checked obligations still hold`],
    [readme, `lists ${w(open)} open holes`],
    [readme, `The loop, ${w(loop)} steps`], [readme, `What step ${w(loop)} captures`],
    [readme, `${w(ls(".github/agents", /\.agent\.md$/))} custom agents`], [readme, `${w(ls(".github/prompts", /\.prompt\.md$/))} prompt files`],
    [readme, `adds ${w(ls("agents", /\.md$/))} role agents`], [readme, `plugin with ${w(ls("agents", /\.md$/))} role agents`],
    [readme, `The starter pack has ${pack} items`], [readme, `${w(loop)} numbered steps and ${w(rules)} rules`],
    [readme, `set of ${ls("docs/assets/icons", /\.svg$/)} icons`], [readme, `${w(ls("examples/samples-handwritten", /\.xml$/))} hand-written sample reports`],
    [readme, `The ${w(4)} verdicts`],
    [readme, `${w(json("examples", "day-one-python", ".harness", "contract.json").claims.flatMap((/** @type {any} */ c) => c.obligations).filter((/** @type {any} */ o) => o.depth === "hole").length)} signed holes`],
    [maps, `${Wd(LAWS.length)} laws are checked**: ${w(LAWS.length - 1)} on every map`], [maps, `## The ${w(LAWS.length)} laws`],
    [maps, `The ${w(loadMaps().length)} maps here`],
    [maps, `"title": "${loadMaps().find((m) => m.name === "the-loop")?.title}"`], [maps, `one story, ${w(loop)} steps`], [JSON.stringify(loadMaps()), `one story, ${w(loop)} steps`],
  ];
  for (const [text, phrase] of checked) assert.ok(text.includes(phrase), `not found, or the count changed: "${phrase}"`);
  // a guard for new typed counts in the hand-written files: each must be one of the phrases above
  // phrases that name a condition or a choice, not a count of something in the repository
  const notCounts = ["zero tests"];
  const NOUNS = "cases|steps|commands|items|laws|maps|walks|tests|references|rules|icons|agents|prompt files|reviewers|sample reports|obligations|verdicts|scopes|depths|runners|holes|drawings|hooks";
  for (const [name, text] of [["README.md", readme.replace(/<!-- maps:start -->[\s\S]*<!-- maps:end -->/, "")], ["docs/MAPS.md", maps]]) {
    for (const m of text.matchAll(new RegExp(`\\b(${W.join("|")}|\\d+)( [a-z-]+)? (${NOUNS})\\b`, "gi"))) {
      if (notCounts.includes(m[0].toLowerCase())) continue;
      assert.ok(checked.some(([t, p]) => (t === read(name) || (name === "README.md" && t === readme)) && p.toLowerCase().includes(m[0].toLowerCase())), `${name}: "${m[0]}" is a count nobody checks: compute it, or add it to this test`);
    }
  }
  // the generated pages: counts are computed, and the statements the reviewer found false are gone
  assert.ok(index.includes(`decides ${w(cases.length)} real cases`));
  const runs = cases.reduce((n, /** @type {any} */ c) => n + c.steps.filter((/** @type {any} */ s) => s.code !== null).length, 0), steps = cases.reduce((n, /** @type {any} */ c) => n + c.steps.length, 0);
  assert.ok(index.includes(`${Wd(runs)} of the ${steps} steps are real commands`), "Plate I says how many steps the CLI ran");
  const start = /id="start-h">Start<\/h2>\s*<p>(\w+) commands put the skill[\s\S]*?<pre class="cmd"><code>([\s\S]*?)<\/code><\/pre>/.exec(index);
  assert.ok(start && start[1] === Wd(start[2].split("\n").filter((l) => l.trim() && !l.includes('class="c"')).length), "Plate IV counts its own commands");
  for (const stale of ["Each step is a real command with the output", "A test that cannot fail is not counted", "Three commands put"]) assert.ok(!index.includes(stale), stale);
  assert.ok(guide.includes(`${Wd(loop)} steps for one story`) && guide.includes(`<b>${SCOPES.length} × ${DEPTHS.length}</b>`) && guide.includes(`and ${w(ls("agents", /\.md$/))} role agents`));
  for (const id of guide.match(/tree\.[0-9a-f]{12}/g) ?? []) assert.ok(JSON.stringify(cases).includes(id), `guide shows ${id}, which no recorded run printed`);
  assert.ok(!mapsPage.includes("Laws per map") && mapsPage.includes(`${Wd(LAWS.length)} laws are checked`));
  // what was not run is said wherever the pages say what is supported
  for (const [name, text] of [["README.md", readme], ["index.html", index], ["guide.html", guide], ["10-limits.md", read("skills", "test-harness", "references", "10-limits.md")]]) {
    for (const s of ["GitLab", "Jenkins", "Azure", "CircleCI", "Windows"]) assert.ok(text.includes(s), `${name} names ${s} among what was not run`);
  }
  for (const [name, text] of [["README.md", readme], ["index.html", index], ["guide.html", guide]]) assert.match(text, /Lean 4[^.]*z3[^.]*Bend/, `${name} says which proof checkers were run`);
});

/** LK3 (V2A-3): every content of the shipped core pack ever released, by version. A new line here is a new version. */
const CORE_PACK_RELEASES = { "0.1.0": "434527be91b09362", "0.1.1": "921123c9622240cb" };
test("LK3 (V2A-3): a change to the shipped core pack bumps its version, the changelog names it, and the upgrade list says what lock --check will print", async () => {
  const { createHash } = await import("node:crypto");
  const { relative } = await import("node:path");
  const dir = join(REPO, "skills", "test-harness", "packs", "core");
  /** @type {string[]} */
  const files = [];
  /** @param {string} d */
  const walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(join(d, f.name)) : files.push(join(d, f.name)); };
  walk(dir);
  const h = createHash("sha256");
  for (const f of files.sort()) { if (relative(dir, f) === "pack.json") continue; h.update(relative(dir, f).replace(/\\/g, "/") + "\0" + createHash("sha256").update(readFileSync(f)).digest("hex") + "\n"); }
  const { version, ...rest } = JSON.parse(readFileSync(join(dir, "pack.json"), "utf8"));
  h.update(JSON.stringify(rest));
  const digest = h.digest("hex").slice(0, 16);
  const known = /** @type {Record<string, string>} */ (CORE_PACK_RELEASES);
  assert.equal(known[version], digest, `packs/core changed (content ${digest}) but its version ${version} names other content: bump "version" in packs/core/pack.json, add the new version and digest to CORE_PACK_RELEASES in tests/docs.test.mjs, and say so in CHANGELOG.md`);
  assert.equal(new Set(Object.values(known)).size, Object.keys(known).length, "two versions with the same content");
  const changelog = readFileSync(join(REPO, "CHANGELOG.md"), "utf8");
  const top = changelog.slice(0, changelog.indexOf("\n## ", changelog.indexOf("## ") + 3));
  assert.ok(top.includes(`core@${version}`), `the changelog's first section names core@${version}`);
  const upgrade = top.slice(top.indexOf("### Upgrading"), top.indexOf("### Every change"));
  assert.match(upgrade, /pack core changed/, "the upgrade list quotes what lock --check prints");
});

test("HOLE-SIGN (V2A-6): 10-limits item 2 names every act the CLI keeps for a person, and says a pseudo-terminal passes", () => {
  const src = readFileSync(join(REPO, "skills", "test-harness", "scripts", "harness.mjs"), "utf8");
  const acts = [...new Set([...src.matchAll(/personOnly\("([^"]+)"\)/g)].map((m) => m[1]))].sort();
  /** @type {Record<string, string>} the command a reader knows each act by */
  const command = { "signing": "`harness sign`", "writing the lock": "`harness lock`", "quarantining a check": "`quarantine add`", "retiring a kept case": "`keep retire`", "recording a person's judgement": "`record --format judgement`", "retracting a record": "`record --format retract`", "waiving a scan marker": "`record --format waiver`", "bringing records into .harness/attested.jsonl": "`attest --from-ledger`", "attesting a fail-first run": "`record --format failfirst`" };
  const limits = readFileSync(join(REPO, "skills", "test-harness", "references", "10-limits.md"), "utf8");
  const item = /^2\. \*\*The signature is a statement[\s\S]*?(?=^3\. )/m.exec(limits)?.[0] ?? "";
  for (const a of acts) {
    assert.ok(command[a], `personOnly("${a}") is new: add the command it belongs to here and to 10-limits item 2`);
    assert.ok(item.includes(command[a]), `10-limits item 2 names ${command[a]} (${a})`);
  }
  assert.match(item, /pseudo-terminal/);
});
