#!/usr/bin/env node
// @ts-check
/**
 * The worked example, end to end, in a throwaway copy: record -> refused unsigned -> signed -> commit -> break the code -> reject.
 * Runs the real pytest + Hypothesis suite when Python has both installed; otherwise uses the committed sample report and says so.
 * Exit 0 only if every step ended the way the README says it does.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(REPO, "skills", "test-harness", "scripts", "harness.mjs");
const AS_OF = "2026-12-07"; // fixed so the demo gives the same answer every day; real runs use today's date
const SEED = "20261207";

const work = mkdtempSync(join(tmpdir(), "ath-example-"));
cpSync(join(REPO, "examples", "booking-python"), work, { recursive: true });

/** @type {Array<{ step: string, want: number, got: number }>} */
const steps = [];
/** @param {string} step @param {number} want @param {string[]} args @param {Record<string, string>} [env] @param {boolean} [quiet] */
function harness(step, want, args, env = {}, quiet = false) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: work, encoding: "utf8", env: { ...process.env, ...env }, input: "" });
  const got = r.status ?? -1;
  steps.push({ step, want, got });
  process.stdout.write(`\n# ${step}\n$ harness ${args.join(" ")}\n${quiet ? "" : (r.stdout + r.stderr).trimEnd() + "\n"}  -> exit ${got}${got === want ? "" : `   (EXPECTED ${want})`}\n`);
  return r;
}
/** @param {string[]} args */
const git = (args) => spawnSync("git", args, { cwd: work, encoding: "utf8" });

const py = ["python3", "python"].find((p) => spawnSync(p, ["-c", "import pytest, hypothesis"], { encoding: "utf8" }).status === 0);
/** @returns {string} the report to record */
function runTests() {
  if (!py) return join(work, "reports-sample", "pytest.sample.xml");
  mkdirSync(join(work, "reports"), { recursive: true });
  const r = spawnSync(py, ["-m", "pytest", "-q", "-p", "no:cacheprovider", "--junitxml=reports/pytest.xml", `--hypothesis-seed=${SEED}`], { cwd: work, encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } });
  process.stdout.write(`\n$ pytest --junitxml=reports/pytest.xml --hypothesis-seed=${SEED}\n${(r.stdout ?? "").trimEnd().split("\n").slice(-3).join("\n")}\n`);
  return join(work, "reports", "pytest.xml");
}

process.stdout.write(py ? `Running the real suite with ${py} (pytest + Hypothesis).\n` : "pytest or Hypothesis not found: using the committed sample report (real output, recorded earlier).\n");
const versioned = git(["init", "-q", "-b", "main"]).status === 0 && git(["add", "-A"]).status === 0 && git(["-c", "user.name=example", "-c", "user.email=example@example.invalid", "commit", "-q", "-m", "booking example"]).status === 0;
if (!versioned) process.stdout.write("git not available: evidence will not be bound to a revision (the gate says so).\n");

harness("1. the contract is valid", 0, ["check"]);
harness("2. lay the claims on the grid", 0, ["map"]);
harness("3. reuse before writing: search the shared pack", 0, ["reuse", "search", "overlap", "booking"]);
harness("4. keep a past failure as a permanent case", 0, ["keep", "add", "--title", "back-to-back slots are not a double booking", "--target", "C1.a"]);
harness("5. record what the test tool printed", 0, ["record", "--format", "junit", "--file", runTests(), "--seed", SEED, "--tool", "pytest", "--author", "example-author"]);
harness("6. unsigned contract: the gate refuses", 3, ["gate", "--as-of", AS_OF]);
harness("7. a person signs (demo fixture signature; the CLI refuses this without a terminal unless told it is a test)", 0, ["sign", "--by", "Example Owner (demo fixture, not a real signature)", "--as-of", AS_OF], { HARNESS_SIGN_NONINTERACTIVE: "1" });
harness("8. signed, evidence at this revision, holes listed: commit", 0, ["gate", "--as-of", AS_OF]);
harness("9. a person anchors the state against rollback (test switch: the CLI refuses this without a terminal)", 0, ["lock", "--as-of", AS_OF], { HARNESS_SIGN_NONINTERACTIVE: "1" });

// Break the code the way the classic bug does: touching slots now count as overlapping.
const file = join(work, "booking", "slots.py");
const before = readFileSync(file, "utf8");
const broken = before.replace("a.start < b.end and b.start < a.end", "a.start <= b.end and b.start <= a.end");
if (broken === before) { process.stderr.write("example.mjs: could not plant the bug; slots.py changed shape\n"); process.exit(1); }
writeFileSync(file, broken);
process.stdout.write("\n# planted a bug: `<` became `<=` in booking/slots.py\n");
if (versioned) harness("10. the code changed: yesterday's green is not evidence for today's code", 2, ["gate", "--as-of", AS_OF]);
if (py) {
  harness("11. record the rerun", 0, ["record", "--format", "junit", "--file", runTests(), "--seed", SEED, "--tool", "pytest", "--author", "example-author"]);
  const r = harness("12. the kept case catches the bug: reject", 2, ["gate", "--as-of", AS_OF, "--json"], {}, true);
  const names = (() => { try { return JSON.parse(r.stdout).failures.join(" | "); } catch { return ""; } })();
  process.stdout.write(`  failures: ${names}\n`);
  steps.push({ step: "12b. the failure names the kept case K1", want: 1, got: names.includes("K1") ? 1 : 0 });
}

const bad = steps.filter((s) => s.want !== s.got);
process.stdout.write(`\n${steps.length - bad.length} of ${steps.length} steps ended as documented. Working copy: ${work}\n`);
if (existsSync(join(work, ".harness", "GATE.md"))) process.stdout.write(`Last gate report: ${join(work, ".harness", "GATE.md")}\n`);
for (const b of bad) process.stderr.write(`MISMATCH ${b.step}: wanted ${b.want}, got ${b.got}\n`);
process.exit(bad.length === 0 ? 0 : 1);
