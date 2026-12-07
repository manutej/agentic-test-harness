// @ts-check
/**
 * Canonical JSON and hashing. Same value, same bytes, same hash, on any machine.
 * Laws: CAN1 key order never changes the output · CAN2 canon(parse(canon(v))) === canon(v) · CAN3 non-finite numbers are refused.
 */
import { createHash } from "node:crypto";

/**
 * Serialise with sorted keys and no whitespace. `undefined` members are dropped, as JSON does.
 * @param {unknown} v
 * @returns {string}
 */
export function canon(v) {
  if (v === undefined || v === null) return "null";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new TypeError("canon: non-finite number cannot be recorded");
    return JSON.stringify(v);
  }
  if (typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map((x) => canon(x)).join(",") + "]";
  if (typeof v === "object") {
    const o = /** @type {Record<string, unknown>} */ (v);
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canon(o[k])).join(",") + "}";
  }
  throw new TypeError(`canon: cannot serialise a ${typeof v}`);
}

/**
 * @param {string | Uint8Array} data
 * @returns {string} lowercase hex sha256
 */
export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Hash of a value's canonical form.
 * @param {unknown} v
 * @returns {string}
 */
export function hashOf(v) {
  return sha256(canon(v));
}
