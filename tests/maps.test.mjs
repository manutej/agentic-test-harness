// @ts-check
// Maps: every key skill, workflow and pipeline has a diagram that is drawn from data and bound to its source.
// Laws MP1 to MP9 (docs/ONTOLOGY.md). The same five questions a person asks of a map before running it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { mapSvg } from "../tools/docs/map-draw.mjs";
import { walkMap } from "../tools/docs/map-walk.mjs";
import { PORTABLE, digestOf, gitPaths, indexChanges, loadMaps, mapProblems, problems, touched } from "../tools/maps.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
/** @param {string} f */
const read = (f) => readFileSync(join(REPO, f), "utf8");
/** @param {string} root @param {string} f */
const read2 = (root, f) => readFileSync(join(root, f), "utf8");

/** A small sound map: ask, decide, write. @returns {any} */
const sound = () => ({ format: "ath-map/v1", name: "tiny", kind: "workflow", title: "Tiny", question: "?", covers: [{ file: "src.md" }], seen: { digest: "", by: "" }, start: "work",
  nodes: [{ name: "work", label: "Work", who: "agent", does: "Do the work." }, { name: "ask", label: "Ask", who: "person", does: "A person decides.", gate: true, passes: ["approved"] }, { name: "write", label: "Write", who: "tools", does: "Write it down.", effect: true }],
  edges: [{ from: "work", to: "ask", when: "always" }, { from: "ask", to: "write", when: "approved" }, { from: "ask", to: "work", when: "rejected" }, { from: "ask", to: "END", when: "waiting", stop: "awaiting_human" }, { from: "write", to: "END", when: "always", stop: "done_written" }],
  walks: [{ name: "yes", takes: ["approved"], ends: "done_written" }, { name: "no, then yes", takes: ["rejected", "approved"], ends: "done_written" }, { name: "nobody", takes: ["waiting"], ends: "awaiting_human" }] });
/** @param {(m: any) => void} change @param {RegExp} law */
const breaks = (change, law) => { const m = sound(); change(m); const p = mapProblems(m); assert.ok(p.some((x) => law.test(x)), `expected ${law}, got: ${p.join(" | ") || "no problem"}`); };

test("MP1 to MP7: the sound example holds, and so does every map in this repository", () => {
  assert.deepEqual(mapProblems(sound()), []);
  const maps = loadMaps();
  assert.ok(maps.length >= 5);
  for (const m of maps) assert.deepEqual(mapProblems(m), [], m.name);
});

test("MP1: a line to a step that does not exist, a line without a condition, and a way out without a stop reason are named", () => {
  breaks((m) => { m.edges[0].to = "nowhere"; }, /^MP1 .*nowhere/);
  breaks((m) => { m.edges[1].when = ""; }, /^MP1 .*no condition/);
  breaks((m) => { delete m.edges[4].stop; }, /^MP1 .*stop reason/);
  breaks((m) => { m.nodes[0].who = "robot"; }, /^MP1 .*who/);
});

test("MP2: a step nobody reaches, and a step the run can never leave", () => {
  breaks((m) => { m.nodes.push({ name: "orphan", label: "Orphan", who: "agent", does: "Never reached." }); m.edges.push({ from: "orphan", to: "END", when: "always", stop: "x" }); }, /^MP2 step orphan is never reached/);
  breaks((m) => { m.edges = m.edges.filter((/** @type {any} */ e) => e.from !== "write"); m.edges.push({ from: "write", to: "write", when: "again" }); }, /^MP2 from step write the run can never end/);
});

test("MP3: the first line that holds wins, so always comes last and no condition is listed twice", () => {
  breaks((m) => { m.edges.splice(1, 0, { from: "ask", to: "write", when: "always" }); }, /^MP3 step ask: the line marked always is not last/);
  breaks((m) => { m.edges[2].when = "approved"; }, /^MP3 step ask lists a condition twice/);
});

test("MP4: a way back without a condition never leaves the loop", () => {
  breaks((m) => { m.edges = [{ from: "work", to: "ask", when: "always" }, { from: "ask", to: "work", when: "always" }, { from: "write", to: "END", when: "always", stop: "done" }]; m.nodes[1].who = "agent"; delete m.nodes[1].gate; delete m.nodes[1].passes; }, /^MP4 step (work|ask) is on a way back made only of lines marked always/);
});

test("MP5: a step that asks a person needs a line for nobody answering", () => {
  breaks((m) => { m.edges = m.edges.filter((/** @type {any} */ e) => e.when !== "waiting"); }, /^MP5 step ask asks a person/);
});

test("MP6: nothing with a side effect before the gate, and no side effect twice unless it is safe to repeat", () => {
  breaks((m) => { m.edges.unshift({ from: "work", to: "write", when: "in_a_hurry" }); }, /^MP6 step write has a side effect and can be reached without passing a gate/);
  breaks((m) => { m.edges[4] = { from: "write", to: "work", when: "more" }; m.edges.push({ from: "write", to: "END", when: "always", stop: "done_written" }); }, /^MP6 step write has a side effect and can run twice/);
  const m = sound(); m.edges[4] = { from: "write", to: "work", when: "more" }; m.edges.push({ from: "write", to: "END", when: "always", stop: "done_written" }); m.nodes[2].repeatable = true;
  assert.ok(!mapProblems(m).some((x) => /^MP6/.test(x)), "marked repeatable, it may");
});

test("MP6 (R-6): a side effect in a map with no gate at all, or after a gate's refusing line, is named; a gate says which of its lines pass", () => {
  breaks((m) => { delete m.nodes[1].gate; delete m.nodes[1].passes; }, /^MP6 step write has a side effect and can be reached without passing a gate/);
  breaks((m) => { m.edges[2].to = "write"; m.walks[1].takes = ["rejected"]; }, /^MP6 step write has a side effect and can be reached without passing a gate/);
  breaks((m) => { delete m.nodes[1].passes; }, /^MP1 step ask is a gate and names no passing condition/);
  breaks((m) => { m.nodes[1].passes = ["approve"]; }, /^MP1 step ask passes on "approve", which is not one of its lines/);
  // a gate at the start is still reached without passing anything
  breaks((m) => { m.start = "ask"; m.edges[2].to = "write"; m.walks = [{ name: "a", takes: ["approved"], ends: "done_written" }, { name: "b", takes: ["rejected"], ends: "done_written" }, { name: "c", takes: ["waiting"], ends: "awaiting_human" }]; m.edges.shift(); m.nodes.shift(); }, /^MP6 step write .*without passing a gate/);
});

test("MP7: a walk ends where it says, uses every answer, and the walks together take every line", () => {
  breaks((m) => { m.walks[0].ends = "somewhere_else"; }, /^MP7 walk "yes" ends done_written, not somewhere_else/);
  breaks((m) => { m.walks[0].takes = ["approved", "approved"]; }, /^MP7 walk "yes": .*answers left over/);
  breaks((m) => { m.walks.pop(); }, /^MP7 no walk takes the line ask to END \(waiting\)/);
  const r = walkMap(sound(), ["rejected", "approved"]);
  assert.deepEqual(r.frames.filter((f) => f.kind === "node").map((f) => f.node), ["work", "ask", "work", "ask", "write"]);
  assert.equal(r.reason, "done_written");
});

test("MP1, MP3, MP4 (R-7): `always` has one spelling; a synonym or another letter case is refused, so a loop cannot hide behind it", () => {
  for (const w of ["Always", "ALWAYS", " always", "otherwise", "else", "true", "default"]) {
    breaks((m) => { m.edges[2].when = w; }, new RegExp(`^MP1 the line ask to work is marked "${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }
  // the reviewer's map: ask loops back on "Always", and the walk takes it; refused before MP3 or MP4 could miss it
  breaks((m) => { m.edges = [{ from: "work", to: "ask", when: "always" }, { from: "ask", to: "work", when: "Always" }, { from: "ask", to: "write", when: "never" }, { from: "ask", to: "END", when: "waiting", stop: "x" }, { from: "write", to: "END", when: "always", stop: "done" }]; m.walks = [{ name: "w", takes: ["Always", "never"], ends: "done" }]; }, /^MP1 .*"Always"/);
});

test("MP1 (R-7): a step named END, an empty label, title or question, and a name that is not lowercase are refused", () => {
  breaks((m) => { m.nodes[0].name = "END"; m.start = "END"; m.edges[0].from = "END"; m.edges[2].to = "END"; }, /^MP1 .*END is where a run stops/);
  breaks((m) => { m.nodes[1].label = " "; }, /^MP1 step ask has no label/);
  breaks((m) => { m.title = ""; }, /^MP1 the map has no title/);
  breaks((m) => { m.question = ""; }, /^MP1 the map has no question/);
  breaks((m) => { m.name = "Tiny Map"; }, /^MP1 name must be lowercase/);
  breaks((m) => { m.nodes[0].does = "x".repeat(133); }, /^MP1 step work: say what it does in at most 132/);
  assert.deepEqual(mapProblems((() => { const m = sound(); m.nodes[0].does = "x".repeat(132); return m; })()), [], "132 characters is allowed");
});

test("MP4 (R-7): a step looping on itself with always is named, and the message no longer says the run can never leave", () => {
  breaks((m) => { m.edges.splice(0, 1, { from: "work", to: "ask", when: "ready" }, { from: "work", to: "work", when: "always" }); m.walks.forEach((/** @type {any} */ w) => { w.takes = ["ready", ...w.takes.flatMap((/** @type {string} */ t) => t === "rejected" ? [t, "ready"] : [t])]; }); }, /^MP4 step work is on a way back made only of lines marked always/);
  // approved leaves first, so the run can leave; the way back still needs a condition
  const m = sound(); m.edges[2].when = "always"; m.edges.splice(3, 1); m.edges.splice(2, 0, { from: "ask", to: "END", when: "waiting", stop: "awaiting_human" });
  const p = mapProblems(m);
  assert.ok(p.some((x) => /^MP4 step (work|ask) is on a way back made only of lines marked always: give one of them a condition/.test(x)), p.join(" | "));
  assert.ok(!p.some((x) => /could never leave/.test(x)), "no false message");
});

test("MP5 (R-7): a person step's waiting line must reach END without passing that step again; another line to END is not waiting", () => {
  breaks((m) => { const w = m.edges.find((/** @type {any} */ e) => e.when === "waiting"); w.to = "work"; delete w.stop; m.walks = m.walks.filter((/** @type {any} */ x) => x.name !== "nobody"); }, /^MP5 step ask: the line for "waiting" comes back to ask/);
  breaks((m) => { const w = m.edges.find((/** @type {any} */ e) => e.when === "waiting"); w.when = "cancelled"; m.walks[2].takes = ["cancelled"]; }, /^MP5 step ask asks a person and has no line for "waiting"/);
});

test("MP8: when the text a map covers changes, the map is stale until someone re-reads and confirms it; a section is watched alone", () => {
  const root = mkdtempSync(join(tmpdir(), "ath-maps-"));
  spawnSync("git", ["init", "-q"], { cwd: root }); // MP9 lists files with Git (R-5)
  mkdirSync(join(root, "maps"));
  writeFileSync(join(root, "src.md"), "# Title\n\nintro\n\n## Steps\n\n1. work\n2. ask\n\n## Other\n\nnotes\n");
  writeFileSync(join(root, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: [], exempt: [] }));
  const m = sound(); m.covers = [{ file: "src.md", section: "## Steps" }];
  const save = () => writeFileSync(join(root, "maps", "tiny.json"), JSON.stringify(m));
  save();
  assert.ok(problems(root).some((p) => /MP8 src\.md changed since this map was last confirmed/.test(p)), "never confirmed");
  m.seen = { digest: digestOf(m, root), by: "a reader" }; save();
  assert.deepEqual(problems(root), []);
  writeFileSync(join(root, "src.md"), readFileSync(join(root, "src.md"), "utf8").replace("notes", "other notes"));
  assert.deepEqual(problems(root), [], "another section changed: this map is not disturbed");
  writeFileSync(join(root, "src.md"), readFileSync(join(root, "src.md"), "utf8").replace("2. ask", "2. ask\n3. write"));
  const stale = problems(root);
  assert.ok(stale.length === 1 && /tiny: MP8 .*confirm tiny --by/.test(stale[0]), stale.join(" | "));
  m.seen = { digest: digestOf(m, root), by: "" }; save();
  assert.ok(problems(root).some((p) => /MP8 nobody is named/.test(p)));
});

test("MP8 (R-1): a watched section ends at the next real heading of its level or higher; a # line in a code block or a comment is not a heading; a heading found twice is refused", () => {
  const root = mkdtempSync(join(tmpdir(), "ath-maps-"));
  spawnSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(join(root, "maps"));
  writeFileSync(join(root, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: [], exempt: [] }));
  const m = sound(); m.covers = [{ file: "src.md", section: "## Steps" }];
  /** @param {string} body the text of the source; returns the problems after it is confirmed, then edited by `edit` @param {(s: string) => string} edit */
  const afterEdit = (body, edit) => {
    writeFileSync(join(root, "src.md"), body);
    m.seen = { digest: digestOf(m, root), by: "a reader" };
    writeFileSync(join(root, "maps", "tiny.json"), JSON.stringify(m));
    assert.deepEqual(problems(root), [], "confirmed");
    writeFileSync(join(root, "src.md"), edit(body));
    return problems(root);
  };
  const stale = (/** @type {string[]} */ p) => p.some((x) => /tiny: MP8 src\.md changed since/.test(x));
  const step2 = (/** @type {string} */ s) => s.replace("2. ask", "2. sign it yourself");
  // the trap the reviewer used, and its nearest other spellings: a tilde fence, a longer fence, an indented fence, an HTML comment
  for (const block of ["```sh\n# run from the top\n```", "~~~\n# run from the top\n~~~", "````md\n```\n# run from the top\n```\n````", "   ```\n# run from the top\n   ```", "<!--\n# run from the top\n-->"]) {
    assert.ok(stale(afterEdit(`# Title\n\n## Steps\n${block}\n1. work\n2. ask\n\n## Other\n\nnotes\n`, step2)), `the step after ${JSON.stringify(block)} is still watched`);
  }
  // a deeper heading does not end the section; a higher one does
  assert.ok(stale(afterEdit("## Steps\n### detail\n1. work\n2. ask\n# Next\n", step2)), "a ### inside a ## section is part of it");
  assert.deepEqual(afterEdit("## Steps\n1. work\n# Next\n2. ask\n", step2), [], "a # heading ends a ## section");
  // a fenced copy of the heading earlier in the file is not the section; a real second copy is refused, not guessed
  assert.ok(stale(afterEdit("# Title\n```md\n## Steps\nan example\n```\n## Steps\n1. work\n2. ask\n", step2)), "the real section is watched, not the example");
  writeFileSync(join(root, "src.md"), "## Steps\n1. work\n2. ask\n## Steps\n1. other\n");
  assert.ok(problems(root).some((x) => /MP8 .*src\.md has the heading "## Steps" 2 times/.test(x)), problems(root).join(" | "));
  // a section that is not a heading line is refused
  m.covers = [{ file: "src.md", section: "Steps" }];
  assert.throws(() => digestOf(m, root), /is not a Markdown heading/);
});

test("MP9 (VB-2): a path Git would quote (non-ASCII, a tab, a quote) is still a key file; the listing used by touched reads it as written", { skip: process.platform === "win32" ? "a tab cannot be in a Windows file name" : false }, () => {
  const root = mkdtempSync(join(tmpdir(), "ath-maps-"));
  spawnSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(join(root, "maps"));
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  writeFileSync(join(root, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: [".github/workflows/*.yml"], exempt: [] }));
  const names = ["déploy.yml", "tab\tx.yml", 'q"uote.yml', "with space.yml"];
  for (const n of names) writeFileSync(join(root, ".github", "workflows", n), "name: deploy\n");
  const p = problems(root);
  for (const n of names) assert.ok(p.some((x) => x.startsWith(`MP9 .github/workflows/${n} is a key file`)), `${JSON.stringify(n)} is named: ${p.join(" | ")}`);
  spawnSync("git", ["add", "-A"], { cwd: root });
  assert.deepEqual(gitPaths(root, ["diff", "--cached", "--name-only"]).filter((f) => f.startsWith(".github/")).sort(), names.map((n) => `.github/workflows/${n}`).sort(), "git diff -z, split on NUL");
});

test("MP1 (VB-5, VB-6, VB-7): a condition is one lowercase word; a gate that passes on always or on every line is refused; paths and types are checked", () => {
  // VB-5: punctuation and look-alike letters cannot dodge the rule for always
  for (const w of ["always.", "always!", "Always (no matter what)", "\u0430lways", "every time"]) breaks((m) => { m.edges[0].when = w; }, /^MP1 the line work to ask .*one lowercase word/);
  // VB-6: a gate that never refuses
  breaks((m) => { m.nodes[1].passes = ["approved", "rejected", "waiting"]; }, /^MP1 step ask is a gate that passes on every line/);
  breaks((m) => { m.edges.splice(1, 0, { from: "ask", to: "write", when: "always" }); m.edges = m.edges.filter((/** @type {any} */ e) => !(e.from === "ask" && e.when === "approved")); m.nodes[1].passes = ["always"]; }, /^MP1 step ask is a gate that passes on always/);
  // VB-7: paths
  for (const f of ["../../etc/hostname", "/etc/hostname", "./maps/tiny.json", "docs/../maps/x.json", "C:/x.md", "\\\\server\\x.md"]) breaks((m) => { m.covers = [{ file: f }]; }, /^MP1 covers /);
  // VB-7: types
  breaks((m) => { m.nodes[1].gate = "no"; }, /^MP1 step ask: gate must be true or false/);
  breaks((m) => { m.nodes[2].effect = 1; }, /^MP1 step write: effect must be true or false/);
  breaks((m) => { m.nodes[2].repeatable = "yes"; }, /^MP1 step write: repeatable must be true or false/);
  breaks((m) => { m.nodes[0].does = 12345; }, /^MP1 step work: say what it does/);
  assert.deepEqual(mapProblems(sound()), [], "the sound map still holds");
});

test("MP8 (VB-1): a # line inside an HTML block or an open HTML element is not a heading; the section runs on (err late)", () => {
  const root = mkdtempSync(join(tmpdir(), "ath-maps-"));
  spawnSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(join(root, "maps"));
  writeFileSync(join(root, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: [], exempt: [] }));
  const m = sound(); m.covers = [{ file: "src.md", section: "## Steps" }];
  /** @param {string} body @param {(s: string) => string} edit */
  const afterEdit = (body, edit) => {
    writeFileSync(join(root, "src.md"), body);
    m.seen = { digest: digestOf(m, root), by: "a reader" };
    writeFileSync(join(root, "maps", "tiny.json"), JSON.stringify(m));
    assert.deepEqual(problems(root), [], "confirmed");
    writeFileSync(join(root, "src.md"), edit(body));
    return problems(root);
  };
  const stale = (/** @type {string[]} */ p) => p.some((x) => /tiny: MP8 src\.md changed since/.test(x));
  const step2 = (/** @type {string} */ s) => s.replace("2. ask", "2. sign it yourself");
  const blocks = [
    "<details><summary>CI notes</summary>\n# run from the top\n</details>", // the verifier's trap
    "<details>\n\n# run from the top\n\n</details>", // blank lines: GitHub renders a heading, but inside the element
    "<DETAILS>\n# run from the top\n</DETAILS>",
    "<pre>\n# run from the top\n</pre>",
    "<pre>\n\n# run from the top\n\n</pre>",
    "<div>\n# x\n</div>",
    "  <div>\n# x\n</div>",
    "<div>\n<div>\n</div>\n# x\n</div>", // nested: the outer one is still open
    "<div\n  class=\"note\">\n# x\n</div>", // an open tag over two lines
    "<script>\n# x\n</script>",
    "<script>\nconst s = \"</div>\";\n# x\n</script>",
    "<style>\n# x\n</style>",
    "<textarea>\n# x\n</textarea>",
    "<span>note</span>\n# x", // a line starting with a tag opens an HTML block that runs to the next blank line
    "</div>\n# x",
    "<!-- one line -->\n<div>\n# x\n</div>",
    "<details>\n```sh\n# x\n```\n</details>", // a fence inside HTML
    "<details>\n<!-- c -->\n# x\n</details>",
    "<?php\n# x\n?>",
    "<![CDATA[\n# x\n]]>",
    "<!DOCTYPE html\n# x\n>",
    "<details>\n# x unclosed to the end", // never closed: the section runs to the end
  ];
  for (const block of blocks) {
    assert.ok(stale(afterEdit(`# Title\n\n## Steps\n${block}\n1. work\n2. ask\n`, step2)), `the step after ${JSON.stringify(block)} is still watched`);
  }
  // a real heading still ends the section: after a closed element, after a blank line, and with tags only in code spans
  for (const before of ["<details>\nx\n</details>\n", "<pre>\n# x\n</pre>", "<span>note</span>\n", "use `<details>` and `<pre>` here", "<!-- c -->", "<br>\n", "<?php x ?>"]) {
    assert.deepEqual(afterEdit(`## Steps\n1. work\n${before}\n# Next\n2. ask\n`, step2), [], `a # heading after ${JSON.stringify(before)} ends the section`);
  }
  // front matter is not a heading either
  assert.ok(stale(afterEdit("---\n# x\n---\n## Steps\n1. work\n2. ask\n", step2)), "front matter");
});

test("MP9: a key file with no map is named; an exemption needs a reason; this repository covers every key file", () => {
  const root = mkdtempSync(join(tmpdir(), "ath-maps-"));
  spawnSync("git", ["init", "-q"], { cwd: root });
  for (const f of ["maps/x", ".github/workflows/x", "skills/demo/x"]) mkdirSync(dirname(join(root, f)), { recursive: true });
  writeFileSync(join(root, ".github", "workflows", "deploy.yml"), "name: deploy\n");
  writeFileSync(join(root, "skills", "demo", "SKILL.md"), "---\nname: demo\n---\n");
  /** @param {any[]} exempt */
  const index = (exempt) => writeFileSync(join(root, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: ["skills/*/SKILL.md", ".github/workflows/*.yml"], exempt }));
  index([]);
  const p = problems(root);
  assert.ok(p.some((x) => /^MP9 \.github\/workflows\/deploy\.yml is a key file/.test(x)) && p.some((x) => /^MP9 skills\/demo\/SKILL\.md is a key file/.test(x)), p.join(" | "));
  index([{ file: ".github/workflows/deploy.yml", reason: "" }, { file: "skills/demo/SKILL.md", reason: "A stub with one step: nothing to walk." }]);
  assert.deepEqual(problems(root), ["MP9 .github/workflows/deploy.yml is exempt without a reason"]);
  assert.deepEqual(problems(), [], "this repository: every law, every digest, every key file");
});

test("MP9 (R-5): outside Git nothing passes; .yaml is a key file; an exemption names a real key file and gives a reason of at least 12 characters; a file is not both covered and exempt", () => {
  const nogit = mkdtempSync(join(tmpdir(), "ath-maps-"));
  mkdirSync(join(nogit, "maps"));
  writeFileSync(join(nogit, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: [".github/workflows/*.yml"], exempt: [] }));
  assert.ok(problems(nogit).some((x) => /^MP9 could not list the files .*Git/.test(x)), problems(nogit).join(" | "));
  const root = mkdtempSync(join(tmpdir(), "ath-maps-"));
  spawnSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(join(root, ".github", "workflows"), { recursive: true }); mkdirSync(join(root, "maps"));
  writeFileSync(join(root, ".github", "workflows", "deploy.yaml"), "name: deploy\n");
  writeFileSync(join(root, "src.md"), "steps\n");
  /** @param {any[]} exempt @param {any[]} [maps] */
  const repo = (exempt, maps = []) => { writeFileSync(join(root, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: [".github/workflows/*.yml", ".github/workflows/*.yaml"], exempt })); for (const m of maps) writeFileSync(join(root, "maps", `${m.name}.json`), JSON.stringify(m)); return problems(root); };
  assert.ok(repo([]).some((x) => /^MP9 \.github\/workflows\/deploy\.yaml is a key file/.test(x)));
  assert.deepEqual(repo([{ file: ".github/workflows/deploy.yaml", reason: "x".repeat(12) }]), [], "12 characters is a reason");
  assert.deepEqual(repo([{ file: ".github/workflows/deploy.yaml", reason: "x".repeat(11) }]), ["MP9 .github/workflows/deploy.yaml is exempt without a reason"]);
  assert.ok(repo([{ file: ".github/workflows/gone.yaml", reason: "nothing to walk here" }]).some((x) => /^MP9 \.github\/workflows\/gone\.yaml is exempt but does not exist/.test(x)));
  assert.ok(repo([{ file: "src.md", reason: "nothing to walk here" }]).some((x) => /^MP9 src\.md is exempt but matches no key pattern/.test(x)));
  const m = sound(); m.covers = [{ file: ".github/workflows/deploy.yaml" }]; m.seen = { digest: "", by: "a reader" };
  writeFileSync(join(root, "maps", "tiny.json"), JSON.stringify(m)); m.seen.digest = digestOf(m, root);
  assert.deepEqual(repo([], [m]), []);
  assert.ok(repo([{ file: ".github/workflows/deploy.yaml", reason: "nothing to walk here" }], [m]).includes("MP9 .github/workflows/deploy.yaml is both covered by a map and exempt"));
  writeFileSync(join(root, "maps", "index.json"), "{");
  assert.ok(problems(root).some((x) => /^MP9 maps\/index\.json is not valid JSON/.test(x)));
  spawnSync(process.execPath, ["-e", "require('fs').rmSync(process.argv[1])", join(root, "maps", "index.json")]);
  assert.ok(problems(root).some((x) => /^MP9 maps\/index\.json is missing/.test(x)));
});

test("MP1 (R-5, R-17): an empty covers, a map that watches the maps, and a map with no steps are refused by name, never by a stack trace", () => {
  breaks((m) => { m.covers = []; }, /^MP1 covers is empty/);
  breaks((m) => { m.covers = [{ file: "maps/tiny.json" }]; }, /^MP1 covers maps\/tiny\.json: a map may not watch the maps/);
  breaks((m) => { delete m.nodes; }, /^MP1 nodes must be a list/);
  breaks((m) => { m.edges = "none"; }, /^MP1 edges must be a list/);
  breaks((m) => { m.covers = [{ section: "## x" }]; }, /^MP1 covers: each entry names a file/);
  const root = mkdtempSync(join(tmpdir(), "ath-maps-"));
  spawnSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(join(root, "maps"));
  writeFileSync(join(root, "maps", "index.json"), JSON.stringify({ format: "ath-maps/v1", key: [], exempt: [] }));
  writeFileSync(join(root, "maps", "broken.json"), "{ not json");
  assert.ok(problems(root).some((x) => /^MP1 maps\/broken\.json is not valid JSON/.test(x)), problems(root).join(" | "));
});

test("MP7 (R-14, R-17): a walk is not cut at a fixed length: 31 times round a loop reaches its end", () => {
  const m = sound();
  m.walks.push({ name: "long", takes: [...Array(31).fill("rejected"), "approved"], ends: "done_written" });
  assert.deepEqual(mapProblems(m), []);
  assert.equal(walkMap(m, m.walks[3].takes).reason, "done_written");
});

test("MP8 on commit (R-3, R-10, W-6): the files the recipe names run the protocol in a fresh repository, hooks included, and the hook checks what is staged, not the working tree", { skip: process.platform === "win32" ? "the hooks are POSIX sh" : false }, () => {
  // no Git variable of an outer hook may steer the scratch repository
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const root = mkdtempSync(join(tmpdir(), "ath-port-"));
  /** @param {string[]} a */
  const git = (a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: root, encoding: "utf8", env });
  /** @param {string[]} a */
  const maps = (a) => spawnSync(process.execPath, [join(root, "tools", "maps.mjs"), ...a], { cwd: root, encoding: "utf8", env });
  git(["init", "-q", "-b", "main"]);
  // the recipe, as the documentation states it
  const recipe = read("docs/MAPS.md"), page = read("docs/maps.html");
  for (const f of [...PORTABLE.protocol, ...PORTABLE.drawing]) {
    assert.ok(recipe.includes(`\`${f}\``) && page.includes(`<code>${f}</code>`), `MAPS.md and maps.html name ${f}`);
    if (f.endsWith("/")) for (const x of readdirSync(join(REPO, f))) copyFileSync(join(REPO, f, x), (mkdirSync(join(root, f), { recursive: true }), join(root, f, x)));
    else { mkdirSync(dirname(join(root, f)), { recursive: true }); copyFileSync(join(REPO, f), join(root, f)); }
  }
  for (const h of readdirSync(join(root, "tools", "hooks"))) chmodSync(join(root, "tools", "hooks", h), 0o755);
  mkdirSync(join(root, "maps"));
  writeFileSync(join(root, "RELEASE.md"), "# Release\n\n## Steps\n\n1. work\n2. ask\n\n## Notes\n");
  // VB-12: the index and the map are the JSON blocks of MAPS.md, copied as they are; the exempt file exists
  const blocks = [...recipe.slice(recipe.indexOf("## Use it in another repository")).matchAll(/```json\n([\s\S]*?)\n {3}```/g)].map((x) => x[1]);
  assert.equal(blocks.length >= 2, true, "MAPS.md shows the index and one complete map");
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  writeFileSync(join(root, ".github", "workflows", "lint.yml"), "name: lint\n");
  writeFileSync(join(root, "maps", "index.json"), blocks[0] + "\n");
  writeFileSync(join(root, "maps", "release.json"), blocks[1] + "\n");
  assert.equal(maps(["confirm", "release", "--by", "a reader"]).status, 0);
  assert.equal(maps(["check"]).status, 0, maps(["check"]).stderr);
  const draw = maps(["draw"]);
  assert.equal(draw.status, 0, draw.stderr);
  assert.match(readFileSync(join(root, "docs", "assets", "maps", "release.svg"), "utf8"), /^<svg[^>]*viewBox/);
  git(["config", "core.hooksPath", "tools/hooks"]);
  git(["add", "-A"]);
  const first = git(["commit", "-q", "-m", "release map"]);
  assert.equal(first.status, 0, first.stderr);
  assert.match(git(["log", "-1", "--format=%B"]).stdout, /^Maps: release$/m, "the second hook names the map");
  // R-3: a breaking edit is staged, then the working file is put back; the commit must still be refused
  writeFileSync(join(root, "RELEASE.md"), read2(root, "RELEASE.md").replace("2. ask", "2. sign it yourself"));
  git(["add", "RELEASE.md"]);
  git(["show", "HEAD:RELEASE.md"]).stdout && writeFileSync(join(root, "RELEASE.md"), git(["show", "HEAD:RELEASE.md"]).stdout);
  const staged = git(["commit", "-q", "-m", "sneak"]);
  assert.notEqual(staged.status, 0, "the staged edit is what is committed, so it is what is checked");
  assert.match(staged.stderr, /release: MP8 RELEASE\.md changed/);
  // the other way round: a broken working file that is not staged does not block a good commit
  git(["reset", "-q", "RELEASE.md"]);
  writeFileSync(join(root, "NOTES.md"), "unrelated\n");
  git(["add", "NOTES.md"]);
  writeFileSync(join(root, "RELEASE.md"), read2(root, "RELEASE.md").replace("2. ask", "2. sign it yourself"));
  const clean = git(["commit", "-q", "-m", "notes"]);
  assert.equal(clean.status, 0, clean.stderr);
  // VB-12: a merge that needs no conflict resolution runs pre-merge-commit, which checks what the merge commits
  git(["checkout", "-q", "-B", "side"]);
  writeFileSync(join(root, "RELEASE.md"), read2(root, "RELEASE.md").replace("2. ask", "2. sign it yourself"));
  git(["add", "RELEASE.md"]);
  assert.equal(git(["commit", "-q", "--no-verify", "-m", "break on a branch, hook skipped"]).status, 0);
  git(["checkout", "-q", "main"]);
  writeFileSync(join(root, "OTHER.md"), "other\n");
  git(["add", "OTHER.md"]);
  git(["commit", "-q", "--no-verify", "-m", "other"]);
  const merge = git(["merge", "--no-ff", "-q", "-m", "merge side", "side"]);
  assert.notEqual(merge.status, 0, "the merge is refused");
  assert.match(merge.stderr, /release: MP8 RELEASE\.md changed/);
  git(["merge", "--abort"]);
});

test("MP8 in CI (R-4): the summary says it could not tell when the base commit is all zeros, empty or not in the clone, and it lists every exemption a change adds or removes", () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  for (const base of ["0000000000000000000000000000000000000000", "", "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"]) {
    const r = spawnSync(process.execPath, [join(REPO, "tools", "maps.mjs"), "touched", "--base", base, "--summary"], { cwd: REPO, encoding: "utf8", env });
    assert.equal(r.status, 1, `base "${base}"`);
    assert.match(r.stdout, /Could not tell which maps this change touches/, `base "${base}"`);
    assert.doesNotMatch(r.stdout, /touches no mapped/);
  }
  const before = { format: "ath-maps/v1", key: ["a/*.yml"], exempt: [{ file: "a/x.yml", reason: "one step, nothing to walk" }] };
  const after = { format: "ath-maps/v1", key: ["a/*.yml", "b/*.yaml"], exempt: [{ file: "a/y.yml", reason: "nothing to walk here" }] };
  assert.deepEqual(indexChanges(before, after), ["Exempt from now on: `a/y.yml`, because: nothing to walk here", "No longer exempt: `a/x.yml`", "New key pattern: `b/*.yaml`"]);
  assert.deepEqual(indexChanges(after, after), []);
  assert.deepEqual(indexChanges(null, after).length, 3, "a new index lists all it exempts and keys");
});

test("MP7, MP8: the drawing shows every step and every line of its map, and a commit that changes a covered file touches that map", () => {
  for (const m of loadMaps()) {
    const svg = mapSvg(m).markup;
    assert.deepEqual([...svg.matchAll(/class="mn" data-node="([^"]+)"/g)].map((x) => x[1]), m.nodes.map((n) => n.name), m.name);
    assert.deepEqual([...svg.matchAll(/data-from="([^"]+)" data-to="([^"]+)" data-when="([^"]+)"/g)].map((x) => x.slice(1).join(">")), m.edges.map((e) => [e.from, e.to, e.when].join(">")), m.name);
    for (const e of m.edges) if (e.stop) assert.ok(svg.includes(`END · ${e.stop}`), `${m.name}: ${e.stop}`);
  }
  assert.deepEqual(touched(["skills/test-harness/SKILL.md", "README.md"]).map((m) => m.name), ["the-loop"]);
  assert.deepEqual(touched(["maps/ci-gate.json"]).map((m) => m.name), ["ci-gate"]);
  assert.deepEqual(touched(["docs/guide.html"]), []);
});
