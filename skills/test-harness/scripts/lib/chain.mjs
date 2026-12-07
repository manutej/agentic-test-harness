// @ts-check
/**
 * Append-only hash chains stored as JSON Lines. Used for the evidence ledger and the regression corpus.
 * Every record carries `prev` (the id before it, "" for the first) and `id` = sha256 of everything else.
 * Laws: CH1 a verified chain re-verifies after an append · CH2 editing any field breaks verify ·
 *       CH3 deleting or reordering a record breaks verify · CH4 appending to a chain that does not verify is refused ·
 *       CH5 a chain that no longer contains an anchored head is a rollback and is refused ·
 *       CH6 a caller cannot supply its own id or link · CH7 a missing final newline never glues two records together ·
 *       CH8 two writers cannot interleave: an append holds an exclusive lock file.
 */
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { canon, hashOf } from "./canon.mjs";

/** @typedef {Record<string, unknown> & { id: string, prev: string }} ChainRecord */

/**
 * @param {string} file
 * @returns {{ records: ChainRecord[], errors: string[] }}
 */
export function readChain(file) {
  /** @type {ChainRecord[]} */
  const records = [];
  /** @type {string[]} */
  const errors = [];
  if (!existsSync(file)) return { records, errors };
  const lines = readFileSync(file, "utf8").replace(/^\uFEFF/, "").split("\n"); // an editor on Windows may add a byte-order mark
  lines.forEach((line, i) => {
    if (line.trim() === "") return;
    try {
      const v = JSON.parse(line);
      if (v === null || typeof v !== "object" || Array.isArray(v) || typeof v.id !== "string" || typeof v.prev !== "string") {
        errors.push(`${file}:${i + 1}: not a chain record (needs string id and prev)`);
        return;
      }
      records.push(v);
    } catch {
      errors.push(`${file}:${i + 1}: not valid JSON`);
    }
  });
  return { records, errors };
}

/**
 * The id a record must have: the hash of its body and its `prev`.
 * @param {Record<string, unknown>} body record without `id`
 * @returns {string}
 */
export function idOf(body) {
  const { id: _id, ...rest } = body;
  return hashOf(rest);
}

/**
 * @param {ChainRecord[]} records
 * @param {string} [label]
 * @returns {string[]} errors; empty means the chain verifies
 */
export function verifyChain(records, label = "chain") {
  /** @type {string[]} */
  const errors = [];
  const seen = new Set();
  let prev = "";
  records.forEach((r, i) => {
    if (r.prev !== prev) errors.push(`${label}: record ${i + 1} does not link to the record before it (a record was removed, reordered or inserted)`);
    const want = idOf(r);
    if (r.id !== want) errors.push(`${label}: record ${i + 1} was edited after it was written (id does not match its contents)`);
    if (seen.has(r.id)) errors.push(`${label}: record ${i + 1} repeats id ${r.id.slice(0, 12)}`);
    seen.add(r.id);
    prev = r.id;
  });
  return errors;
}

/**
 * Append a body to a chain file and return the stored record. The existing chain must verify first.
 * @param {string} file
 * @param {Record<string, unknown>} body
 * @returns {ChainRecord}
 */
export function appendChain(file, body) {
  mkdirSync(dirname(file), { recursive: true });
  const lock = file + ".lock";
  let fd = -1;
  for (let attempt = 0; fd < 0; attempt++) {
    try { fd = openSync(lock, "wx"); } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== "EEXIST") throw e;
      // a lock left by a crashed writer is taken over after 30 seconds
      try { if (Date.now() - statSync(lock).mtimeMs > 30000) { rmSync(lock, { force: true }); continue; } } catch { continue; }
      if (attempt > 400) throw new Error(`${file} is locked by another harness process (${lock}); if none is running, delete that file`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    const { records, errors } = readChain(file);
    const bad = [...errors, ...verifyChain(records, file)];
    if (bad.length) throw new Error(`refusing to append to a chain that does not verify:\n  ${bad.join("\n  ")}`);
    const prev = records.length ? records[records.length - 1].id : "";
    const { id: _id, prev: _prev, ...rest } = body;
    const withPrev = { ...rest, prev };
    /** @type {ChainRecord} */
    const rec = { ...withPrev, id: idOf(withPrev) };
    const text = existsSync(file) ? readFileSync(file, "utf8") : "";
    appendFileSync(file, (text !== "" && !text.endsWith("\n") ? "\n" : "") + canon(rec) + "\n");
    return rec;
  } finally {
    closeSync(fd);
    rmSync(lock, { force: true });
  }
}

/**
 * @param {ChainRecord[]} records
 * @returns {string} id of the last record, or "" for an empty chain
 */
export function headOf(records) {
  return records.length ? records[records.length - 1].id : "";
}

/**
 * Rollback check: the chain must still contain the head that was anchored earlier.
 * @param {ChainRecord[]} records
 * @param {string} anchoredHead "" means nothing was anchored yet
 * @returns {boolean}
 */
export function containsHead(records, anchoredHead) {
  return anchoredHead === "" || records.some((r) => r.id === anchoredHead);
}
