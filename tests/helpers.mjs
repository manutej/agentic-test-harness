// @ts-check
// Shared builders for the law tests. Nothing here is under test.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { idOf } from "../skills/test-harness/scripts/lib/chain.mjs";
import { contractHash } from "../skills/test-harness/scripts/lib/contract.mjs";
import { obligationHash } from "../skills/test-harness/scripts/lib/attest.mjs";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, "..");
export const CLI = join(REPO, "skills", "test-harness", "scripts", "harness.mjs");
/** @param {string} name */
export const fixture = (name) => readFileSync(join(HERE, "fixtures", name), "utf8");

/** Small seeded generator (mulberry32): a failing property is replayed from its seed. @param {number} seed */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @template T @param {T[]} xs @param {() => number} r @returns {T[]} */
export function shuffled(xs, r) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * A small valid contract: two claims, three evidence obligations and one hole.
 * @returns {any}
 */
export function baseContract() {
  return {
    format: "ath-contract/v1",
    story: { id: "S-1", title: "Book a room", as: "a member", want: "to reserve a slot", so: "nobody else takes it", acceptance: ["Given a free slot, when I reserve it, then it is mine."] },
    claims: [
      { id: "C1", statement: "No two confirmed bookings of one room overlap.", obligations: [
        { id: "C1.a", scope: "logic", depth: "example", oracle: "specified", novel: "first claim" },
        { id: "C1.b", scope: "logic", depth: "generated", oracle: "relational", uses: "core/symmetry" },
        { id: "C1.h", scope: "product", depth: "hole", reason: "no browser check yet", owner: "ana", expires: "2027-01-31" },
      ] },
      { id: "C2", statement: "A slot that ends before it starts is refused.", obligations: [
        { id: "C2.a", scope: "logic", depth: "example", oracle: "specified", novel: "domain rule" },
      ] },
    ],
  };
}

/** @param {any} c @param {string} [by] @returns {any} a signed deep copy */
export function signed(c, by = "Ana (test fixture)") {
  const copy = structuredClone(c);
  delete copy.signature;
  copy.signature = { signed_by: by, sha256: contractHash(copy), signed_on: "2026-12-07" };
  return copy;
}

/** @returns {any} */
export function lenient() {
  return { format: "ath-config/v1", reuse: { require: "warn" }, calibration: { fail_first: "warn", mutation: { required: false, min_score: 0.6 } }, review: { required: false, min_reviewers: 1, tau: 0.75, weights: {} }, generated: { require_seed: true } };
}

/** @returns {any} */
export function strict() {
  return { format: "ath-config/v1", reuse: { require: "require" }, calibration: { fail_first: "require", mutation: { required: true, min_score: 0.6 } }, review: { required: true, min_reviewers: 1, tau: 0.75, weights: {} }, generated: { require_seed: true } };
}

/**
 * Build a verified chain in memory from bodies.
 * @param {Array<Record<string, unknown>>} bodies
 * @returns {any[]}
 */
export function chainOf(bodies) {
  /** @type {any[]} */
  const out = [];
  let prev = "";
  for (const b of bodies) {
    const body = { ...b, prev };
    const id = idOf(body);
    out.push({ ...body, id });
    prev = id;
  }
  return out;
}

export const REV = "a".repeat(40);
/** @param {string} target @param {string} [verdict] @param {Record<string, unknown>} [extra] */
export const result = (target, verdict = "pass", extra = {}) => ({ kind: "result", rev: REV, target, verdict, counts: { total: 1, pass: verdict === "pass" ? 1 : 0, fail: verdict === "fail" ? 1 : 0, error: 0, skipped: 0 }, format: "junit", seed: "", author: "", ...extra });

/** Passing evidence for every evidence obligation of baseContract(). */
export const greenLedger = () => [result("C1.a"), result("C1.b", "pass", { seed: "42" }), result("C2.a")];

/**
 * @param {Partial<import("../skills/test-harness/scripts/lib/gate.mjs").GateInput> & { bodies?: Array<Record<string, unknown>>, keptBodies?: Array<Record<string, unknown>> }} [over]
 * @returns {import("../skills/test-harness/scripts/lib/gate.mjs").GateInput}
 */
export function gateInput(over = {}) {
  const { bodies, keptBodies, ...rest } = over;
  return {
    contract: signed(baseContract()), config: lenient(), ledger: chainOf(bodies ?? greenLedger()), kept: chainOf(keptBodies ?? []), quarantine: [],
    // AT12: the loader says whether the lock anchors the file; a pure test of the gate stands for an anchored file
    rev: REV, asOf: "2026-12-07", refusals: [], packItems: new Set(["core/symmetry"]), attestedAnchored: true, ...rest,
  };
}

/** @returns {string} a fresh empty directory */
export function tmp() { return mkdtempSync(join(tmpdir(), "ath-")); }

/**
 * PF9, PF16: a stand-in for a real checker, for tests that cannot have the real one. `run` accepts only an engine's own
 * checker, outside the repository, and never a script for a built-in engine, so the stand-in is a link named like
 * the checker to the Node binary itself, in a folder of its own outside every test repository; a preloaded file runs
 * `js` when Node was started under that name, then exits 0 (unless `js` exits first). Pass `env` to `cli`. Not a checker: tests of real ones find them on PATH.
 * @param {string} name @param {string} js
 * @returns {{ bin: string, path: string, env: Record<string, string> }}
 */
export function standIn(name, js) {
  const bin = tmp();
  const path = join(bin, name);
  symlinkSync(process.execPath, path);
  const stub = join(bin, `stand-in-${name}.cjs`);
  writeFileSync(stub, `if (require("node:path").basename(process.argv0) === ${JSON.stringify(name)}) {\n${js}\nprocess.exit(0);\n}\n`);
  return { bin, path, env: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, NODE_OPTIONS: `--require ${stub}` } };
}

/**
 * Run the real CLI as a child process, never attached to a terminal.
 * @param {string} root
 * @param {string[]} args
 * @param {Record<string, string>} [env]
 */
export function cli(root, args, env = {}) {
  const r = spawnSync(process.execPath, [CLI, args[0], "--root", root, ...args.slice(1)], { encoding: "utf8", env: { ...process.env, ...env }, input: "", maxBuffer: 256 * 1024 * 1024 });
  return { code: r.status ?? -1, out: r.stdout ?? "", err: r.stderr ?? "" };
}

/** @param {string} root @param {any} contract */
export function writeContract(root, contract) {
  mkdirSync(join(root, ".harness"), { recursive: true });
  writeFileSync(join(root, ".harness", "contract.json"), JSON.stringify(contract, null, 2) + "\n");
}

/**
 * Run the real CLI at a pseudo-terminal (util-linux `script`), typing `input`: the way a person runs a person-only act.
 * Returns null where `script` is missing, so a test can skip and say so.
 * @param {string} root
 * @param {string[]} args
 * @param {string} [input]
 * @param {Record<string, string>} [env]
 */
export function tty(root, args, input = "", env = {}) {
  const q = (/** @type {string} */ a) => `'${a.replace(/'/g, "'\\''")}'`;
  const line = [process.execPath, CLI, args[0], "--root", root, ...args.slice(1)].map(q).join(" ");
  const r = spawnSync("script", ["-qec", line, "/dev/null"], { encoding: "utf8", env: { ...process.env, HARNESS_SIGN_NONINTERACTIVE: "", ...env }, input, timeout: 120000, maxBuffer: 256 * 1024 * 1024 });
  if (r.error) return null;
  return { code: r.status ?? -1, out: (r.stdout ?? "").replace(/\r\n/g, "\n").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "") };
}

/**
 * FF1 (R4): a fail-first ledger body that counts: observed by `harness run --fail-first` (output_sha256, command), for the
 * contract version and obligation it names, with the whole check ("") as its failing case.
 * @param {string} target
 * @param {any} [contract] defaults to the signed base contract
 */
export function failFirst(target, contract = signed(baseContract())) {
  return { kind: "failfirst", rev: "c".repeat(40), target, base_rev: "c".repeat(40), verdict: "fail", cases: [""], how: "observed", output_sha256: "d".repeat(64), command: ["pytest"], obligation_sha256: obligationHash(contract, target), contract_sha256: contractHash(contract), by: "dev" };
}
