// @ts-check
// AT1-AT10: the records only a person or a reviewer can make travel with the code, in .harness/attested.jsonl, so that
// "CI records, CI gates" can still meet a policy obligation, a quarantine and a waiver (fix round E3: W-2, VP-6, VA-7).
// The end-to-end tests use real Git: a "desk" repository where a person (the test switch) works, and a "CI" clone of the
// same commit with no ledger, which runs the harness steps of the shipped GitHub Actions template in order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { REPO, REV, baseContract, cli, failFirst, gateInput, greenLedger, lenient, result, signed, tmp, tty, writeContract } from "./helpers.mjs";
import { decide } from "../skills/test-harness/scripts/lib/gate.mjs";
import { canon } from "../skills/test-harness/scripts/lib/canon.mjs";
import { attestedId, obligationHash, readAttested } from "../skills/test-harness/scripts/lib/attest.mjs";
import { contractHash } from "../skills/test-harness/scripts/lib/contract.mjs";
import { idOf } from "../skills/test-harness/scripts/lib/chain.mjs";
import { revisionOf, revisionOfCommit } from "../skills/test-harness/scripts/lib/ledger.mjs";

const SIGN = { HARNESS_SIGN_NONINTERACTIVE: "1" }; // a person-only act, replayed with the test switch
/** Outside CI, whatever the machine running the tests says. */
const DESK = Object.fromEntries(["CI", "GITHUB_ACTIONS", "GITLAB_CI", "JENKINS_URL", "TF_BUILD", "CIRCLECI", "BUILDKITE", "TEAMCITY_VERSION", "BITBUCKET_BUILD_NUMBER"].map((k) => [k, ""]));
const TODAY = new Date().toISOString().slice(0, 10);
/** @param {number} n */
const inDays = (n) => { const d = new Date(TODAY + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** @param {string} root @param {string[]} args */
const git = (root, args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
/** @param {string} root @param {string} name @param {string} text */
function put(root, name, text) { const f = join(root, name); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); return f; }

let stamp = 0;
/**
 * A JUnit report; every call writes different bytes (a real rerun carries its own time), into a folder outside the repository.
 * @param {Array<[string, "pass" | "fail"]>} cases
 */
function report(cases) {
  stamp++;
  const body = cases.map(([n, s]) => `  <testcase classname="t" name="${n}" time="0.0${stamp}"${s === "pass" ? "/>" : `><failure message="boom"/></testcase>`}`).join("\n");
  return put(tmp(), "pytest.xml", `<testsuite name="pytest" timestamp="2026-12-08T00:00:${String(stamp % 60).padStart(2, "0")}">\n${body}\n</testsuite>\n`);
}

/** The contract of the walk: an example check, an example check with one flaky test, and a policy a person judges. */
function walkContract() {
  return {
    format: "ath-contract/v1",
    story: { id: "S-1", title: "Book a room", as: "a member", want: "to reserve a slot", so: "nobody else takes it", acceptance: ["Given a booking 9:00-10:00, when I ask for 9:30-10:30, then I am refused."] },
    claims: [
      { id: "C1", statement: "No two confirmed bookings of one room overlap.", obligations: [
        { id: "C1.a", scope: "logic", depth: "example", oracle: "specified", novel: "first claim" },
        { id: "C1.f", scope: "logic", depth: "example", oracle: "specified", novel: "timing" },
      ] },
      { id: "C2", statement: "The booking page says why a slot is refused.", obligations: [
        { id: "C2.p", scope: "product", depth: "policy", judge: "Dana" },
      ] },
    ],
  };
}
/** @type {Array<[string, "pass" | "fail"]>} */
const GREEN = [["[C1.a] refuses an overlapping slot", "pass"], ["[C1.f] steady case", "pass"], ["[C1.f] timing case", "pass"]];
/** @type {Array<[string, "pass" | "fail"]>} */
const FLAKE = [["[C1.a] refuses an overlapping slot", "pass"], ["[C1.f] steady case", "pass"], ["[C1.f] timing case", "fail"]];

/**
 * A desk repository: the walk's contract signed, two runs that show "[C1.f] timing case" flaky, the quarantine of it,
 * Dana's judgement of C2.p, the lock, and everything `.harness/.gitignore` allows committed.
 * @param {{ contract?: any, judge?: boolean, quarantine?: boolean }} [o]
 */
function desk(o = {}) {
  const root = tmp();
  git(root, ["init", "-q", "-b", "main"]); git(root, ["config", "user.email", "t@example.invalid"]); git(root, ["config", "user.name", "t"]);
  put(root, "src/booking.py", "def overlaps(a, b):\n    return a.start < b.end and b.start < a.end\n");
  assert.equal(cli(root, ["init", "--as-of", TODAY], DESK).code, 0);
  writeContract(root, o.contract ?? walkContract());
  assert.equal(cli(root, ["sign", "--by", "Ana", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  for (const r of [GREEN, FLAKE]) assert.equal(cli(root, ["record", "--format", "junit", "--file", report(r), "--author", "dev"], DESK).code, 0);
  if (o.quarantine !== false) {
    const q = cli(root, ["quarantine", "add", "--target", "C1.f", "--reason", "timing varies on a loaded machine", "--owner", "dev", "--expires", inDays(30), "--as-of", TODAY], { ...DESK, ...SIGN });
    assert.equal(q.code, 0, q.out + q.err);
  }
  if (o.judge !== false) {
    const j = cli(root, ["record", "--format", "judgement", "--target", "C2.p", "--verdict", "pass", "--by", "Dana", "--as-of", TODAY], { ...DESK, ...SIGN });
    assert.equal(j.code, 0, j.out + j.err);
  }
  const l = cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(l.code, 0, l.out + l.err);
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "harness: signed, judged, quarantined, locked"]);
  return root;
}

/** The `$HARNESS ...` lines of the shipped GitHub Actions template, in order. */
function templateSteps() {
  const wf = readFileSync(join(REPO, "skills", "test-harness", "assets", "ci-github-actions.yml"), "utf8");
  return wf.split("\n").filter((l) => /^\s*(- )?run: \$HARNESS /.test(l)).map((l) => l.replace(/^\s*(- )?run: \$HARNESS /, ""));
}

/**
 * A CI job: a fresh clone of the desk's commit (no ledger), its test report in RUNNER_TEMP, then every harness step of
 * the shipped template, in order. Returns each step's result and the gate report.
 * @param {string} clone @param {Array<[string, "pass" | "fail"]>} cases
 */
function ciJob(clone, cases) {
  const runner = tmp();
  mkdirSync(join(runner, "reports"));
  writeFileSync(join(runner, "reports", "pytest.xml"), readFileSync(report(cases), "utf8"));
  const env = { ...DESK, RUNNER_TEMP: runner, SEED: "20261207", GITHUB_ACTOR: "ci-bot", GITHUB_ACTIONS: "true" };
  /** @param {string} s */
  const words = (s) => [...s.replace(/\$\{?([A-Z_]+)\}?/g, (_, v) => env[/** @type {keyof typeof env} */ (v)] ?? "").matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
  /** @type {Record<string, { code: number, out: string, err: string }>} */
  const steps = {};
  for (const s of templateSteps()) steps[s.split(" ")[0] + (s.includes("--check") ? " --check" : "")] = cli(clone, words(s), env);
  const gateJson = join(clone, ".harness", "gate.json");
  return { steps, report: existsSync(gateJson) ? JSON.parse(readFileSync(gateJson, "utf8")) : null };
}
/** @param {string} from */
function cloneOf(from) {
  const to = join(tmp(), "ci");
  execFileSync("git", ["clone", "-q", from, to]);
  git(to, ["config", "user.email", "t@example.invalid"]); git(to, ["config", "user.name", "t"]);
  assert.equal(existsSync(join(to, ".harness", "ledger.jsonl")), false, "CI starts with no ledger");
  return to;
}
/** @param {any} r @param {string} id */
const ob = (r, id) => r.obligations.find((/** @type {any} */ x) => x.id === id);

// ───────────────────────────────────────── the three situations the reviewers found (W-2, VA-7, VP-6)

test("AT9 (W-2): a policy obligation judged at the desk passes in CI, which records, checks the lock and gates from a fresh ledger", () => {
  const root = desk({ quarantine: false });
  const ci = ciJob(cloneOf(root), GREEN);
  assert.equal(ci.steps["lock --check"].code, 0, ci.steps["lock --check"].out + ci.steps["lock --check"].err);
  assert.ok(ci.report, ci.steps.gate.out + ci.steps.gate.err);
  assert.equal(ob(ci.report, "C2.p").status, "pass", ob(ci.report, "C2.p").detail);
  assert.match(ob(ci.report, "C2.p").detail, /judged by Dana/);
  assert.equal(ci.steps.gate.code, 0, ci.steps.gate.out);
});

test("AT6 (VA-7): a quarantine made at the desk holds in CI: its flake evidence travels, and the cases not set aside ran at this code", () => {
  const root = desk({ judge: false, contract: (() => { const c = walkContract(); c.claims.pop(); return c; })() });
  const ci = ciJob(cloneOf(root), GREEN);
  assert.ok(ci.report, ci.steps.gate.out + ci.steps.gate.err);
  assert.equal(ob(ci.report, "C1.f").status, "quarantined", ob(ci.report, "C1.f").detail);
  assert.equal(ci.steps.gate.code, 0, ci.steps.gate.out);
  // the same job with the set-aside case failing: still set aside; with the steady case failing: a failure (Q2)
  const red = ciJob(cloneOf(root), [GREEN[0], GREEN[1], ["[C1.f] timing case", "fail"]]);
  assert.equal(ob(red.report, "C1.f").status, "quarantined");
  const steady = ciJob(cloneOf(root), [GREEN[0], ["[C1.f] steady case", "fail"], GREEN[2]]);
  assert.equal(ob(steady.report, "C1.f").status, "fail");
});

test("AT5 (VP-6): a waiver made at the desk reaches CI; checker-free: proof.require_run relaxed, the exit code typed in by the CI job", () => {
  const root = tmp();
  git(root, ["init", "-q", "-b", "main"]); git(root, ["config", "user.email", "t@example.invalid"]); git(root, ["config", "user.name", "t"]);
  assert.equal(cli(root, ["init", "--as-of", TODAY], DESK).code, 0);
  const c = baseContract();
  c.claims[0].obligations = [c.claims[0].obligations[0], { id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "code", statement: "theorem add_zero' (n : Nat) : n + 0 = n", theorem: "add_zero'", module: "Proofs.A", context: [] } }];
  c.claims.pop();
  writeContract(root, c);
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", proof: { forbid: {}, require_run: false } }, null, 2) + "\n");
  put(root, "Proofs/A.lean", 'def note : String := "sorry, not sorry"\ntheorem add_zero\' (n : Nat) : n + 0 = n := by simp\n');
  assert.equal(cli(root, ["sign", "--by", "Ana", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  const w = cli(root, ["record", "--format", "waiver", "--target", "C1.p", "--marker", "sorry", "--proof-file", join(root, "Proofs", "A.lean"), "--reason", "the word is in a string", "--by", "Ana", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(w.code, 0, w.out + w.err);
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "waived"]);
  const clone = cloneOf(root);
  const env = { ...DESK, GITHUB_ACTIONS: "true" };
  assert.equal(cli(clone, ["record", "--format", "junit", "--file", report([["[C1.a] refuses an overlapping slot", "pass"]])], env).code, 0);
  assert.equal(cli(clone, ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", join(clone, "Proofs", "A.lean")], env).code, 0);
  assert.equal(cli(clone, ["lock", "--check"], env).code, 0);
  const g = cli(clone, ["gate"], env);
  const r = JSON.parse(readFileSync(join(clone, ".harness", "gate.json"), "utf8"));
  assert.equal(ob(r, "C1.p").status, "pass", ob(r, "C1.p").detail + g.out);
  assert.match(ob(r, "C1.p").detail, /1 marker\(s\) WAIVED/);
  assert.equal(g.code, 0, g.out);
});

/** The folder holding lake and lean, from ATH_LEAN_BIN or PATH; "" when there is none. */
function leanBin() {
  const dirs = [process.env.ATH_LEAN_BIN ?? "", ...(process.env.PATH ?? "").split(delimiter)].filter((d) => d !== "");
  return dirs.find((d) => existsSync(join(d, "lake")) && existsSync(join(d, "lean"))) ?? "";
}
const LEAN_BIN = leanBin();
const NO_LEAN = LEAN_BIN === "" ? "SKIPPED: no Lean 4 / Lake found (set ATH_LEAN_BIN or put them on PATH). The waiver in CI with real Lean (AT5) was NOT checked here." : false;
if (NO_LEAN) process.stderr.write(`${NO_LEAN}\n`);

test("AT5 (VP-6) with real Lean 4: the word sorry in a string needs a waiver; made at the desk, it holds for the proof CI runs with Lean", { skip: NO_LEAN, timeout: 600000 }, () => {
  const root = tmp();
  git(root, ["init", "-q", "-b", "main"]); git(root, ["config", "user.email", "t@example.invalid"]); git(root, ["config", "user.name", "t"]);
  put(root, "lakefile.toml", 'name = "Proofs"\nversion = "0.1.0"\ndefaultTargets = ["Proofs"]\n\n[[lean_lib]]\nname = "Proofs"\n');
  put(root, "lean-toolchain", "leanprover/lean4:4.15.0\n");
  put(root, ".gitignore", "/.lake\n");
  put(root, "Proofs.lean", "import Proofs.Basic\n");
  put(root, "Proofs/Basic.lean", readFileSync(join(REPO, "tests", "fixtures", "proofs", "lean", "vp", "W02_word_in_string.lean"), "utf8"));
  const env = { ...DESK, PATH: `${LEAN_BIN}${delimiter}${process.env.PATH ?? ""}` };
  assert.equal(cli(root, ["init", "--as-of", TODAY], env).code, 0);
  const c = baseContract();
  c.claims[0].obligations = [c.claims[0].obligations[0], { id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "code", statement: "theorem bad (n : Nat) : n + 0 = n", theorem: "bad", module: "Proofs.Basic", context: [] } }];
  c.claims.pop();
  writeContract(root, c);
  assert.equal(cli(root, ["sign", "--by", "Ana", "--as-of", TODAY], { ...env, ...SIGN }).code, 0);
  spawnSync(join(LEAN_BIN, "lake"), ["build"], { cwd: root, env: { ...process.env, ...env } }); // writes lake-manifest.json once, committed with the code
  const w = cli(root, ["record", "--format", "waiver", "--target", "C1.p", "--marker", "sorry", "--proof-file", join(root, "Proofs", "Basic.lean"), "--reason", "the word is in a string", "--by", "Ana", "--as-of", TODAY], { ...env, ...SIGN });
  assert.equal(w.code, 0, w.out + w.err);
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...env, ...SIGN }).code, 0);
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "waived"]);
  const clone = cloneOf(root);
  const cienv = { ...env, GITHUB_ACTIONS: "true" };
  assert.equal(cli(clone, ["record", "--format", "junit", "--file", report([["[C1.a] refuses an overlapping slot", "pass"]])], cienv).code, 0);
  const run = cli(clone, ["run", "--target", "C1.p", "--engine", "lean4", "--proof-file", join(clone, "Proofs", "Basic.lean"), "--", "lake", "build"], cienv);
  assert.equal(run.code, 0, run.out + run.err);
  assert.equal(cli(clone, ["lock", "--check"], cienv).code, 0);
  const g = cli(clone, ["gate"], cienv);
  const r = JSON.parse(readFileSync(join(clone, ".harness", "gate.json"), "utf8"));
  assert.equal(ob(r, "C1.p").status, "pass", ob(r, "C1.p").detail + g.out);
  assert.match(ob(r, "C1.p").detail, /Lean checked the meaning.*1 marker\(s\) WAIVED/);
  assert.equal(g.code, 0, g.out);
});

// ───────────────────────────────────────── the walk from desk to CI (references/09-ci-and-agents.md, Records that travel)

test("AT4, AT7, AT8: desk to CI with real Git: the judgement and the quarantine hold; a changed line makes the judgement stale; a hand-edited verdict is drift and refused", () => {
  const root = desk();
  const clone = cloneOf(root);
  // 2. CI: a fresh checkout of the same commit, the template's steps in order
  const ok = ciJob(clone, GREEN);
  assert.equal(ok.steps["lock --check"].code, 0);
  assert.match(ok.steps["lock --check"].out, /LOCK: unchanged/);
  assert.equal(ok.steps.gate.code, 0, ok.steps.gate.out);
  assert.equal(ob(ok.report, "C2.p").status, "pass");
  assert.equal(ob(ok.report, "C1.f").status, "quarantined");
  assert.deepEqual(ok.report.attested.map((/** @type {any} */ l) => [l.kind, l.target, l.status, l.via, l.committed]), [["flake", "C1.f", "used", "no-terminal", true], ["judgement", "C2.p", "used", "no-terminal", true]]);
  assert.match(ok.steps.gate.out, /from \.harness\/attested\.jsonl \(2\):\n\s+used {6}flake C1\.f flaky: t › \[C1\.f\] timing case by dev on \S+ \(no terminal: test switch\)/);
  assert.match(readFileSync(join(clone, ".harness", "GATE.md"), "utf8"), /## Records that travel \(from \.harness\/attested\.jsonl\)/);
  assert.ok(ok.report.notes.some((/** @type {string} */ n) => /Made without a terminal .*judgement C2\.p by Dana/.test(n)), "D5: the test switch is said in every report");
  // 3. one line of code changes in CI: a fresh job, so a fresh ledger
  writeFileSync(join(clone, "src", "booking.py"), readFileSync(join(clone, "src", "booking.py"), "utf8").replace("<", "<="));
  rmSync(join(clone, ".harness", "ledger.jsonl"));
  const moved = ciJob(clone, GREEN);
  assert.equal(moved.steps.gate.code, 2, moved.steps.gate.out);
  assert.equal(ob(moved.report, "C2.p").status, "fail");
  assert.match(ob(moved.report, "C2.p").detail, /1 judgement\(s\) in \.harness\/attested\.jsonl do not count here: by Dana on .*made for other code .*src\//);
  assert.equal(moved.report.attested.find((/** @type {any} */ l) => l.kind === "judgement").status, "stale");
  assert.equal(ob(moved.report, "C1.f").status, "quarantined", "flake evidence counts from any revision (Q2)");
  assert.match(moved.steps.gate.out, /1 used; not counted: 1 stale, 0 unused, 0 retracted, 0 not anchored[^\n]*\n {4}STALE {5}judgement C2\.p pass by Dana/);
  // 4. the committed file edited by hand in CI: a verdict changed
  git(clone, ["checkout", "--", "src/booking.py"]);
  rmSync(join(clone, ".harness", "ledger.jsonl"));
  const file = join(clone, ".harness", "attested.jsonl");
  writeFileSync(file, readFileSync(file, "utf8").replace(/("kind":"judgement".*)"verdict":"pass"/, '$1"verdict":"fail"'));
  const forged = ciJob(clone, GREEN);
  assert.equal(forged.steps["lock --check"].code, 2, forged.steps["lock --check"].out + forged.steps["lock --check"].err);
  assert.match(forged.steps["lock --check"].out, /LOCK: DRIFT\n {2}\.harness\/attested\.jsonl changed since the lock/);
  assert.match(forged.steps["lock --check"].out, /refused: \.harness\/attested\.jsonl line 2 \(judgement C2\.p by Dana\): its content does not match its id/);
  assert.equal(forged.steps.gate.code, 3, forged.steps.gate.out);
  assert.match(forged.steps.gate.out, /refused: \.harness\/attested\.jsonl line 2 \(judgement C2\.p by Dana\): its content does not match its id/);
});

// ───────────────────────────────────────── D4: two branches, real Git merge

test("AT3 (D4): two branches each add a record and merge by union without a conflict in the file; a later pass never erases a fail; a person re-locks after the merge, shown each record (R3)", () => {
  const c = walkContract();
  c.claims.push({ id: "C3", statement: "The help text is clear.", obligations: [{ id: "C3.p", scope: "product", depth: "policy", judge: "Eve" }] });
  const root = desk({ contract: c, judge: false, quarantine: false });
  assert.equal(readFileSync(join(root, ".harness", ".gitattributes"), "utf8"), "attested.jsonl merge=union\n", "init wrote the union line");
  /** @param {string} branch @param {string} target @param {string} verdict @param {string} by */
  const judgeOn = (branch, target, verdict, by) => {
    git(root, ["checkout", "-q", "-b", branch, "main"]);
    const j = cli(root, ["record", "--format", "judgement", "--target", target, "--verdict", verdict, "--by", by, "--as-of", TODAY], { ...DESK, ...SIGN });
    assert.equal(j.code, 0, j.err);
    git(root, ["add", "-A"]); git(root, ["commit", "-qm", `${by} judged ${target}`]);
  };
  judgeOn("dana", "C2.p", "pass", "Dana");
  judgeOn("eve", "C3.p", "pass", "Eve");
  git(root, ["checkout", "-q", "dana"]);
  const m = spawnSync("git", ["merge", "--no-edit", "eve"], { cwd: root, encoding: "utf8" });
  // AT7 (R3): a record made through the test switch does not move the lock, so neither branch moved it: nothing conflicts
  const conflicted = git(root, ["diff", "--name-only", "--diff-filter=U"]).trim().split("\n").filter(Boolean);
  assert.deepEqual(conflicted, [], `nothing conflicts: ${m.stdout}${m.stderr}`);
  assert.equal(readFileSync(join(root, ".harness", "attested.jsonl"), "utf8").trim().split("\n").length, 2, "the union kept both records");
  // the person reads the merged records, then writes the lock again
  const before = cli(root, ["gate", "--as-of", TODAY], DESK);
  assert.equal(before.code, 3, "until a person re-locks, the merged file is drift");
  assert.match(before.out, /attested\.jsonl changed without the lock following/);
  const relock = cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(relock.code, 0);
  assert.match(relock.out, /\+ judgement C2\.p pass by Dana [^\n]*\n {2}\+ judgement C3\.p pass by Eve|\+ judgement C3\.p pass by Eve [^\n]*\n {2}\+ judgement C2\.p pass by Dana/, "R3: after a merge, the person is shown each record");
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "merge eve"]);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN)], DESK).code, 0);
  const merged = JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out);
  assert.equal(ob(merged, "C2.p").status, "pass");
  assert.equal(ob(merged, "C3.p").status, "pass");
  // a later pass on one branch, a fail on another: the union keeps both, and the fail is a veto (PJ1)
  judgeOn("no", "C2.p", "fail", "Dana");
  git(root, ["checkout", "-q", "main"]);
  judgeOn("yes", "C2.p", "pass", "Mallory");
  git(root, ["checkout", "-q", "no"]);
  spawnSync("git", ["merge", "--no-edit", "yes"], { cwd: root, encoding: "utf8" });
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "merge yes"]);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN)], DESK).code, 0);
  const veto = JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out);
  assert.equal(ob(veto, "C2.p").status, "fail");
  assert.match(ob(veto, "C2.p").detail, /judged fail by Dana/);
});

// ───────────────────────────────────────── the laws, on the pure gate, and the attacks on the design

const HASH = contractHash(signed(baseContract()));
/** A good record of the file. @param {Record<string, unknown>} body */
const att = (body) => { const b = { contract_sha256: HASH, via: "terminal", on: "2026-12-07", ...body }; return { ...b, id: attestedId(b) }; };
/** A policy obligation C1.h judged by Dana. */
function policyContract(hardStop = false) {
  const c = baseContract();
  c.claims[0].obligations[2] = { id: "C1.h", scope: "product", depth: "policy", judge: "Dana" };
  if (hardStop) c.claims[0].hard_stop = true;
  return signed(c);
}
/** @param {any} contract @param {Record<string, unknown>} body */
const attFor = (contract, body) => att({ contract_sha256: contractHash(contract), ...body });

test("AT5: a judgement from the file counts as the same judgement in the ledger would; a fail is a veto whichever order the lines are in", () => {
  const c = policyContract();
  const pass = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const fail = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "fail", by: "Dana", on: "2026-12-01" });
  assert.equal(decide(gateInput({ contract: c, attested: [pass] })).decision, "commit");
  for (const order of [[pass, fail], [fail, pass]]) {
    const r = decide(gateInput({ contract: c, attested: order }));
    assert.equal(r.decision, "reject");
    assert.match(String(r.obligations.find((o) => o.id === "C1.h")?.detail), /judged fail by Dana/);
  }
  assert.equal(canon(decide(gateInput({ contract: c, attested: [pass, fail] }))), canon(decide(gateInput({ contract: c, attested: [fail, pass] }))), "AT3: order never matters");
});

test("AT1, AT6 attack: a passing result put in the file is refused, and the runs of a flake record never count as a pass", () => {
  const dir = tmp();
  const f = join(dir, "attested.jsonl");
  const smuggled = att({ ...result("C1.a"), by: "x" });
  writeFileSync(f, canon(smuggled) + "\n");
  assert.match(readAttested(f).problems.join("\n"), /line 1 \(result C1\.a by x\): it is a test result/);
  // the runs of a flake record, both passing, for an obligation with no result at this code: still no evidence
  const runs = [{ ...result("C1.a"), prev: "" }, { ...result("C1.a", "pass", { author: "y" }), prev: "" }].map((r) => ({ ...r, id: idOf(r) }));
  const flake = att({ kind: "flake", target: "C1.a", cases: [""], runs, by: "x", obligation_sha256: obligationHash(signed(baseContract()), "C1.a") });
  const r = decide(gateInput({ bodies: greenLedger().slice(1), attested: [flake] }));
  assert.equal(r.obligations.find((o) => o.id === "C1.a")?.status, "fail");
  assert.match(String(r.obligations.find((o) => o.id === "C1.a")?.detail), /no evidence for this code/);
  // and a run whose content was changed inside the flake record is refused
  const edited = att({ kind: "flake", target: "C1.a", cases: [""], runs: [runs[0], { ...runs[1], verdict: "fail" }], by: "x", obligation_sha256: obligationHash(signed(baseContract()), "C1.a") });
  writeFileSync(f, canon(edited) + "\n");
  assert.match(readAttested(f).problems.join("\n"), /does not match its own id/);
});

test("AT4 attack: a judgement copied from other code or made for another contract does not count, and is listed as stale with the reason", () => {
  const c = policyContract();
  const other = attFor(c, { kind: "judgement", rev: "b".repeat(40), target: "C1.h", verdict: "pass", by: "Dana" });
  const older = att({ kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", contract_sha256: "0".repeat(64) });
  const r = decide(gateInput({ contract: c, attested: [other, older] }));
  assert.equal(r.decision, "reject");
  assert.deepEqual(r.attested.map((l) => l.status), ["stale", "stale"]);
  assert.ok(r.attested.some((l) => /made for other code/.test(l.why)));
  assert.ok(r.attested.some((l) => /another version of the contract/.test(l.why)));
  assert.match(String(r.obligations.find((o) => o.id === "C1.h")?.detail), /2 judgement\(s\) in \.harness\/attested\.jsonl do not count here/);
});

test("AT2 attack: a record whose id is forged, or whose content was edited after its id, is refused; the refusal says what to do", () => {
  const dir = tmp();
  const f = join(dir, "attested.jsonl");
  const good = att({ kind: "judgement", rev: REV, target: "C1.h", verdict: "fail", by: "Dana" });
  writeFileSync(f, canon({ ...good, verdict: "pass" }) + "\n" + canon({ ...good, id: "f".repeat(64) }) + "\n");
  const p = readAttested(f).problems;
  assert.equal(p.length, 2);
  for (const x of p) assert.match(x, /does not match its id.*remove the line, and the person makes the record again/);
  assert.equal(readAttested(f).records.length, 0);
});

test("AT3 attack: the same record twice counts once; Windows line endings, a byte-order mark and blank lines change nothing", () => {
  const c = policyContract();
  const rev = attFor(c, { kind: "review", rev: REV, lens: "claim-coverage", score: 0.9, confidence: 1, reviewer: "Pat", by: "Pat" });
  const j = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const dir = tmp();
  const unix = join(dir, "a.jsonl");
  const dos = join(dir, "b.jsonl");
  writeFileSync(unix, `${canon(rev)}\n${canon(j)}\n`);
  // key order changed too: the id is the hash of the content, not of the bytes
  writeFileSync(dos, `﻿${JSON.stringify(j)}\r\n\r\n${canon(rev)}\r\n${canon(rev)}\r\n\r\n`);
  const a = readAttested(unix);
  const b = readAttested(dos);
  assert.deepEqual(b.problems, []);
  assert.equal(b.records.length, 2);
  assert.equal(a.digest, b.digest, "the lock sees the same set");
  const r = decide(gateInput({ contract: c, attested: [rev, rev, j] }));
  assert.equal(r.soft.reviews, 1, "one review, counted once");
});

test("RT2, AT5 attack: a retraction of a failing judgement of a hard-stop obligation, written into the file by hand, is refused by the gate", () => {
  const c = policyContract(true);
  const fail = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "fail", by: "Dana" });
  const back = attFor(c, { kind: "retract", rev: REV, retracts: fail.id, reason: "changed my mind", by: "Dana" });
  const r = decide(gateInput({ contract: c, attested: [back, fail] }));
  assert.equal(r.decision, "invalid");
  assert.match(r.refusals.join("\n"), /retracts a failing judgement of C1\.h, a hard-stop obligation/);
  // on an ordinary obligation the retraction stands, and the record is listed as retracted
  const c2 = policyContract();
  const fail2 = attFor(c2, { kind: "judgement", rev: REV, target: "C1.h", verdict: "fail", by: "Dana" });
  const pass2 = attFor(c2, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const back2 = attFor(c2, { kind: "retract", rev: REV, retracts: fail2.id, reason: "wrong build", by: "Dana" });
  const ok = decide(gateInput({ contract: c2, attested: [back2, pass2, fail2] }));
  assert.equal(ok.decision, "commit");
  assert.equal(ok.attested.find((l) => l.id === fail2.id.slice(0, 12))?.status, "retracted");
  // RT3: a retraction of the retraction, in any line order
  const undo = attFor(c2, { kind: "retract", rev: REV, retracts: back2.id, reason: "it was right", by: "Dana" });
  assert.equal(decide(gateInput({ contract: c2, attested: [undo, back2, pass2, fail2] })).decision, "reject");
  assert.equal(decide(gateInput({ contract: c2, attested: [fail2, pass2, back2, undo] })).decision, "reject");
});

test("AT3, G7: the order of the file's lines never changes the report (seeded shuffles)", () => {
  const c = policyContract();
  const recs = [
    attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" }),
    attFor(c, { kind: "review", rev: REV, lens: "claim-coverage", score: 0.8, confidence: 0.9, reviewer: "Pat", by: "Pat" }),
    attFor(c, { kind: "review", rev: REV, lens: "oracle-quality", score: 0.6, confidence: 0.5, reviewer: "Lee", by: "Lee", on: "2026-12-06" }),
    attFor(c, { kind: "failfirst", rev: "old", target: "C1.a", base_rev: "abc", verdict: "fail", by: "dev" }),
  ];
  const want = canon(decide(gateInput({ contract: c, attested: recs })));
  let seed = 20261208;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 40; i++) {
    const shuffled = [...recs].sort(() => next() - 0.5);
    assert.equal(canon(decide(gateInput({ contract: c, attested: shuffled }))), want, `seed 20261208, shuffle ${i}`);
  }
});

test("AT8, D5 attack: a record made through the test switch is listed as such in the report, the notes and GATE.md; one not committed is named", () => {
  const c = policyContract();
  const quiet = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", via: "no-terminal" });
  const r = decide(gateInput({ contract: c, attested: [quiet], attestedCommitted: [] }));
  assert.equal(r.attested[0].via, "no-terminal");
  assert.equal(r.attested[0].committed, false);
  assert.ok(r.notes.some((n) => /Made without a terminal .*judgement C1\.h by Dana/.test(n) && /NOT COMMITTED yet .*judgement C1\.h/.test(n)));
});

test("AT7 attack: a well-formed record added by hand (id recomputed) is drift for lock --check and refused by the gate until a person re-locks", () => {
  const root = desk({ quarantine: false });
  const file = join(root, ".harness", "attested.jsonl");
  const contract = JSON.parse(readFileSync(join(root, ".harness", "contract.json"), "utf8"));
  const j = JSON.parse(readFileSync(file, "utf8").trim());
  const extra = { ...j, by: "Mallory", id: undefined };
  delete extra.id;
  writeFileSync(file, readFileSync(file, "utf8") + canon({ ...extra, id: attestedId(extra) }) + "\n");
  assert.equal(contractHash(contract), j.contract_sha256);
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 2);
  assert.match(chk.out, /\.harness\/attested\.jsonl changed since the lock/);
  const g = cli(root, ["gate", "--as-of", TODAY], DESK);
  assert.equal(g.code, 3);
  assert.match(g.out, /attested\.jsonl changed without the lock following/);
});

test("AT1-AT8 at scale: 10,000 records in the file; the gate decides in reasonable time (timed, printed)", () => {
  const root = desk();
  const file = join(root, ".harness", "attested.jsonl");
  const lines = readFileSync(file, "utf8").trim().split("\n");
  const j = JSON.parse(lines.find((l) => l.includes('"kind":"judgement"')) ?? "");
  for (let i = 0; i < 9998; i++) {
    const body = i % 3 === 0 ? { ...j, by: `Judge ${i}` } : i % 3 === 1 ? { ...j, kind: "review", target: undefined, verdict: undefined, lens: "claim-coverage", score: 0.9, confidence: 0.9, reviewer: `Reviewer ${i}`, by: `Reviewer ${i}` } : { ...j, kind: "retract", target: undefined, verdict: undefined, rev_tops: undefined, retracts: "0".repeat(64), reason: `noise ${i}`, by: `P ${i}` }; // R7: only a retraction's own fields
    delete body.id;
    lines.push(canon({ ...body, id: attestedId(body) }));
  }
  writeFileSync(file, lines.join("\n") + "\n");
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN)], DESK).code, 0);
  const t0 = Date.now();
  const g = cli(root, ["gate", "--as-of", TODAY], DESK);
  const ms = Date.now() - t0;
  process.stderr.write(`AT scale: gate over 10,000 attested records took ${ms} ms\n`);
  const rep = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8"));
  assert.equal(g.code, 0, rep.failures.join("\n") + rep.refusals.join("\n"));
  assert.equal(rep.attested.length, 10000);
  assert.ok(ms < 60000, `${ms} ms`);
});

// ───────────────────────────────────────── D8: a project with records an older version left in the local ledger

test("AT10 (D8): old person-made records in the local ledger still count and are named; attest --from-ledger (a person) copies them; the copy never removes its original (AT11)", () => {
  const root = desk({ judge: false });
  // what a version before 0.2.0 did: the judgement and a review appended to the local ledger
  const ledgerFile = join(root, ".harness", "ledger.jsonl");
  const contract = JSON.parse(readFileSync(join(root, ".harness", "contract.json"), "utf8"));
  const rev = cli(root, ["rev"], DESK).out.trim();
  const lines = readFileSync(ledgerFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  for (const body of [{ kind: "judgement", rev, target: "C2.p", verdict: "pass", by: "Dana", note: "", via: "terminal" }, { kind: "review", rev, lens: "claim-coverage", score: 0.9, confidence: 1, reviewer: "Pat", note: "" }]) {
    const b = { ...body, contract_sha256: contractHash(contract), recorded_in_ci: false, prev: lines[lines.length - 1].id };
    lines.push({ ...b, id: idOf(b) });
  }
  writeFileSync(ledgerFile, lines.map((l) => canon(l)).join("\n") + "\n");
  const before = JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out);
  assert.equal(ob(before, "C2.p").status, "pass", "D8: it keeps working");
  assert.ok(before.notes.some((/** @type {string} */ n) => /2 record\(s\) of kinds only a person or a reviewer makes \(judgement, review\) are in the local ledger only.*harness attest --from-ledger/.test(n)));
  assert.equal(cli(root, ["attest", "--from-ledger"], DESK).code, 3, "a person's act");
  const a = cli(root, ["attest", "--from-ledger", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(a.code, 0, a.err);
  assert.match(a.out, /2 record\(s\) written to \.harness\/attested\.jsonl/);
  // R3: copies made through the test switch wait for a person's lock, which lists them
  assert.equal(cli(root, ["lock", "--check"], DESK).code, 2);
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  const after = JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out);
  // AT11 (R1, amended from "read once"): the copy names its original, but no field of a file record removes a ledger
  // record, so this desk gate reads both; a CI gate, with its own ledger, reads the copy only
  assert.equal(after.soft.reviews, 2, "the original in the local ledger and its copy in the file are two records");
  assert.equal(after.attested.length, 3, "the quarantine's flake record, and the two copies");
  assert.ok(!after.notes.some((/** @type {string} */ n) => /in the local ledger only/.test(n)));
  assert.equal(cli(root, ["lock", "--check"], DESK).code, 0, "a person locked them in");
  assert.match(cli(root, ["attest", "--from-ledger", "--as-of", TODAY], { ...DESK, ...SIGN }).out, /Nothing to bring/);
});

test("AT1: the schema of a line of .harness/attested.jsonl names exactly the kinds the reader accepts", async () => {
  const { ATTESTED_KINDS } = await import("../skills/test-harness/scripts/lib/attest.mjs");
  const schema = JSON.parse(readFileSync(join(REPO, "skills", "test-harness", "schemas", "attested-record.schema.json"), "utf8"));
  assert.deepEqual(schema.properties.kind.enum, [...ATTESTED_KINDS]);
  assert.deepEqual(JSON.parse(readFileSync(join(REPO, "skills", "test-harness", "schemas", "gate.schema.json"), "utf8")).properties.attested.items.properties.kind.enum, [...ATTESTED_KINDS]);
});

test("AT3 attack (CLI): the committed file saved with Windows line endings and a trailing blank line: the lock is unchanged and the gate commits", () => {
  const root = desk();
  const file = join(root, ".harness", "attested.jsonl");
  writeFileSync(file, readFileSync(file, "utf8").replace(/\n/g, "\r\n") + "\r\n\r\n");
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 0, chk.out + chk.err);
  assert.match(chk.out, /LOCK: unchanged/);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN)], DESK).code, 0);
  const g = cli(root, ["gate", "--as-of", TODAY], DESK);
  assert.equal(g.code, 0, g.out);
});

test("AT9: a retraction of a record of the file goes to the file and travels; a fail-first record needs --by; a quarantine is refused whole when the file holds a bad line", () => {
  const c = walkContract();
  const root = desk({ contract: c, quarantine: false });
  const file = join(root, ".harness", "attested.jsonl");
  const jid = JSON.parse(readFileSync(file, "utf8").trim()).id;
  const rt = cli(root, ["record", "--format", "retract", "--id", jid.slice(0, 12), "--reason", "judged the wrong page", "--by", "Dana", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(rt.code, 0, rt.err);
  assert.match(rt.out, /Written to \.harness\/attested\.jsonl/);
  assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 2);
  // AT7 (R3): made through the test switch, the retraction does not move the lock: a person re-locks
  assert.equal(cli(root, ["lock", "--check"], DESK).code, 2, "the lock did not follow a record made without a terminal");
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN)], DESK).code, 0);
  const g = JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out);
  assert.equal(g.attested.find((/** @type {any} */ l) => l.kind === "judgement").status, "retracted");
  assert.equal(ob(g, "C2.p").status, "fail");
  // fail-first from a report file: a person attests it (R4), and who is named
  const base = report([["[C1.a] refuses an overlapping slot", "fail"]]);
  const noBy = cli(root, ["record", "--format", "failfirst", "--target", "C1.a", "--base-rev", "abc", "--file", base], { ...DESK, ...SIGN });
  assert.equal(noBy.code, 3);
  assert.match(noBy.err, /--by is required/);
  const agent = cli(root, ["record", "--format", "failfirst", "--target", "C1.a", "--base-rev", "abc", "--file", base, "--by", "dev"], DESK);
  assert.equal(agent.code, 3, "R4: without a terminal, a report file handed in is not attested by anyone");
  assert.match(agent.err, /attesting a fail-first run needs a person at a terminal[\s\S]*harness run --fail-first --target C1\.a/);
  assert.equal(cli(root, ["record", "--format", "failfirst", "--target", "C1.a", "--base-rev", "abc", "--file", base, "--by", "dev"], { ...DESK, ...SIGN }).code, 0);
  // a bad line in the file: nothing more is written to it, and quarantine add sets nothing aside
  writeFileSync(file, readFileSync(file, "utf8") + "{not json\n");
  const q = cli(root, ["quarantine", "add", "--target", "C1.f", "--reason", "r", "--owner", "dev", "--expires", inDays(10), "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(q.code, 3, q.out);
  assert.match(q.err, /line 4 is not valid JSON/);
  assert.equal(readFileSync(join(root, ".harness", "quarantine.json"), "utf8").trim(), "[]", "nothing was quarantined");
});

// ───────────────────────────────────────── fix round E4c: records hardened (verify2-records.md, V2R-1 to V2R-11)

test("AT11 (V2R-1, R1): no field of a file record removes a ledger record: a from_ledger naming CI's failing run leaves the run failing", () => {
  const input = gateInput({ bodies: [...greenLedger(), result("C1.a", "fail", { format: "exit", output_sha256: "e".repeat(64) })] });
  const failing = input.ledger[input.ledger.length - 1];
  assert.equal(decide(input).decision, "reject");
  const hide = att({ kind: "judgement", rev: REV, target: "C1.a", verdict: "pass", by: "x", from_ledger: failing.id });
  const ff = att({ kind: "failfirst", rev: REV, target: "C1.a", base_rev: "b", verdict: "fail", by: "x", from_ledger: failing.id });
  const r = decide({ ...input, attested: [hide, ff], attestedAnchored: true });
  assert.equal(r.decision, "reject");
  assert.equal(ob(r, "C1.a").status, "fail", ob(r, "C1.a").detail);
});

test("AT11 (V2R-2, R1): a retraction in the file takes back only a record of the file; one aimed at a ledger record is listed as stale and takes back nothing", () => {
  const input = gateInput({ bodies: [...greenLedger(), result("C1.a", "fail", { format: "exit", output_sha256: "e".repeat(64) })] });
  const failing = input.ledger[input.ledger.length - 1];
  const back = att({ kind: "retract", rev: REV, retracts: failing.id, reason: "the smoke script was wrong", by: "dev" });
  const r = decide({ ...input, attested: [back], attestedAnchored: true });
  assert.equal(r.decision, "reject");
  assert.equal(ob(r, "C1.a").status, "fail");
  const line = r.attested.find((l) => l.kind === "retract");
  assert.equal(line?.status, "stale");
  assert.match(String(line?.why), /takes back a record that is not in \.harness\/attested\.jsonl/);
  assert.ok(!r.notes.some((n) => /Retracted by dev/.test(n)), "nothing was taken back");
});

const NO_TTY = spawnSync("script", ["--version"], { encoding: "utf8" }).error ? "SKIPPED: util-linux `script` is not installed, so no pseudo-terminal: the person-at-a-terminal paths of AT7 were NOT checked here." : false;
if (NO_TTY) process.stderr.write(`${NO_TTY}\n`);

test("AT7 (V2R-4, R3): a record made without a terminal is written but does not move the lock: it is drift, it does not count, and harness lock lists it before a person accepts it", () => {
  const root = desk({ quarantine: false, judge: false });
  // an agent, no terminal and no test switch: the review is written
  const rv = cli(root, ["record", "--format", "review", "--lens", "claim-coverage", "--score", "1", "--confidence", "1", "--reviewer", "Reviewer One", "--as-of", TODAY], DESK);
  assert.equal(rv.code, 0, rv.err);
  assert.match(rv.out, /the lock was not moved: only `harness lock` moves it\. This record does not count until a person runs `harness lock` in a terminal, reads every change it lists, types how many there are/);
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 2, chk.out);
  assert.match(chk.out, /\+ review Reviewer One claim-coverage 1 @ 1 by Reviewer One \(made by `harness record --format review`, without a terminal; anyone may run it, an agent too\)/);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN), "--author", "dev"], DESK).code, 0);
  const g = cli(root, ["gate", "--as-of", TODAY, "--json"], DESK);
  assert.equal(g.code, 3);
  const rep = JSON.parse(g.out);
  assert.equal(rep.soft.reviews, 0, "it does not count");
  assert.equal(rep.attested[0].status, "not anchored");
  assert.match(rep.refusals.join("\n"), /none of them counts .*harness lock/);
  // a person re-locks: the record is listed first, then it counts
  const l = cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(l.code, 0, l.err);
  assert.match(l.out, /Since the last lock: 1 change\(s\).*\n {2}\+ review Reviewer One .*without a terminal/);
  assert.equal(cli(root, ["lock", "--check"], DESK).code, 0);
  assert.equal(JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out).soft.reviews, 1);
});

test("AT7 (V3-2): harness lock shows, for each observed fail-first record, the command the harness ran, its exit code and the code it ran on; for each record, the command that made it and how", () => {
  const root = desk({ quarantine: false, judge: false });
  const ff = cli(root, ["run", "--fail-first", "--target", "C1.a", "--by", "agent", "--as-of", TODAY, "--", "sh", "-c", "exit 1"], DESK);
  assert.equal(ff.code, 0, ff.out + ff.err);
  const rv = cli(root, ["record", "--format", "review", "--lens", "claim-coverage", "--score", "1", "--confidence", "1", "--reviewer", "Rita", "--as-of", TODAY], DESK);
  assert.equal(rv.code, 0, rv.err);
  const j = cli(root, ["record", "--format", "judgement", "--target", "C2.p", "--verdict", "pass", "--by", "Dana", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(j.code, 0, j.err);
  const l = cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(l.code, 0, l.err);
  assert.match(l.out, /\+ failfirst C1\.a fail \(observed: `sh -c exit 1` exit 1 at [0-9a-z.]{12}\) by agent \(made by `harness run --fail-first`, without a terminal; anyone may run it, an agent too\)/);
  assert.match(l.out, /\+ review Rita claim-coverage 1 @ 1 by Rita \(made by `harness record --format review`, without a terminal; anyone may run it, an agent too\)/);
  assert.match(l.out, /\+ judgement C2\.p pass by Dana \(without a terminal: the test switch\)/);
});

test("AT7 (V3-4): the listing is never cut and its count is right for 2,000 records; changes a person alone makes come first; at a terminal only the true count writes the lock", { skip: NO_TTY }, () => {
  const root = desk({ quarantine: false });
  const file = join(root, ".harness", "attested.jsonl");
  const j = JSON.parse(readFileSync(file, "utf8").trim());
  const lines = readFileSync(file, "utf8").trim().split("\n");
  for (let i = 0; i < 2000; i++) {
    const body = { ...j, kind: "review", target: undefined, verdict: undefined, rev_tops: j.rev_tops, lens: "claim-coverage", score: 1, confidence: 1, reviewer: `Bot ${i}`, by: `Bot ${i}`, note: "", via: "no-terminal" };
    delete body.id;
    lines.push(canon({ ...body, id: attestedId(body) }));
    if (i === 1500) { const hand = { ...j, target: "C2.p", by: "Mallory", via: "terminal" }; delete hand.id; lines.push(canon({ ...hand, id: attestedId(hand) })); }
  }
  writeFileSync(file, lines.join("\n") + "\n");
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 2);
  assert.match(chk.out, /what a person accepts with harness lock \(2001 change\(s\)\)/);
  assert.equal((chk.out.match(/^ {4}\+ /gm) ?? []).length, 2001, "every change listed, none cut");
  assert.doesNotMatch(chk.out, /more change\(s\)/);
  const wrong = tty(root, ["lock", "--as-of", TODAY], "2000\n");
  assert.equal(wrong?.code, 3, wrong?.out.slice(-400));
  const listed = String(wrong?.out).split("\n").filter((l) => /^ {2}[+-] /.test(l));
  assert.equal(listed.length, 2001);
  assert.match(String(wrong?.out), /Since the last lock: 2001 change\(s\)/);
  assert.match(listed[0], /\+ judgement C2\.p pass by Mallory/, "a change only a person makes is listed before 2,000 reviews");
  const right = tty(root, ["lock", "--as-of", TODAY], "2001\n");
  assert.equal(right?.code, 0, right?.out.slice(-400));
  assert.equal(cli(root, ["lock", "--check"], DESK).code, 0);
});

test("AT7, LK4 (V4L-1): harness lock lists every change to what the lock anchors, not only records: each setting changed (old value, new value, \"relaxed\" where weaker); at a terminal the count covers them, a wrong count writes nothing, and with nothing changed it says so and asks nothing", { skip: NO_TTY }, () => {
  const root = desk({ quarantine: false, judge: false });
  const cfgFile = join(root, ".harness", "config.json");
  writeFileSync(cfgFile, JSON.stringify({ format: "ath-config/v1", calibration: { fail_first: "require" }, review: { required: true, min_reviewers: 2 } }, null, 2) + "\n");
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "strict settings, locked"]);
  // an agent relaxes the settings
  writeFileSync(cfgFile, JSON.stringify({ format: "ath-config/v1" }, null, 2) + "\n");
  const lockFile = join(root, ".harness", "lock.json");
  const before = readFileSync(lockFile, "utf8");
  const wrong = tty(root, ["lock", "--as-of", TODAY], "1\n");
  assert.equal(wrong?.code, 3, wrong?.out);
  assert.equal(readFileSync(lockFile, "utf8"), before, "a wrong count writes nothing");
  assert.match(String(wrong?.out), /Since the last lock: 3 change\(s\)/);
  assert.match(String(wrong?.out), /~ setting config\.calibration\.fail_first "require" -> "warn", relaxed/);
  assert.match(String(wrong?.out), /~ setting config\.review\.min_reviewers 2 -> 1, relaxed/);
  assert.match(String(wrong?.out), /~ setting config\.review\.required true -> false, relaxed/);
  const eof = tty(root, ["lock", "--as-of", TODAY], "\u0004");
  assert.equal(eof?.code, 3, eof?.out);
  assert.equal(readFileSync(lockFile, "utf8"), before);
  const right = tty(root, ["lock", "--as-of", TODAY], "3\n");
  assert.equal(right?.code, 0, right?.out);
  assert.equal(cli(root, ["lock", "--check"], DESK).code, 0);
  // nothing changed since: it says so and asks nothing
  const none = tty(root, ["lock", "--as-of", TODAY], "");
  assert.equal(none?.code, 0, none?.out);
  assert.match(String(none?.out), /Since the last lock: nothing changed/);
  assert.doesNotMatch(String(none?.out), /Type the number/);
});

test("AT7, LK4 (V4L-1): harness lock lists a change to the contract and its signature, a pack and a stricter setting (without \"relaxed\"), and lock --check lists the same", () => {
  const root = desk({ quarantine: false, judge: false });
  const c = walkContract();
  c.claims[0].statement = `${c.claims[0].statement} (edited)`;
  writeContract(root, c);
  assert.equal(cli(root, ["sign", "--by", "Bea", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  writeFileSync(join(root, ".harness", "config.json"), JSON.stringify({ format: "ath-config/v1", review: { min_reviewers: 3 } }, null, 2) + "\n");
  put(root, ".harness/packs/team/pack.json", JSON.stringify({ format: "ath-pack/v1", name: "team", version: "0.1.0", description: "a team pack", items: [] }, null, 2) + "\n");
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 2, chk.out + chk.err);
  assert.match(chk.out, /~ contract [0-9a-f]{12} -> [0-9a-f]{12}: .*signed by Bea/);
  assert.match(chk.out, /~ setting config\.review\.min_reviewers 1 -> 3\n/);
  assert.match(chk.out, /\+ pack team 0\.1\.0:/);
  const l = cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(l.code, 0, l.out + l.err);
  assert.match(l.out, /Since the last lock: 3 change\(s\)/);
  // a signature alone, on the same content
  assert.equal(cli(root, ["sign", "--by", "Cy", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  const s = cli(root, ["lock", "--check"], DESK);
  assert.equal(s.code, 2, s.out);
  assert.match(s.out, /~ signature by Bea .* -> by Cy /);
});

test("FF1 (V4L-2): an attested fail-first whose --base-rev names the code being gated is refused; a real base commit is stored in the gate's form, and harness lock shows the base revision of every fail-first record", () => {
  const root = desk({ quarantine: false, judge: false });
  const base = report([["[C1.a] refuses an overlapping slot", "fail"]]);
  // HEAD is the code being gated (the working tree is clean)
  const same = cli(root, ["record", "--format", "failfirst", "--target", "C1.a", "--base-rev", "HEAD", "--file", base, "--by", "Dana"], { ...DESK, ...SIGN });
  assert.equal(same.code, 3, same.out + same.err);
  assert.match(same.err, /--base-rev HEAD names the code being gated/);
  // the old code, committed before the fix: a real base
  put(root, "src/booking.py", "def overlaps(a, b):\n    return a.start <= b.end and b.start <= a.end\n");
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "the fix"]);
  const ok = cli(root, ["record", "--format", "failfirst", "--target", "C1.a", "--base-rev", "HEAD~1", "--file", report([["[C1.a] refuses an overlapping slot", "fail"]]), "--by", "Dana"], { ...DESK, ...SIGN });
  assert.equal(ok.code, 0, ok.out + ok.err);
  const rec = readFileSync(join(root, ".harness", "attested.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((r) => r.kind === "failfirst");
  assert.match(String(rec?.base_rev), /^tree\.[0-9a-f]{24}$/);
  assert.equal(rec?.base_given, "HEAD~1");
  const l = cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(l.code, 0, l.out + l.err);
  assert.match(l.out, /\+ failfirst C1\.a fail \(attested, from \S+ at tree\.[0-9a-f]{24} \(given as HEAD~1\)\) by Dana/);
  // a base that is not a commit (a planted bug described in words) is kept as typed, and shown
  const planted = cli(root, ["record", "--format", "failfirst", "--target", "C1.a", "--base-rev", "planted: < became <=", "--file", report([["[C1.a] refuses an overlapping slot", "fail"]]), "--by", "Dana"], { ...DESK, ...SIGN });
  assert.equal(planted.code, 0, planted.out + planted.err);
  assert.match(cli(root, ["lock", "--check"], DESK).out, /\(attested, from \S+ at planted: < became <=\)/);
});

test("FF1 (V4L-2): the revision of a commit, computed from Git, is the revision the gate reads from a clean checkout of it (a symlink, a nested file and the harness's own files included)", () => {
  const root = desk({ quarantine: false, judge: false });
  put(root, "src/deep/x.txt", "x\n");
  symlinkSync("booking.py", join(root, "src", "link.py"));
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "more"]);
  assert.equal(revisionOfCommit(root, "HEAD")?.rev, revisionOf(root).rev);
  assert.notEqual(revisionOfCommit(root, "HEAD~1")?.rev, revisionOf(root).rev);
  assert.equal(revisionOfCommit(root, "planted: < became <="), null);
});

test("G4, C14 (V2R-4): reviewer names compare without case or surrounding space: \"Bob\" and \"bob \" are one reviewer, short of min_reviewers 2", () => {
  const cfg = lenient();
  cfg.review.required = true; cfg.review.min_reviewers = 2; cfg.review.tau = 0.5;
  const c = policyContract();
  const j = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const rv = (/** @type {string} */ who) => attFor(c, { kind: "review", rev: REV, lens: "claim-coverage", score: 1, confidence: 1, reviewer: who, by: who });
  const bodies = greenLedger().map((b) => ({ ...b, author: "dev" }));
  const r = decide(gateInput({ contract: c, config: cfg, bodies, attested: [j, rv("Bob"), rv("bob ")] }));
  assert.deepEqual(r.soft.reviewers, ["Bob"]);
  assert.ok(r.failures.some((f) => /1 reviewer\(s\) recorded, 2 required/.test(f)), r.failures.join("\n"));
  assert.equal(decide(gateInput({ contract: c, config: cfg, bodies, attested: [j, rv("Bob"), rv("Ann")] })).decision, "commit");
});

test("G4 (V3-9): reviewer names are compared after Unicode normalisation (NFKC), with format characters removed: \"Bob\", \"Bob\u200B\" and full-width \"Ｂｏｂ\" are one reviewer; the checks' author with a zero-width space is still the author", () => {
  const cfg = lenient();
  cfg.review.required = true; cfg.review.min_reviewers = 2; cfg.review.tau = 0.5;
  const c = policyContract();
  const j = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const rv = (/** @type {string} */ who) => attFor(c, { kind: "review", rev: REV, lens: "claim-coverage", score: 1, confidence: 1, reviewer: who, by: who });
  const bodies = greenLedger().map((b) => ({ ...b, author: "dev" }));
  for (const twin of ["Bob\u200B", "\uFF22\uFF4F\uFF42", "B\u00ADob", " bob\u2060 "]) {
    const r = decide(gateInput({ contract: c, config: cfg, bodies, attested: [j, rv("Bob"), rv(twin)] }));
    assert.equal(r.soft.reviewers.length, 1, JSON.stringify(twin));
    assert.ok(r.failures.some((f) => /1 reviewer\(s\) recorded, 2 required/.test(f)), JSON.stringify(twin));
  }
  // the author of the checks, spelt with a zero-width space, is still the author: the review does not count
  const self = decide(gateInput({ contract: c, config: cfg, bodies, attested: [j, rv("Ann"), rv("dev\u200B")] }));
  assert.equal(self.decision, "reject", self.failures.join("\n"));
  // a letter from another script is another name: names are statements, not identities (10-limits)
  assert.equal(decide(gateInput({ contract: c, config: cfg, bodies, attested: [j, rv("Bob"), rv("B\u043Eb")] })).soft.reviewers.length, 2);
});

test("AT12, Q2 (V3-11): when every line of the file is refused, the gate says lines are refused, not \"0 record(s)\"; a quarantine whose flake line was refused says so", () => {
  const root = desk();
  const file = join(root, ".harness", "attested.jsonl");
  // both lines edited by hand: the judgement's verdict and the flake record's reason; ids kept, so both are refused
  writeFileSync(file, readFileSync(file, "utf8").trim().split("\n").map((l) => { const r = JSON.parse(l); if (r.kind === "judgement") r.verdict = "fail"; else r.reason = "timing"; return canon(r); }).join("\n") + "\n");
  // as in CI: a fresh ledger, so the flake runs are only in the (refused) record
  rmSync(join(root, ".harness", "ledger.jsonl"));
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN), "--author", "dev"], DESK).code, 0);
  const g = cli(root, ["gate", "--as-of", TODAY], DESK);
  assert.equal(g.code, 3, g.out);
  assert.doesNotMatch(g.out, /0 record\(s\) of \.harness\/attested\.jsonl/);
  assert.match(g.out, /2 line\(s\) of \.harness\/attested\.jsonl are refused/);
  const rep = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8"));
  const f = rep.obligations.find((/** @type {any} */ o) => o.id === "C1.f");
  assert.match(f.detail, /its flake record in \.harness\/attested\.jsonl was refused/);
  assert.doesNotMatch(f.detail, /older version/);
});

test("AT12 (V2R-8, R2): with no lock, the records of the file do not count; the gate refuses and lists each as not anchored", () => {
  const root = desk({ quarantine: false });
  rmSync(join(root, ".harness", "lock.json"));
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN)], DESK).code, 0);
  const g = cli(root, ["gate", "--as-of", TODAY], DESK);
  assert.equal(g.code, 3, g.out);
  assert.match(g.out, /lock\.json is missing: 1 record\(s\) of \.harness\/attested\.jsonl are not anchored by any lock, so none of them counts/);
  const rep = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8"));
  assert.equal(rep.attested[0].status, "not anchored");
  assert.equal(ob(rep, "C2.p").status, "fail", "the judgement did not count");
  // the pure gate: records it is not told are anchored never count
  const c = policyContract();
  const pass = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  assert.equal(decide(gateInput({ contract: c, attested: [pass], attestedAnchored: undefined })).decision, "reject");
});

test("AT7 (V2R-6, R3): after a hand-added and a removed record, harness lock and lock --check list each change: kind, target, by, how made, id", () => {
  const root = desk({ quarantine: false });
  const file = join(root, ".harness", "attested.jsonl");
  const j = JSON.parse(readFileSync(file, "utf8").trim());
  const extra = { ...j, target: "C2.p", by: "Mallory", via: "terminal" };
  delete extra.id;
  const forged = { ...extra, id: attestedId(extra) };
  writeFileSync(file, canon(forged) + "\n"); // Dana's judgement removed, Mallory's added by hand
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 2);
  assert.match(chk.out, new RegExp(`\\+ judgement C2\\.p pass by Mallory \\(at a terminal\\) on \\S+ {2}${forged.id.slice(0, 12)}`));
  assert.match(chk.out, new RegExp(`- judgement C2\\.p pass by Dana \\(without a terminal: the test switch\\) on \\S+ {2}${j.id.slice(0, 12)}`));
  const l = cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(l.code, 0);
  assert.match(l.out, /a line written by hand can claim anything/);
  assert.match(l.out, new RegExp(`\\+ judgement C2\\.p pass by Mallory \\(at a terminal\\)[^\\n]*${forged.id.slice(0, 12)}`));
});

test("AT7 (V3-1, amended: a person's record at a terminal used to move the lock; R3, M16, V3-8) at a pseudo-terminal: no record moves the lock, whoever makes it; harness lock lists every change and writes only when the person types how many there are", { skip: NO_TTY }, () => {
  const root = desk({ quarantine: false, judge: false });
  const lockFile = join(root, ".harness", "lock.json");
  const locked = readFileSync(lockFile, "utf8");
  // a person-only act at a terminal (or an agent with a terminal: the harness cannot tell): written, the lock stays
  const j = tty(root, ["record", "--format", "judgement", "--target", "C2.p", "--verdict", "pass", "--by", "Dana", "--as-of", TODAY]);
  assert.ok(j);
  assert.equal(j.code, 0, j.out);
  assert.match(j.out, /the lock was not moved: only `harness lock` moves it/);
  assert.equal(readFileSync(lockFile, "utf8"), locked);
  // an open command at a terminal (what an agent's terminal gives): a review and an observed fail-first run
  const rv = tty(root, ["record", "--format", "review", "--lens", "claim-coverage", "--score", "1", "--confidence", "1", "--reviewer", "Reviewer One", "--as-of", TODAY]);
  assert.equal(rv?.code, 0, rv?.out);
  const ff = tty(root, ["run", "--fail-first", "--target", "C1.a", "--by", "agent", "--as-of", TODAY, "--", "sh", "-c", "exit 1"]);
  assert.equal(ff?.code, 0, ff?.out);
  assert.equal(readFileSync(lockFile, "utf8"), locked, "nothing moved the lock");
  // a hand edit on top
  const file = join(root, ".harness", "attested.jsonl");
  const rec = JSON.parse(readFileSync(file, "utf8").trim().split("\n")[0]);
  const hand = { ...rec, by: "Mallory" };
  delete hand.id;
  writeFileSync(file, readFileSync(file, "utf8") + canon({ ...hand, id: attestedId(hand) }) + "\n");
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 2);
  for (const re of [/\+ judgement C2\.p pass by Mallory/, /\+ judgement C2\.p pass by Dana \(at a terminal/, /\+ review Reviewer One/, /\+ failfirst C1\.a/]) assert.match(chk.out, re);
  // CI's gate would not count any of them
  assert.equal(cli(root, ["gate", "--as-of", TODAY], DESK).code, 3);
  // the person is shown the four changes; a wrong number, an empty line and the end of the input write nothing
  for (const [input, why] of /** @type {const} */ ([["3\n", /"3" is not the number of changes listed/], ["lock\n", /"lock" is not the number of changes listed/], ["\n", /no number was typed/], ["\x04", /no answer \(the input ended\)/]])) {
    const r = tty(root, ["lock", "--as-of", TODAY], input);
    assert.equal(r?.code, 3, `${JSON.stringify(input)}: ${r?.out}`);
    assert.match(String(r?.out), /Since the last lock: 4 change\(s\)/);
    assert.match(String(r?.out), /Type the number of changes listed above/);
    assert.match(String(r?.out), why);
    assert.equal(readFileSync(lockFile, "utf8"), locked, `${JSON.stringify(input)} wrote nothing`);
  }
  const yes = tty(root, ["lock", "--as-of", TODAY], " 4 \n");
  assert.equal(yes?.code, 0, yes?.out);
  assert.equal(cli(root, ["lock", "--check"], DESK).code, 0);
  // the same for sign: the end of the input is a refusal, not a silent exit 0 (V3-8)
  const s = tty(root, ["sign", "--by", "Dana", "--as-of", TODAY], "\x04");
  assert.equal(s?.code, 3, s?.out);
  assert.match(String(s?.out), /not signed: no answer/);
});

/** A fail-first record as R4 asks for it: bound to the contract and the obligation, with the cases that failed. @param {any} contract @param {string} target @param {Record<string, unknown>} [extra] */
const ffFor = (contract, target, extra = {}) => attFor(contract, { kind: "failfirst", rev: "c".repeat(40), target, base_rev: "c".repeat(40), verdict: "fail", cases: [""], how: "observed", output_sha256: "d".repeat(64), command: ["pytest", "-k", target], obligation_sha256: obligationHash(contract, target), by: "dev", ...extra });

test("FF1, AT4 (V2R-3, R4): a fail-first record counts only for the contract version and obligation it was made for, and only while a case that failed is among the target's cases now", () => {
  const cfg = lenient();
  cfg.calibration.fail_first = "require";
  const c = signed(baseContract());
  const all = ["C1.a", "C1.b", "C2.a"].map((t) => ffFor(c, t));
  assert.equal(decide(gateInput({ contract: c, config: cfg, attested: all })).decision, "commit");
  // the claim re-signed with one word changed: every fail-first record of the old version is stale
  const c2 = baseContract();
  c2.claims[0].statement += " Really.";
  const r = decide(gateInput({ contract: signed(c2), config: cfg, attested: all }));
  assert.equal(r.decision, "reject");
  assert.match(r.failures.join("\n"), /never seen failing: C1\.a, C1\.b, C2\.a/);
  assert.ok(r.attested.every((l) => l.status === "stale" && /another version of the contract/.test(l.why)), JSON.stringify(r.attested));
  // a fail-first record whose failing case is not among C1.a's cases at this revision: not this check
  const other = decide(gateInput({ contract: c, config: cfg, attested: [ffFor(c, "C1.a", { cases: ["test_C1_a__adds_two"] }), all[1], all[2]] }));
  assert.match(other.failures.join("\n"), /never seen failing: C1\.a/);
  // a hand-written record with no mark of observation and no person: does not count
  const bare = attFor(c, { kind: "failfirst", rev: REV, target: "C1.a", base_rev: "deadbeef", verdict: "fail", by: "agent", cases: [""], obligation_sha256: obligationHash(c, "C1.a") });
  assert.match(decide(gateInput({ contract: c, config: cfg, attested: [bare, all[1], all[2]] })).failures.join("\n"), /never seen failing: C1\.a/);
});

test("FF1 (V2R-3, R4): an attested fail-first record counts, and every report says attested by who, not observed; an old ledger fail-first record without these marks does not count", () => {
  const cfg = lenient();
  cfg.calibration.fail_first = "require";
  const c = signed(baseContract());
  const att1 = ffFor(c, "C1.a", { how: "attested", output_sha256: undefined, command: undefined, by: "Ana", via: "terminal" });
  const r = decide(gateInput({ contract: c, config: cfg, attested: [att1, ffFor(c, "C1.b"), ffFor(c, "C2.a")] }));
  assert.equal(r.decision, "commit", r.failures.join("\n"));
  assert.ok(r.notes.some((n) => /Fail-first attested by Ana, not observed: C1\.a/.test(n)), r.notes.join("\n"));
  assert.match(String(r.attested.find((l) => l.target === "C1.a")?.verdict), /attested by Ana, not observed/);
  const old = ["C1.a", "C1.b", "C2.a"].map((target) => ({ kind: "failfirst", rev: "c".repeat(40), target, base_rev: "base", verdict: "fail" }));
  assert.equal(decide(gateInput({ contract: c, config: cfg, bodies: [...greenLedger(), ...old] })).decision, "reject");
});

test("Q2, AT4 (V2R-3, R4): flake evidence is bound to the contract version and its obligation: re-signed, the quarantine has no evidence until a person adds it again", () => {
  const c = signed(baseContract());
  const runs = [result("C2.a", "pass"), result("C2.a", "fail")].map((b, i) => { const x = { ...b, author: `r${i}`, prev: "" }; return { ...x, id: idOf(x) }; });
  const flake = attFor(c, { kind: "flake", target: "C2.a", cases: [""], runs, by: "ana", reason: "timing", obligation_sha256: obligationHash(c, "C2.a") });
  const q = [{ target: "C2.a", reason: "timing", owner: "ana", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }];
  assert.equal(ob(decide(gateInput({ contract: c, attested: [flake], quarantine: q })), "C2.a").status, "quarantined");
  const c2 = baseContract();
  c2.claims[1].statement += " Really.";
  const r = decide(gateInput({ contract: signed(c2), attested: [flake], quarantine: q }));
  assert.equal(ob(r, "C2.a").status, "fail");
  assert.equal(r.attested[0].status, "stale");
});

test("FF1 (V2R-3, R4) CLI: an agent's hand-written JUnit is not a fail-first run; harness run --fail-first sees the check fail, and the record counts once a person locks it; re-signed with one word changed, it does not", () => {
  const root = desk({ quarantine: false });
  const cfgFile = join(root, ".harness", "config.json");
  writeFileSync(cfgFile, JSON.stringify({ ...JSON.parse(readFileSync(cfgFile, "utf8")), calibration: { fail_first: "require" } }, null, 2) + "\n");
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  const fake = report([["[C1.a] refuses an overlapping slot", "fail"]]);
  assert.equal(cli(root, ["record", "--format", "failfirst", "--target", "C1.a", "--base-rev", "deadbeef", "--file", fake, "--by", "agent"], DESK).code, 3, "the verifier's attack: no terminal, no switch");
  const out = join(tmp(), "base.xml");
  const script = (/** @type {string} */ status) => put(tmp(), "t.mjs", `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(out)}, ${JSON.stringify(readFileSync(report([["[C1.a] refuses an overlapping slot", status], ["[C1.f] steady case", "pass"]]), "utf8"))});\nprocess.exit(${status === "fail" ? 1 : 0});\n`);
  const passes = cli(root, ["run", "--fail-first", "--target", "C1.a", "--by", "agent", "--file", out, "--", process.execPath, script("pass")], DESK);
  assert.equal(passes.code, 3, "it must fail on the old code");
  assert.match(passes.err, /C1\.a was pass in this run/);
  const stale = cli(root, ["run", "--fail-first", "--target", "C1.a", "--by", "agent", "--file", out, "--", process.execPath, "-e", "process.exit(1)"], DESK);
  assert.equal(stale.code, 3, "a report the run did not write");
  assert.match(stale.err, /was not written by this run/);
  // FF1 (V3-3, amended: this test used to run the fail-first at the code it then gated): the old code is put in place
  // first, as 09 says, and restored after, so the run is about other code
  const good = readFileSync(join(root, "src", "booking.py"), "utf8");
  put(root, "src/booking.py", "def overlaps(a, b):\n    return False\n");
  const seen = cli(root, ["run", "--fail-first", "--target", "C1.a", "--by", "agent", "--file", out, "--", process.execPath, script("fail")], DESK);
  assert.equal(seen.code, 0, seen.err);
  assert.match(seen.out, /FAILED FIRST, observed: .* failing: t › \[C1\.a\] refuses an overlapping slot/);
  const env = { ...DESK };
  for (const t of ["C1.f"]) assert.equal(cli(root, ["run", "--fail-first", "--target", t, "--by", "agent", "--", process.execPath, "-e", "process.exit(1)"], env).code, 0);
  put(root, "src/booking.py", good);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN), "--author", "dev"], DESK).code, 0);
  assert.equal(cli(root, ["gate", "--as-of", TODAY], DESK).code, 3, "made without a terminal: not anchored until a person locks");
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  const g = JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out);
  // C1.a's failing case runs at this revision: seen failing; C1.f's whole-check fail-first names a case ("") that no run here has
  assert.deepEqual(g.calibration.fail_first_missing, ["C1.f"]);
  assert.match(g.attested.find((/** @type {any} */ l) => l.kind === "failfirst" && l.target === "C1.a").verdict, /^fail \(observed: `.*` failed on /);
  // the claim re-signed with one word changed: the fail-first record does not carry over
  const c = JSON.parse(readFileSync(join(root, ".harness", "contract.json"), "utf8"));
  c.claims[0].statement = c.claims[0].statement.replace("No two", "No two or more");
  delete c.signature;
  writeContract(root, c);
  assert.equal(cli(root, ["sign", "--by", "Ana", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  const re = JSON.parse(cli(root, ["gate", "--as-of", TODAY, "--json"], DESK).out);
  assert.deepEqual(re.calibration.fail_first_missing, ["C1.a", "C1.f"]);
  assert.ok(re.attested.filter((/** @type {any} */ l) => l.kind === "failfirst").every((/** @type {any} */ l) => l.status === "stale"));
});

/** Append person-made records to a desk's local ledger by hand, as a version before 0.2.0 (or a forger) would. @param {string} root @param {Array<Record<string, unknown>>} bodies */
function intoLedger(root, bodies) {
  const ledgerFile = join(root, ".harness", "ledger.jsonl");
  const contract = JSON.parse(readFileSync(join(root, ".harness", "contract.json"), "utf8"));
  const lines = readFileSync(ledgerFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  for (const body of bodies) {
    const b = { contract_sha256: contractHash(contract), recorded_in_ci: false, ...body, prev: lines[lines.length - 1].id };
    lines.push({ ...b, id: idOf(b) });
  }
  writeFileSync(ledgerFile, lines.map((l) => canon(l)).join("\n") + "\n");
}

test("AT10 (V2R-5, V2R-11, R5): attest --from-ledger shows each record in full before copying, says which are for other code, copies no fail-first, and every report says copied from a ledger", () => {
  const root = desk({ judge: false, quarantine: false });
  const rev = cli(root, ["rev"], DESK).out.trim();
  intoLedger(root, [
    { kind: "judgement", rev, target: "C2.p", verdict: "pass", by: "Dana", note: "", via: "terminal" },
    { kind: "review", rev: "b".repeat(40), lens: "claim-coverage", score: 0.9, confidence: 1, reviewer: "Pat", note: "" },
    { kind: "failfirst", rev, target: "C1.a", base_rev: "x", verdict: "fail" },
  ]);
  const g = cli(root, ["gate", "--as-of", TODAY, "--json"], DESK);
  const note = JSON.parse(g.out).notes.find((/** @type {string} */ n) => /local ledger only/.test(n)) ?? "";
  assert.doesNotMatch(note, /as a version before 0\.2\.0 wrote them/, "the note does not vouch for them");
  assert.match(note, /written by hand/);
  assert.match(note, /lists each and asks/);
  const a = cli(root, ["attest", "--from-ledger", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(a.code, 0, a.err);
  assert.match(a.out, /judgement C2\.p pass by Dana \(the ledger says: at a terminal\) on .* for this contract, for this code/);
  assert.match(a.out, /review Pat claim-coverage 0\.9 @ 1 .* made for other code: it will be listed as stale; judge again/);
  assert.match(a.out, /left in the ledger: fail-first C1\.a/);
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN), "--author", "dev"], DESK).code, 0);
  const after = cli(root, ["gate", "--as-of", TODAY], DESK);
  assert.match(after.out, /judgement C2\.p pass by Dana on \S+ \(copied from a ledger\)/);
  const rep = JSON.parse(readFileSync(join(root, ".harness", "gate.json"), "utf8"));
  assert.ok(rep.attested.filter((/** @type {any} */ l) => l.kind !== "failfirst").every((/** @type {any} */ l) => l.copied === true));
  assert.match(readFileSync(join(root, ".harness", "GATE.md"), "utf8"), /copied from a ledger/);
});

test("AT10 (R5) at a pseudo-terminal: attest --from-ledger asks, and copies nothing unless the person types copy; a ledger that does not verify is refused", { skip: NO_TTY }, () => {
  const root = desk({ judge: false, quarantine: false });
  const rev = cli(root, ["rev"], DESK).out.trim();
  intoLedger(root, [{ kind: "judgement", rev, target: "C2.p", verdict: "pass", by: "Dana", note: "", via: "terminal" }]);
  const no = tty(root, ["attest", "--from-ledger", "--as-of", TODAY], "no\n");
  assert.equal(no?.code, 3, no?.out);
  assert.match(String(no?.out), /Type "copy" to copy these records/);
  assert.equal(existsSync(join(root, ".harness", "attested.jsonl")) ? readFileSync(join(root, ".harness", "attested.jsonl"), "utf8").trim() : "", "");
  const yes = tty(root, ["attest", "--from-ledger", "--as-of", TODAY], "copy\n");
  assert.equal(yes?.code, 0, yes?.out);
  // a ledger edited after the fact does not verify: nothing is copied from it
  const ledgerFile = join(root, ".harness", "ledger.jsonl");
  writeFileSync(ledgerFile, readFileSync(ledgerFile, "utf8").replace('"verdict":"pass"', '"verdict":"fail"'));
  const bad = cli(root, ["attest", "--from-ledger", "--as-of", TODAY], { ...DESK, ...SIGN });
  assert.equal(bad.code, 3);
});

test("AT8 (V2R-9, R6): a record is \"used\" only when the decision read it; a judgement of a non-policy obligation, a flake record with no quarantine and a waiver for other content are \"unused\"", () => {
  const c = policyContract();
  const j = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const off = attFor(c, { kind: "judgement", rev: REV, target: "C1.a", verdict: "pass", by: "Dana" });
  const runs = [result("C1.a", "pass"), result("C1.a", "fail")].map((b, i) => { const x = { ...b, author: `r${i}`, prev: "" }; return { ...x, id: idOf(x) }; });
  const flake = attFor(c, { kind: "flake", target: "C1.a", cases: [""], runs, by: "ana", reason: "timing", obligation_sha256: obligationHash(c, "C1.a") });
  const r = decide(gateInput({ contract: c, attested: [j, off, flake] }));
  const st = Object.fromEntries(r.attested.map((l) => [l.id, l.status]));
  assert.equal(st[j.id.slice(0, 12)], "used");
  assert.equal(st[off.id.slice(0, 12)], "unused");
  assert.equal(st[flake.id.slice(0, 12)], "unused");
  assert.match(String(r.attested.find((l) => l.id === off.id.slice(0, 12))?.why), /not a policy obligation/);
  assert.ok(r.notes.some((n) => /1 used here, 2 unused, 0 stale, 0 retracted, 0 not anchored/.test(n)), r.notes.join("\n"));
});

test("AT8 (V2R-7, R6) CLI: with 21 stale records, the console still shows the records the decision rests on first, then counts the rest", () => {
  const root = desk({ quarantine: false });
  const file = join(root, ".harness", "attested.jsonl");
  const j = JSON.parse(readFileSync(file, "utf8").trim());
  const lines = [readFileSync(file, "utf8").trim()];
  for (let i = 0; i < 21; i++) { const b = { ...j, rev: `${String(i).padStart(2, "0")}${"e".repeat(38)}`, by: `Old ${i}` }; delete b.id; lines.push(canon({ ...b, id: attestedId(b) })); }
  writeFileSync(file, lines.join("\n") + "\n");
  assert.equal(cli(root, ["lock", "--as-of", TODAY], { ...DESK, ...SIGN }).code, 0);
  assert.equal(cli(root, ["record", "--format", "junit", "--file", report(GREEN)], DESK).code, 0);
  const g = cli(root, ["gate", "--as-of", TODAY], DESK);
  assert.equal(g.code, 2, "C1.f is flaky and not quarantined in this desk; the point here is the listing");
  const block = g.out.slice(g.out.indexOf("from .harness/attested.jsonl"));
  assert.match(block, /from \.harness\/attested\.jsonl \(22\):\n {4}used {6}judgement C2\.p pass by Dana/);
  assert.match(block, /1 used; not counted: 21 stale, 0 unused, 0 retracted, 0 not anchored/);
  const md = readFileSync(join(root, ".harness", "GATE.md"), "utf8");
  assert.ok(md.indexOf("### Records the decision rests on") < md.indexOf("### Records that did not count"), "GATE.md: used first");
});

test("AT1 (V2R-10, R7): a field the reader does not know, or a kind it does not know, is a refusal naming the record and the field; a day that is not a real date is refused, and one after the gate's day too", () => {
  const dir = tmp();
  const f = join(dir, "attested.jsonl");
  const sneaky = att({ kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", recorded_in_ci_really: true });
  const odd = att({ kind: "blessing", rev: REV, target: "C1.h", by: "Dana" });
  const badDay = att({ kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", on: "2099-13-45" });
  const badCopy = att({ kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", from_ledger: "not-an-id" });
  writeFileSync(f, [sneaky, odd, badDay, badCopy].map((r) => canon(r)).join("\n") + "\n");
  const p = readAttested(f).problems.join("\n");
  assert.match(p, /line 1 \(judgement C1\.h by Dana\): it has a field this file does not know: recorded_in_ci_really/);
  assert.match(p, /line 2 \(blessing C1\.h by Dana\): "blessing" is not a kind this file holds/);
  assert.match(p, /line 3 .*on: YYYY-MM-DD, a real date/);
  writeFileSync(f, canon(att({ kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", on: "2026-02-30" })) + "\n");
  assert.match(readAttested(f).problems.join("\n"), /a real date/, "February 30th is not a day (mutant N18)");
  assert.match(p, /line 4 .*from_ledger/);
  const c = policyContract();
  const future = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", on: "2027-01-01" });
  const r = decide(gateInput({ contract: c, attested: [future] }));
  assert.equal(r.decision, "invalid");
  assert.match(r.refusals.join("\n"), /says it was made on 2027-01-01, after 2026-12-07/);
});

test("PF5, AT5 (V2R-10, R7): a waiver counts only for the file it names: one naming another path is unused, even for the same content", () => {
  const c = baseContract();
  c.claims[0].obligations[2] = { id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "code", statement: "theorem t : True", theorem: "t", module: "P.A", context: [] } };
  const s = signed(c);
  const sha = "5".repeat(64);
  const scan = { files: [{ path: "P/A.lean", sha256: sha, found: ["sorry"] }], forbidden: ["sorry"] };
  const w = (/** @type {string} */ path) => attFor(s, { kind: "waiver", rev: REV, target: "C1.p", marker: "sorry", path, sha256: sha, reason: "in a string", by: "Ana" });
  const cfg = lenient();
  /** @type {any} */ (cfg).proof = { forbid: {}, require_run: false };
  const proofRec = { kind: "result", rev: REV, target: "C1.p", verdict: "pass", format: "proof", counts: { total: 1, pass: 1, fail: 0, error: 0, skipped: 0 }, proof: { engine: "lean4", statement_sha256: "x", statement_found: true, ...scan } };
  const right = decide(gateInput({ contract: s, config: cfg, bodies: [...greenLedger().slice(0, 2), proofRec], attested: [w("P/A.lean")] }));
  const wrong = decide(gateInput({ contract: s, config: cfg, bodies: [...greenLedger().slice(0, 2), proofRec], attested: [w("Other/B.lean")] }));
  assert.equal(right.attested[0].status, "used", JSON.stringify(right.obligations.find((o) => o.id === "C1.p")));
  assert.equal(wrong.attested[0].status, "unused");
});

test("RT2, AT3 (V2R-10, R7): the messages say where a retraction is, and what to do with merge conflict markers", () => {
  const c = policyContract(true);
  const fail = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "fail", by: "Dana" });
  const back = attFor(c, { kind: "retract", rev: REV, retracts: fail.id, reason: "changed my mind", by: "Dana" });
  assert.match(decide(gateInput({ contract: c, attested: [back, fail] })).refusals.join("\n"), /\.harness\/attested\.jsonl retracts a failing judgement of C1\.h/);
  const dir = tmp();
  const f = join(dir, "attested.jsonl");
  writeFileSync(f, `<<<<<<< HEAD\n${canon(fail)}\n=======\n${canon(back)}\n>>>>>>> other\n`);
  const p = readAttested(f).problems;
  assert.equal(readAttested(f).records.length, 2, "the records on both sides are intact");
  assert.match(p.join("\n"), /line 1 is a merge conflict marker: remove the marker lines and keep the records on both sides/);
  assert.doesNotMatch(p.join("\n"), /have the person make that record again/);
});

test("AT1 (R7): the schema of a line names exactly the fields the reader accepts, and allows no other", async () => {
  const { COMMON_FIELDS, KIND_FIELDS } = await import("../skills/test-harness/scripts/lib/attest.mjs");
  const schema = JSON.parse(readFileSync(join(REPO, "skills", "test-harness", "schemas", "attested-record.schema.json"), "utf8"));
  assert.deepEqual(Object.keys(schema.properties).sort(), [...new Set([...COMMON_FIELDS, ...Object.values(KIND_FIELDS).flat()])].sort());
  assert.equal(schema.additionalProperties, false);
});

// ───────────────────────────────────────── the verifier's surviving mutants (verify2-records.md, section d), each held here

test("AT1, AT6 (mutants M3, M4, M14, M18, M19, M22): the reader refuses a flake run made with --rev, runs that are not two at one revision (the same run twice is one), and a record without its target, a real verdict or its maker", () => {
  const c = signed(baseContract());
  const run = (/** @type {Record<string, unknown>} */ extra) => { const x = { ...result("C1.a"), prev: "", ...extra }; return { ...x, id: idOf(x) }; };
  const flake = (/** @type {any[]} */ runs) => att({ kind: "flake", target: "C1.a", cases: [""], runs, by: "x", obligation_sha256: obligationHash(c, "C1.a") });
  const dir = tmp();
  const f = join(dir, "attested.jsonl");
  const problems = (/** @type {Record<string, unknown>} */ r) => { writeFileSync(f, canon(r) + "\n"); return readAttested(f).problems.join("\n"); };
  const a = run({ author: "1" });
  const b = run({ author: "2", verdict: "fail" });
  assert.equal(problems(flake([a, b])), "", "two runs at one revision: a good record");
  assert.match(problems(flake([a, run({ author: "2", verdict: "fail", rev_override: true })])), /explicit --rev/, "M3");
  assert.match(problems(flake([a, run({ author: "2", verdict: "fail", rev: "b".repeat(40) })])), /not two runs at one revision/, "M4");
  assert.match(problems(flake([a, a])), /not two runs at one revision/, "M14: the same run twice is one run");
  const j = { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" };
  assert.match(problems(att({ ...j, target: undefined })), /names no target/, "M18");
  assert.match(problems(att({ ...j, verdict: "maybe" })), /verdict of pass or fail/, "M19");
  assert.match(problems(att({ ...j, by: undefined })), /who made it/, "M22");
  assert.match(problems(att({ ...j, by: "  " })), /who made it/, "M22: blank");
});

test("Q2, AT6 (mutants M13, M14): the runs of a flake record show the other cases of a quarantined obligation, and a run carried twice is counted once", async () => {
  const { flakeEvidence } = await import("../skills/test-harness/scripts/lib/gate.mjs");
  const c = signed(baseContract());
  const run = (/** @type {Array<[string, string]>} */ cases, /** @type {string} */ who) => { const x = { ...result("C2.a", cases.some(([, s]) => s !== "pass") ? "fail" : "pass", { author: who, cases: cases.map(([name, status]) => ({ name, status })) }), prev: "" }; return { ...x, id: idOf(x) }; };
  const r1 = run([["steady", "pass"], ["timing", "pass"]], "1");
  const r2 = run([["steady", "pass"], ["timing", "fail"]], "2");
  const flake = att({ kind: "flake", target: "C2.a", cases: ["timing"], runs: [r1, r2], by: "ana", reason: "t", obligation_sha256: obligationHash(c, "C2.a") });
  // M14: the ledger holds the same runs the flake record carries: each is one run
  const ev = flakeEvidence(/** @type {any} */ ([r1, r2, { ...flake, prev: "" }]), "C2.a");
  assert.equal(ev.runs.length, 2);
  // M13: at this code only the set-aside case ran; the flake record shows "steady" is a case of C2.a: it must run too
  const q = [{ target: "C2.a", reason: "t", owner: "ana", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: ["timing"] }];
  const onlySetAside = result("C2.a", "fail", { cases: [{ name: "timing", status: "fail" }] });
  const r = decide(gateInput({ contract: c, bodies: [...greenLedger().slice(0, 2), onlySetAside], attested: [flake], quarantine: q }));
  assert.equal(ob(r, "C2.a").status, "fail");
  assert.match(ob(r, "C2.a").detail, /Only the set-aside case\(s\) were recorded; did not run at this revision: steady/);
});

test("AT4, AT8 (mutants M10, M17): a waiver made for another contract is stale; a record naming no obligation or kept case of this contract is stale, with the reason", () => {
  const c = signed(baseContract());
  const w = att({ kind: "waiver", rev: REV, target: "C1.a", marker: "sorry", path: "P/A.lean", sha256: "5".repeat(64), reason: "r", by: "Ana", contract_sha256: "0".repeat(64) });
  const ghost = attFor(c, { kind: "judgement", rev: REV, target: "C9.z", verdict: "pass", by: "Dana" });
  const r = decide(gateInput({ contract: c, attested: [w, ghost] }));
  const why = Object.fromEntries(r.attested.map((l) => [l.kind, `${l.status}: ${l.why}`]));
  assert.match(why.waiver, /^stale: made for another version of the contract/, "M10");
  assert.match(why.judgement, /^stale: names C9\.z, which is not an obligation or a kept case/, "M17");
});

test("AT3 (mutant M9): appending a record already in the file writes nothing; the file holds it once", async () => {
  const { appendAttested } = await import("../skills/test-harness/scripts/lib/attest.mjs");
  const f = join(tmp(), "attested.jsonl");
  const body = { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana", via: "terminal", on: "2026-12-07", contract_sha256: HASH };
  assert.equal(appendAttested(f, body).added, true);
  assert.equal(appendAttested(f, body).added, false);
  assert.equal(readFileSync(f, "utf8").trim().split("\n").length, 1);
});

test("FF1 (mutants N5b, N8b): a fail-first ledger record made for another contract does not count; run --fail-first of a command that passes records nothing", () => {
  const cfg = lenient();
  cfg.calibration.fail_first = "require";
  const c = signed(baseContract());
  const c2 = baseContract();
  c2.claims[0].statement += " Really.";
  const other = signed(c2);
  // obligation_sha256 is C1.a's of the current contract; the contract hash is another version's
  const ffs = ["C1.a", "C1.b", "C2.a"].map((t) => ({ ...failFirst(t), contract_sha256: contractHash(other) }));
  assert.match(decide(gateInput({ contract: c, config: cfg, bodies: [...greenLedger(), ...ffs] })).failures.join("\n"), /never seen failing: C1\.a, C1\.b, C2\.a/);
  const root = desk({ quarantine: false, judge: false });
  const before = existsSync(join(root, ".harness", "attested.jsonl")) ? readFileSync(join(root, ".harness", "attested.jsonl"), "utf8") : "";
  const ok = cli(root, ["run", "--fail-first", "--target", "C1.a", "--by", "agent", "--", process.execPath, "-e", "0"], DESK);
  assert.equal(ok.code, 3);
  assert.match(ok.err, /passed \(exit 0\): a fail-first run must fail on the old code/);
  assert.equal(existsSync(join(root, ".harness", "attested.jsonl")) ? readFileSync(join(root, ".harness", "attested.jsonl"), "utf8") : "", before);
});

test("AT8 (mutant N10): a review at this revision is used; one for other code is stale", () => {
  const c = policyContract();
  const j = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const here = attFor(c, { kind: "review", rev: REV, lens: "claim-coverage", score: 0.9, confidence: 1, reviewer: "Pat", by: "Pat" });
  const there = attFor(c, { kind: "review", rev: "b".repeat(40), lens: "claim-coverage", score: 0.9, confidence: 1, reviewer: "Lee", by: "Lee" });
  const r = decide(gateInput({ contract: c, attested: [j, here, there] }));
  const st = Object.fromEntries(r.attested.map((l) => [l.id, l.status]));
  assert.equal(st[here.id.slice(0, 12)], "used");
  assert.equal(st[there.id.slice(0, 12)], "stale");
});

test("AT4 (mutant N16): flake evidence whose obligation hash is another obligation's is stale, even for this contract version", () => {
  const c = signed(baseContract());
  const runs = [result("C2.a", "pass"), result("C2.a", "fail")].map((b, i) => { const x = { ...b, author: `r${i}`, prev: "" }; return { ...x, id: idOf(x) }; });
  const flake = attFor(c, { kind: "flake", target: "C2.a", cases: [""], runs, by: "ana", reason: "timing", obligation_sha256: obligationHash(c, "C1.a") });
  const q = [{ target: "C2.a", reason: "timing", owner: "ana", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }];
  const r = decide(gateInput({ contract: c, attested: [flake], quarantine: q }));
  assert.equal(r.attested[0].status, "stale");
  assert.match(r.attested[0].why, /another statement of C2\.a/);
  assert.equal(ob(r, "C2.a").status, "fail");
});

test("AT7 (R3): a record removed in a commit is listed with its kind, target and maker, found in the file's history", () => {
  const root = desk({ quarantine: false });
  const file = join(root, ".harness", "attested.jsonl");
  const j = JSON.parse(readFileSync(file, "utf8").trim());
  writeFileSync(file, "");
  git(root, ["add", "-A"]); git(root, ["commit", "-qm", "the judgement removed"]);
  const chk = cli(root, ["lock", "--check"], DESK);
  assert.equal(chk.code, 2);
  assert.match(chk.out, new RegExp(`- judgement C2\\.p pass by Dana \\(without a terminal: the test switch\\) on \\S+ {2}${j.id.slice(0, 12)}`));
});

test("AT12 (R2): a failure says when the records it needs are in the file but not anchored by the lock", () => {
  const c = policyContract();
  const j = attFor(c, { kind: "judgement", rev: REV, target: "C1.h", verdict: "pass", by: "Dana" });
  const r = decide(gateInput({ contract: c, attested: [j], attestedAnchored: false }));
  assert.match(String(r.obligations.find((o) => o.id === "C1.h")?.detail), /1 judgement\(s\) in \.harness\/attested\.jsonl do not count here: by Dana on 2026-12-07, not anchored by the lock/);
  const s2 = signed(baseContract());
  const runs = [result("C2.a", "pass"), result("C2.a", "fail")].map((b, i) => { const x = { ...b, author: `r${i}`, prev: "" }; return { ...x, id: idOf(x) }; });
  const flake = attFor(s2, { kind: "flake", target: "C2.a", cases: [""], runs, by: "ana", reason: "timing", obligation_sha256: obligationHash(s2, "C2.a") });
  const q = [{ target: "C2.a", reason: "timing", owner: "ana", expires: "2026-12-31", added: "2026-12-07", via: "terminal", cases: [""] }];
  assert.match(ob(decide(gateInput({ contract: s2, attested: [flake], quarantine: q, attestedAnchored: false })), "C2.a").detail, /flake evidence in \.harness\/attested\.jsonl is not anchored by the lock/);
});
