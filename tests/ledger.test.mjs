// @ts-check
// Local laws of the evidence element: EV1-EV7.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countsOf, currentRev, groupJUnit, mutationScore, readMutationElements, readPitXml, scanProof, statementInSources, verdictOf } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { fixture, tmp } from "./helpers.mjs";

const known = new Set(["C1.a", "C1.b", "C1.c", "C2.a", "K1"]);

test("EV1: zero cases is an error, never a pass", () => {
  assert.equal(verdictOf([]), "error");
});

test("EV2: the worst case decides: error over fail over skipped over pass", () => {
  /** @param {string[]} s */
  const v = (s) => verdictOf(s.map((status) => ({ name: "t", status })));
  assert.equal(v(["pass", "pass"]), "pass");
  assert.equal(v(["pass", "skipped"]), "skipped");
  assert.equal(v(["pass", "skipped", "fail"]), "fail");
  assert.equal(v(["fail", "error", "pass"]), "error");
  assert.deepEqual(countsOf([{ name: "a", status: "pass" }, { name: "b", status: "fail" }, { name: "c", status: "skipped" }]), { total: 3, pass: 1, fail: 1, error: 0, skipped: 1 });
});

test("EV3 (Python): a real pytest + Hypothesis report is grouped by the obligations its test names cite", () => {
  const g = groupJUnit(fixture("pytest-hypothesis.real.xml"), { known });
  assert.equal(g.total, 6);
  assert.deepEqual([...g.byTarget.keys()].sort(), ["C1.a", "C1.b", "C1.c", "C2.a", "K1"]);
  assert.equal((g.byTarget.get("C2.a") ?? []).length, 2, "both parametrised cases; their ids in brackets ([ends-before]) are not citations");
  assert.deepEqual(g.unknown, []);
  assert.deepEqual(g.uncited, []);
  for (const cases of g.byTarget.values()) assert.equal(verdictOf(cases), "pass");
});

test("EV3 (Java): a Surefire-layout report: failure, @Disabled skip, uncited helper; CDATA is never read as a test case", () => {
  const g = groupJUnit(fixture("surefire-junit5.handwritten.xml"), { known });
  assert.equal(g.total, 6);
  assert.equal(verdictOf(g.byTarget.get("C1.a") ?? []), "pass");
  assert.equal(verdictOf(g.byTarget.get("C1.c") ?? []), "fail");
  assert.equal(verdictOf(g.byTarget.get("K1") ?? []), "skipped", "a disabled test is not a pass");
  assert.equal(g.uncited.length, 1);
  assert.deepEqual(g.unknown, [], "C9.z appears only inside CDATA");
});

test("EV7: an identifier-style name with an unknown claim is not a citation; a known claim with an unknown suffix is refused", () => {
  const g = groupJUnit(fixture("gradle-junit5.handwritten.xml"), { known });
  assert.deepEqual([...g.byTarget.keys()].sort(), ["C1.a", "C1.b"]);
  assert.deepEqual(g.unknown, [], "SHA256_hash__ is a name, not a citation");
  assert.equal(g.uncited.length, 1);
  const typo = groupJUnit('<testsuite><testcase name="test_C1_zz__typo" classname="t"/></testsuite>', { known });
  assert.deepEqual(typo.unknown, ["C1.zz"]);
  const explicit = groupJUnit('<testsuite><testcase name="[X9.a] deliberate" classname="t"/></testsuite>', { known });
  assert.deepEqual(explicit.unknown, ["X9.a"], "a bracket citation is never silently ignored");
});

test("JU6: pytest record_property('claim', ...) is read as a citation; suite-level properties are not", () => {
  const xml = '<testsuite><properties><property name="claim" value="C2.a"/></properties><testcase name="test_plain" classname="t"><properties><property name="claim" value="C1.a, C1.b"/></properties></testcase></testsuite>';
  const g = groupJUnit(xml, { known });
  assert.deepEqual([...g.byTarget.keys()].sort(), ["C1.a", "C1.b"]);
});

test("EV4: a forced target takes every case in the report", () => {
  const g = groupJUnit(fixture("gradle-junit5.handwritten.xml"), { known, forcedTarget: "C2.a" });
  assert.equal((g.byTarget.get("C2.a") ?? []).length, 3);
});

test("EV5 (Java, PIT): only KILLED is a kill; timeouts and uncovered mutants count against the score", () => {
  const m = readPitXml(fixture("pit-mutations.handwritten.xml"));
  assert.ok(m.ok);
  if (!m.ok) return;
  assert.deepEqual(m.totals, { killed: 2, survived: 1, timeout: 1, no_coverage: 1, invalid: 1, ignored: 0, pending: 0 });
  assert.equal(mutationScore(m.totals), 2 / 5);
  assert.deepEqual(m.kills_by_target, { K1: 1, "C1.a": 1 });
  assert.equal(m.survivors.length, 3);
  assert.equal(m.survivors[0].mutator, "ConditionalsBoundaryMutator");
  assert.equal(readPitXml("<mutations></mutations>").ok, false, "no mutants is not a score");
  assert.equal(readPitXml("<html>report</html>").ok, false);
});

test("EV5 (Stryker family): the same counting rule on mutation-testing-elements JSON", () => {
  const doc = { schemaVersion: "2", thresholds: { high: 80, low: 60 }, testFiles: { "t.js": { tests: [{ id: "1", name: "[C1.a] rejects overlap" }] } }, files: { "s.js": { language: "javascript", source: "", mutants: [
    { id: "1", mutatorName: "EqualityOperator", status: "Killed", killedBy: ["1"], location: { start: { line: 3, column: 1 }, end: { line: 3, column: 2 } } },
    { id: "2", mutatorName: "EqualityOperator", status: "Timeout", location: { start: { line: 4, column: 1 }, end: { line: 4, column: 2 } } },
    { id: "3", mutatorName: "BlockStatement", status: "NoCoverage", location: { start: { line: 5, column: 1 }, end: { line: 5, column: 2 } } },
    { id: "4", mutatorName: "BlockStatement", status: "CompileError", location: { start: { line: 6, column: 1 }, end: { line: 6, column: 2 } } },
  ] } } };
  const m = readMutationElements(doc);
  assert.ok(m.ok);
  if (!m.ok) return;
  assert.equal(mutationScore(m.totals), 1 / 3);
  assert.deepEqual(m.kills_by_target, { "C1.a": 1 });
  assert.equal(readMutationElements({ files: {} }).ok, false);
  assert.equal(mutationScore({ killed: 0, survived: 0, timeout: 0, no_coverage: 0 }), 0, "nothing measured scores zero, not one");
});

test("EV6: a proof source that skips the work is caught, per engine", () => {
  assert.deepEqual(scanProof("lean4", "theorem t : 1 = 1 := by\n  sorry"), ["sorry"]);
  assert.ok(scanProof("lean4", "axiom cheat : False\ntheorem t : 1 = 2 := by exact cheat.elim").includes("axiom"));
  assert.ok(scanProof("verus", "proof fn f() { assume(false); }").length > 0);
  assert.ok(scanProof("verus", "#[verifier::external_body] fn g() {}").length > 0);
  assert.deepEqual(scanProof("lean4", "theorem t : 1 = 1 := rfl"), []);
  assert.deepEqual(scanProof("bend", "proof uses TODO here", ["TODO"]), ["TODO"], "a team can add to the list");
  assert.deepEqual(scanProof("lean4", "by sorry", []), ["sorry"], "and can never shorten it");
});

test("EV8: the revision changes when tracked or untracked content changes, and ignores .harness/", () => {
  const dir = tmp();
  const git = (/** @type {string[]} */ a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
  assert.equal(currentRev(dir), "unversioned");
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "t@example.invalid"]);
  git(["config", "user.name", "t"]);
  writeFileSync(join(dir, "a.txt"), "one\n");
  git(["add", "."]);
  git(["commit", "-q", "-m", "init"]);
  const clean = currentRev(dir);
  assert.match(clean, /^tree\.[0-9a-f]{24}$/);
  mkdirSync(join(dir, ".harness"));
  writeFileSync(join(dir, ".harness", "ledger.jsonl"), "{}\n");
  assert.equal(currentRev(dir), clean, "writing evidence does not move the revision");
  writeFileSync(join(dir, "new.py"), "x = 1\n");
  const d1 = currentRev(dir);
  assert.notEqual(d1, clean, "a new file is part of the code");
  writeFileSync(join(dir, "new.py"), "x = 2\n");
  const d2 = currentRev(dir);
  assert.notEqual(d1, d2, "editing a file git does not track yet must change the revision");
  writeFileSync(join(dir, "a.txt"), "two\n");
  assert.notEqual(currentRev(dir), d2);
});

test("EV8 (X-9): another package's harness files do not move this package's revision; code hidden in its .harness/ does", () => {
  const dir = tmp();
  const git = (/** @type {string[]} */ a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
  git(["init", "-q", "-b", "main"]); git(["config", "user.email", "t@example.invalid"]); git(["config", "user.name", "t"]);
  for (const pkg of ["a", "b"]) { mkdirSync(join(dir, "packages", pkg, ".harness"), { recursive: true }); writeFileSync(join(dir, "packages", pkg, "app.py"), "x = 1\n"); writeFileSync(join(dir, "packages", pkg, ".harness", "contract.json"), "{}\n"); }
  git(["add", "."]); git(["commit", "-q", "-m", "init"]);
  const a = join(dir, "packages", "a");
  const before = currentRev(a);
  const bh = join(dir, "packages", "b", ".harness");
  writeFileSync(join(bh, "MAP.md"), "# map\n");
  writeFileSync(join(bh, "lock.json"), "{}\n");
  mkdirSync(join(bh, "packs", "local"), { recursive: true });
  writeFileSync(join(bh, "packs", "local", "pack.json"), "{}\n");
  assert.equal(currentRev(a), before, "harness map, lock and capture in package b leave package a's evidence alone");
  writeFileSync(join(bh, "impl.py"), "def f(): pass\n");
  assert.notEqual(currentRev(a), before, "a file that is not a harness file is code, wherever it hides");
});

test("EV8 (X-12): a file whose name holds a line break keeps its revision when it is staged", { skip: process.platform === "win32" }, () => {
  const dir = tmp();
  const git = (/** @type {string[]} */ a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
  git(["init", "-q", "-b", "main"]); git(["config", "user.email", "t@example.invalid"]); git(["config", "user.name", "t"]);
  writeFileSync(join(dir, "a.txt"), "one\n");
  git(["add", "."]); git(["commit", "-q", "-m", "init"]);
  writeFileSync(join(dir, "a\nb.py"), "x = 1\n");
  const before = currentRev(dir);
  git(["add", "-A"]);
  assert.equal(currentRev(dir), before, "staging changes nothing");
  writeFileSync(join(dir, "a\nb.py"), "x = 2\n");
  assert.notEqual(currentRev(dir), before, "an edit still moves it");
});

test("EV8 (X-13): in a submodule, ignored build output leaves the revision alone and an untracked source moves it", () => {
  const sub = tmp();
  const dir = tmp();
  const g = (/** @type {string} */ cwd, /** @type {string[]} */ a) => execFileSync("git", ["-c", "protocol.file.allow=always", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  for (const d of [sub, dir]) { g(d, ["init", "-q", "-b", "main"]); g(d, ["config", "user.email", "t@example.invalid"]); g(d, ["config", "user.name", "t"]); }
  writeFileSync(join(sub, "lib.c"), "int f(void) { return 1; }\n");
  writeFileSync(join(sub, ".gitignore"), "build/\n");
  g(sub, ["add", "."]); g(sub, ["commit", "-q", "-m", "sub"]);
  writeFileSync(join(dir, "app.py"), "x = 1\n");
  g(dir, ["add", "."]); g(dir, ["commit", "-q", "-m", "init"]);
  g(dir, ["submodule", "add", "-q", sub, "vendor/lib"]); g(dir, ["commit", "-q", "-m", "add sub"]);
  const lib = join(dir, "vendor", "lib");
  const clean = currentRev(dir);
  mkdirSync(join(lib, "build"));
  writeFileSync(join(lib, "build", "out.o"), "obj 1");
  assert.equal(currentRev(dir), clean, "ignored output in a clean submodule");
  writeFileSync(join(lib, "lib.c"), "int f(void) { return 2; }\n");
  const edited = currentRev(dir);
  assert.notEqual(edited, clean, "a tracked edit in the submodule");
  writeFileSync(join(lib, "build", "out.o"), "obj 2");
  assert.equal(currentRev(dir), edited, "ignored output in an edited submodule");
  writeFileSync(join(lib, "notes.c"), "/* new */\n");
  assert.notEqual(currentRev(dir), edited, "an untracked source in the submodule");
});

test("EV7: pytest parametrize ids in brackets are not citations; a retired kept key is dropped quietly", () => {
  const xml = '<testsuite><testcase classname="t" name="test_C1_a__request[HTTP1.1]"/><testcase classname="t" name="test_C1_b__x[V2.0-True]"/><testcase classname="t" name="[K9] old kept case"/><testcase classname="t" name="test_K9__old_kept_case"/></testsuite>';
  const g = groupJUnit(xml, { known, retired: new Set(["K9"]) });
  assert.deepEqual(g.unknown, [], "[HTTP1.1] and [V2.0-True] are parameters, not obligations");
  assert.deepEqual([...g.byTarget.keys()].sort(), ["C1.a", "C1.b"]);
  assert.equal(g.uncited.length, 2, "cases that cite only a retired key are left out, not refused");
});

test("EV3: an uncited case keeps its verdict, so a failing test nobody cited can be reported", () => {
  const g = groupJUnit('<testsuite><testcase classname="t" name="test_C1_a__x"/><testcase classname="tests.test_more" name="collect"><error message="ImportError"/></testcase></testsuite>', { known });
  assert.deepEqual(g.uncited, [{ name: "tests.test_more › collect", status: "error" }]);
  assert.equal(g.dropped, 0);
});

test("EV5: statuses the reader does not know count against the score, in any letter case", () => {
  const pit = (/** @type {string} */ status, n = 9) => readPitXml(`<mutations><mutation status='KILLED'><killingTest>t</killingTest></mutation>${`<mutation status='${status}'><mutator>x</mutator></mutation>`.repeat(n)}</mutations>`);
  for (const status of ["NOT_STARTED", "STARTED", "RUN_ERROR", "MEMORY_ERROR", "Survived", "SOMETHING_NEW"]) {
    const m = pit(status);
    assert.ok(m.ok);
    if (m.ok) assert.equal(mutationScore(m.totals), 0.1, status);
  }
  const nonViable = pit("NON_VIABLE");
  assert.ok(nonViable.ok && mutationScore(nonViable.totals) === 1, "a mutant that could not be built is not a mutant");
  const el = readMutationElements({ files: { "a.js": { mutants: [{ id: "1", status: "killed" }, { id: "2", status: "survived" }, { id: "3", status: "Pending" }, { id: "4", status: "weird" }] } } });
  assert.ok(el.ok);
  if (el.ok) assert.equal(mutationScore(el.totals), 0.25);
});

test("EV8: staging a file does not move the revision; a large change is hashed in full; a sibling folder counts", () => {
  const dir = tmp();
  const git = (/** @type {string[]} */ a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
  git(["init", "-q", "-b", "main"]); git(["config", "user.email", "t@example.invalid"]); git(["config", "user.name", "t"]);
  mkdirSync(join(dir, "app")); mkdirSync(join(dir, "lib"));
  writeFileSync(join(dir, "app", "a.txt"), "one\n");
  writeFileSync(join(dir, "big.txt"), "x\n".repeat(10));
  git(["add", "."]); git(["commit", "-q", "-m", "init"]);
  writeFileSync(join(dir, "new.py"), "x = 1\n");
  const untracked = currentRev(dir);
  git(["add", "new.py"]);
  assert.equal(currentRev(dir), untracked, "git add changes the index, not the content");
  writeFileSync(join(dir, "big.txt"), Array.from({ length: 300000 }, (_, i) => `line ${i}`).join("\n"));
  const big = currentRev(dir);
  assert.equal(currentRev(dir), big, "stable across calls with a multi-megabyte diff");
  writeFileSync(join(dir, "new.py"), "x = 2\n");
  assert.notEqual(currentRev(dir), big, "a one-character edit still moves the revision beside a huge diff");
  const fromApp = currentRev(join(dir, "app"));
  writeFileSync(join(dir, "lib", "other.py"), "y = 1\n");
  assert.notEqual(currentRev(join(dir, "app")), fromApp, "a change in a sibling folder moves the revision seen from a subfolder");
});

test("EV9: a proof is tied to its statement only when the statement's text is in the proof source", () => {
  const stmt = "theorem no_overlap (s : Schedule) :\n  Built s → NoOverlap s";
  assert.equal(statementInSources(stmt, ["-- file\ntheorem no_overlap (s : Schedule) : Built s → NoOverlap s := by\n  simp"]), true);
  assert.equal(statementInSources(stmt, ["theorem unrelated : True := trivial"]), false);
  assert.equal(statementInSources("  ", ["anything"]), false);
  assert.ok(scanProof("lean4", "@[simp] axiom cheat : False").includes("axiom"));
  assert.ok(scanProof("verus", "assume (false);").length > 0);
  assert.ok(scanProof("dafny", "assume\tfalse;").length > 0);
  assert.ok(scanProof("kani", "use kani::assume; assume(x > 0);").length > 0);
});

test("EV8: the revision follows content, not history: committing changes nothing, a fresh clone agrees, reverting an edit comes back", () => {
  const dir = tmp();
  const git = (/** @type {string[]} */ a, cwd = dir) => execFileSync("git", a, { cwd, encoding: "utf8" });
  git(["init", "-q", "-b", "main"]); git(["config", "user.email", "t@example.invalid"]); git(["config", "user.name", "t"]);
  writeFileSync(join(dir, "a.py"), "x = 1\n");
  const before = currentRev(dir);
  assert.match(before, /^tree\./, "works before the first commit too");
  git(["add", "."]);
  assert.equal(currentRev(dir), before, "staging");
  git(["commit", "-q", "-m", "one"]);
  assert.equal(currentRev(dir), before, "committing the same content");
  mkdirSync(join(dir, ".harness"));
  writeFileSync(join(dir, ".harness", "contract.json"), "{}\n");
  git(["add", "."]); git(["commit", "-q", "-m", "harness only"]);
  assert.equal(currentRev(dir), before, "a commit that touches only .harness/");
  const clone = tmp();
  git(["clone", "-q", dir, join(clone, "c")], clone);
  assert.equal(currentRev(join(clone, "c")), before, "a clean checkout of the same content has the same revision");
  writeFileSync(join(dir, "a.py"), "x = 2\n");
  assert.notEqual(currentRev(dir), before);
  writeFileSync(join(dir, "a.py"), "x = 1\n");
  assert.equal(currentRev(dir), before, "content is all that counts");
});
