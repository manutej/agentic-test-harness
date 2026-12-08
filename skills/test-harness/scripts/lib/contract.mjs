// @ts-check
/**
 * The contract: a story, its claims, and for each claim the obligations that would make it believable.
 * Validation refuses by name. Nothing is repaired silently and unknown fields are refused, because a typo such as
 * "dept" must not quietly drop an obligation's depth.
 */
import { hashOf } from "./canon.mjs";
import { DEPTHS, ENGINES, EVIDENCE_DEPTHS, ORACLES, PROOF_SUBJECTS, QUALITIES, SCOPES, isOneOf, normDepth, normScope } from "./taxonomy.mjs";

/** @typedef {import("./types.mjs").Contract} Contract */
/** @typedef {import("./types.mjs").Claim} Claim */
/** @typedef {import("./types.mjs").Obligation} Obligation */
/** @typedef {import("./types.mjs").Issue} Issue */

/** Claim ids are letters then digits (C1, REQ12) so they survive inside a Java or Python identifier. K<n> is reserved for kept cases. */
export const CLAIM_ID = /^[A-Z]{1,10}\d+$/;
export const OBLIGATION_ID = /^[A-Z]{1,10}\d+\.[a-z0-9]+$/;
export const KEPT_KEY = /^K\d+$/;
/**
 * How a check names what it checks. Two spellings, because not every runner reports free-text names:
 *   bracket form     "[C1.a] overlap is symmetric"          display names, describe/it strings
 *   identifier form  test_C1_a__overlap_is_symmetric        Java and Python method names (id, then two underscores)
 * CT4: in the identifier form the id starts a word, or follows `Test` or `test` directly: Go requires TestXxx and
 * PHPUnit's convention is testXxx, so TestC1_a__adds and testC1_a__adds cite C1.a. A claim id is all capitals, so
 * `Test` is never part of one.
 */
export const CITATION = /\[([A-Z]{1,10}\d+\.[a-z0-9]+|K\d+)\]/g;
const IDENT_START = "(?:(?<![A-Za-z0-9])|(?<=(?<![A-Za-z0-9])[Tt]est))";
const IDENT_OBLIGATION = new RegExp(`${IDENT_START}([A-Z]{1,10}\\d+)_([a-z0-9]+)__`, "g");
const IDENT_KEPT = new RegExp(`${IDENT_START}(K\\d+)__`, "g");
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const CONTRACT_KEYS = ["format", "story", "claims", "signature"];
const STORY_KEYS = ["id", "title", "as", "want", "so", "acceptance"];
const CLAIM_KEYS = ["id", "statement", "quality", "status", "hard_stop", "obligations"];
const OBLIGATION_KEYS = ["id", "scope", "depth", "oracle", "approved_by", "uses", "novel", "proof", "judge", "reason", "owner", "expires", "note"];
const PROOF_KEYS = ["engine", "subject", "statement", "bounds", "bridge", "theorem", "module", "context", "axioms"];
/** PF8: a Lean name the harness passes to Lean: dotted plain identifiers, no «» escapes. */
const LEAN_NAME = /^[\p{L}_][\p{L}\p{N}_'!?]*(?:\.[\p{L}_][\p{L}\p{N}_'!?]*)*$/u;
/** V16: the depths each depth-specific field belongs to. Fields not listed (id, scope, depth, uses, novel, note) belong everywhere. */
const FIELD_DEPTHS = /** @type {Record<string, string[]>} */ ({
  oracle: ["example", "generated", "proven"], approved_by: ["example", "generated", "proven"], proof: ["proven"],
  reason: ["hole"], owner: ["hole"], expires: ["hole"], judge: ["policy"],
});

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isObj(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/**
 * @param {unknown} v
 * @returns {v is string}
 */
function nonEmpty(v) {
  return typeof v === "string" && v.trim() !== "";
}

/**
 * @param {Record<string, unknown>} o
 * @param {string[]} allowed
 * @param {string} where
 * @param {Issue[]} out
 */
function denyUnknown(o, allowed, where, out) {
  for (const k of Object.keys(o)) {
    if (!allowed.includes(k)) out.push({ law: "V0", where, message: `unknown field "${k}" (allowed: ${allowed.join(", ")})` });
  }
}

/**
 * A real calendar date in YYYY-MM-DD form.
 * @param {unknown} v
 * @returns {boolean}
 */
export function isDate(v) {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * Validate a parsed contract. Returns every refusal, never just the first.
 * @param {unknown} doc
 * @param {Record<string, import("./taxonomy.mjs").EngineDef>} [engines] the built-in engines and those config.json declares (CF3)
 * @returns {Issue[]}
 */
export function validateContract(doc, engines = ENGINES) {
  /** @type {Issue[]} */
  const out = [];
  if (!isObj(doc)) return [{ law: "V1", where: "$", message: "the contract must be a JSON object" }];
  denyUnknown(doc, CONTRACT_KEYS, "$", out);
  if (doc.format !== "ath-contract/v1") out.push({ law: "V1", where: "format", message: 'format must be "ath-contract/v1"' });

  if (!isObj(doc.story)) out.push({ law: "V2", where: "story", message: "story is required" });
  else {
    denyUnknown(doc.story, STORY_KEYS, "story", out);
    if (!nonEmpty(doc.story.id)) out.push({ law: "V2", where: "story.id", message: "story.id is required" });
    if (!nonEmpty(doc.story.title)) out.push({ law: "V2", where: "story.title", message: "story.title is required" });
    if (doc.story.acceptance !== undefined && !(Array.isArray(doc.story.acceptance) && doc.story.acceptance.every(nonEmpty))) {
      out.push({ law: "V2", where: "story.acceptance", message: "acceptance must be a list of non-empty lines" });
    }
  }

  if (!Array.isArray(doc.claims) || doc.claims.length === 0) {
    out.push({ law: "V3", where: "claims", message: "at least one claim is required" });
    return out;
  }
  // V15: a contract of candidates only would gate nothing, and "0 of 0 obligations pass" must never read as a commit
  if (!doc.claims.some((c) => isObj(c) && c.status !== "candidate")) out.push({ law: "V15", where: "claims", message: "at least one claim must be active: candidate claims are not gated, so a contract of candidates checks nothing" });
  const claimIds = new Set();
  const obligationIds = new Set();
  doc.claims.forEach((c, i) => {
    const at = `claims[${i}]`;
    if (!isObj(c)) { out.push({ law: "V3", where: at, message: "a claim must be an object" }); return; }
    denyUnknown(c, CLAIM_KEYS, at, out);
    const cid = typeof c.id === "string" ? c.id : "";
    if (!CLAIM_ID.test(cid)) out.push({ law: "V3", where: `${at}.id`, message: `claim id "${cid}" must be capital letters then digits, like C1 or REQ12` });
    else if (KEPT_KEY.test(cid)) out.push({ law: "V3", where: `${at}.id`, message: `claim id ${cid} is reserved: K<number> names a kept case` });
    else if (claimIds.has(cid)) out.push({ law: "V3", where: `${at}.id`, message: `claim id ${cid} is used twice` });
    claimIds.add(cid);
    if (!nonEmpty(c.statement)) out.push({ law: "V4", where: `${at}.statement`, message: "a claim needs a statement: one falsifiable sentence" });
    if (c.quality !== undefined && !isOneOf(QUALITIES, c.quality)) out.push({ law: "V5", where: `${at}.quality`, message: `quality must be one of ${QUALITIES.join(", ")}` });
    if (c.status !== undefined && c.status !== "active" && c.status !== "candidate") out.push({ law: "V6", where: `${at}.status`, message: 'status must be "active" or "candidate"' });
    if (c.hard_stop !== undefined && typeof c.hard_stop !== "boolean") out.push({ law: "V6", where: `${at}.hard_stop`, message: "hard_stop must be true or false" });
    const candidate = c.status === "candidate";
    if (!Array.isArray(c.obligations) || (c.obligations.length === 0 && !candidate)) {
      out.push({ law: "V7", where: `${at}.obligations`, message: "an active claim needs at least one obligation (use depth \"hole\" to sign for a gap)" });
      return;
    }
    /** @type {Record<string, unknown>[]} */
    const obs = c.obligations.filter(isObj);
    c.obligations.forEach((o, j) => {
      const oat = `${at}.obligations[${j}]`;
      if (!isObj(o)) { out.push({ law: "V7", where: oat, message: "an obligation must be an object" }); return; }
      denyUnknown(o, OBLIGATION_KEYS, oat, out);
      const oid = typeof o.id === "string" ? o.id : "";
      if (!OBLIGATION_ID.test(oid) || !oid.startsWith(cid + ".")) out.push({ law: "V7", where: `${oat}.id`, message: `obligation id "${oid}" must be "${cid}." followed by lowercase letters or digits` });
      else if (obligationIds.has(oid)) out.push({ law: "V7", where: `${oat}.id`, message: `obligation id ${oid} is used twice` });
      obligationIds.add(oid);
      if (!isOneOf(SCOPES, o.scope)) out.push({ law: "V8", where: `${oat}.scope`, message: `scope must be one of ${SCOPES.join(", ")}` });
      if (!isOneOf(DEPTHS, o.depth)) { out.push({ law: "V8", where: `${oat}.depth`, message: `depth must be one of ${DEPTHS.join(", ")}` }); return; }
      const depth = /** @type {string} */ (o.depth);
      // V16: a field that means nothing at this depth is refused, so nobody reads a promise the gate never checks
      for (const k of Object.keys(o)) {
        const home = FIELD_DEPTHS[k];
        if (home && !home.includes(depth)) out.push({ law: "V16", where: `${oat}.${k}`, message: `${k} belongs to depth ${home.join(" or ")}, not ${depth}: remove it, or change the depth` });
      }
      // V11 holds on every obligation that carries these fields, whatever its depth
      if (depth === "hole" || depth === "policy") {
        if (o.uses !== undefined && !(typeof o.uses === "string" && /^[a-z0-9-]+\/[a-z0-9-]+$/.test(o.uses))) out.push({ law: "V11", where: `${oat}.uses`, message: 'uses must be "<pack>/<item>"' });
        if (o.uses !== undefined && o.novel !== undefined) out.push({ law: "V11", where: oat, message: "give either uses or novel, not both" });
        if (o.novel !== undefined && !nonEmpty(o.novel)) out.push({ law: "V11", where: `${oat}.novel`, message: "novel is one line on why nothing existing fit" });
      }

      if (depth === "hole") {
        if (!nonEmpty(o.reason)) out.push({ law: "V9", where: `${oat}.reason`, message: "a hole needs a reason" });
        if (!nonEmpty(o.owner)) out.push({ law: "V9", where: `${oat}.owner`, message: "a hole needs an owner" });
        if (!isDate(o.expires)) out.push({ law: "V9", where: `${oat}.expires`, message: "a hole needs an expiry date, YYYY-MM-DD" });
        return;
      }
      if (depth === "policy") {
        if (!nonEmpty(o.judge)) out.push({ law: "V9", where: `${oat}.judge`, message: "a policy obligation names its judge" });
        return;
      }
      // example | generated | proven
      if (!isOneOf(ORACLES, o.oracle)) out.push({ law: "V8", where: `${oat}.oracle`, message: `oracle must be one of ${ORACLES.join(", ")}` });
      if (o.oracle === "recorded" && !nonEmpty(o.approved_by)) out.push({ law: "V10", where: `${oat}.approved_by`, message: "a recorded oracle (golden, baseline) detects change, not correctness: a person must approve it" });
      // C10: "judged" means a person's judgement, so it names that person; without one it is a label nobody stands behind
      if (o.oracle === "judged" && !nonEmpty(o.approved_by)) out.push({ law: "V10", where: `${oat}.approved_by`, message: "a judged oracle is a person's judgement: approved_by names that person (a judgement recorded per revision is depth policy)" });
      // VA-12: an approver that is given names someone, whatever the oracle (the schema says so too)
      else if (o.oracle !== "recorded" && o.approved_by !== undefined && !nonEmpty(o.approved_by)) out.push({ law: "V10", where: `${oat}.approved_by`, message: "approved_by, when given, names the person who approved: leave it out, or write their name" });
      if (o.uses !== undefined && !(typeof o.uses === "string" && /^[a-z0-9-]+\/[a-z0-9-]+$/.test(o.uses))) out.push({ law: "V11", where: `${oat}.uses`, message: 'uses must be "<pack>/<item>"' });
      if (o.uses !== undefined && o.novel !== undefined) out.push({ law: "V11", where: oat, message: "give either uses or novel, not both" });
      if (o.novel !== undefined && !nonEmpty(o.novel)) out.push({ law: "V11", where: `${oat}.novel`, message: "novel is one line on why nothing existing fit" });
      if (depth === "proven") {
        if (!isObj(o.proof)) { out.push({ law: "V12", where: `${oat}.proof`, message: "a proven obligation needs proof: { engine, subject, statement }" }); return; }
        const p = o.proof;
        denyUnknown(p, PROOF_KEYS, `${oat}.proof`, out);
        if (!(typeof p.engine === "string" && Object.hasOwn(engines, p.engine))) out.push({ law: "V12", where: `${oat}.proof.engine`, message: `engine must be one of ${Object.keys(engines).join(", ")} (or one declared under proof.engines in config.json)` });
        if (!isOneOf(PROOF_SUBJECTS, p.subject)) out.push({ law: "V12", where: `${oat}.proof.subject`, message: 'subject must be "code" or "model": say what was proven' });
        if (!nonEmpty(p.statement)) out.push({ law: "V12", where: `${oat}.proof.statement`, message: "the statement being proven is required; it is locked so nobody can weaken it later" });
        // V12 (P-5): a bounded checker proves nothing beyond its bound, so the signed statement says what the bound is
        if (typeof p.engine === "string" && Object.hasOwn(engines, p.engine) && engines[p.engine].bounded && !(nonEmpty(p.bounds) && !/^\s*(none|n\/a|-)\s*$/i.test(String(p.bounds)))) out.push({ law: "V12", where: `${oat}.proof.bounds`, message: `${p.engine} checks within a bound: state it in bounds (Kani: the unwind depth; TLA+: the model's constants; Bend: the domain checked). It is signed with the statement` });
        const allowed = typeof p.engine === "string" && Object.hasOwn(engines, p.engine) ? engines[p.engine].subjects : undefined;
        if (allowed && typeof p.subject === "string" && !allowed.includes(p.subject)) out.push({ law: "V12", where: `${oat}.proof.subject`, message: `engine ${p.engine} is declared to prove the ${allowed.join(" or the ")}, not the ${p.subject}` });
        if (p.engine === "tla" && p.subject !== "model") out.push({ law: "V12", where: `${oat}.proof.subject`, message: "a model checker proves a model, not the code" });
        // PF8 (VP-1): for Lean 4 the harness asks Lean what the theorem means, so the contract names it, its module and the modules its words come from
        if (p.engine === "lean4") {
          const name = (/** @type {unknown} */ x) => typeof x === "string" && LEAN_NAME.test(x);
          if (!name(p.theorem)) out.push({ law: "PF8", where: `${oat}.proof.theorem`, message: 'a Lean 4 proof names its theorem by its full name, namespaces included ("Booking.no_overlap"; plain identifiers, no «»). Add it and sign again' });
          if (!name(p.module)) out.push({ law: "PF8", where: `${oat}.proof.module`, message: 'a Lean 4 proof names the module that declares the theorem ("Proofs.NoOverlap" for Proofs/NoOverlap.lean). Add it and sign again' });
          if (!(Array.isArray(p.context) && p.context.every(name) && new Set(p.context).size === p.context.length)) out.push({ law: "PF8", where: `${oat}.proof.context`, message: 'a Lean 4 proof lists the modules its statement\'s words come from, the only ones the statement is read with (["Proofs.Defs"]; [] when it uses Lean\'s own words only). A person reads them: they define what the statement means. Add it and sign again' });
          else if (p.context.includes(p.module)) out.push({ law: "PF8", where: `${oat}.proof.context`, message: "the proof module cannot be context: whatever it declares would then define what the statement means" });
          if (p.axioms !== undefined && !(Array.isArray(p.axioms) && p.axioms.every(name))) out.push({ law: "PF8", where: `${oat}.proof.axioms`, message: "axioms lists the names of axioms, beyond propext, Classical.choice and Quot.sound, that the person signing accepts" });
          else if (Array.isArray(p.axioms) && p.axioms.some((a) => a === "sorryAx")) out.push({ law: "PF8", where: `${oat}.proof.axioms`, message: "sorryAx cannot be accepted: it is the axiom behind sorry" });
          const said = /^\s*(?:theorem|lemma)\s+([^\s(:{[⦃]+(?:\{[^}\s]*\})?)/u.exec(String(p.statement ?? ""));
          const given = said ? said[1].split(".{")[0] : "";
          if (name(p.theorem) && !(given !== "" && (p.theorem === given || String(p.theorem).endsWith(`.${given}`)))) out.push({ law: "PF8", where: `${oat}.proof.statement`, message: `a Lean 4 statement begins with theorem <name>, and that name is the end of the theorem's full name (${p.theorem})` });
        } else for (const k of ["theorem", "module", "context", "axioms"]) if (p[k] !== undefined) out.push({ law: "PF8", where: `${oat}.proof.${k}`, message: `${k} is for Lean 4 proofs only: the harness asks no other checker what a theorem means` });
        if (p.subject === "model") {
          const bridge = typeof p.bridge === "string" ? p.bridge : "";
          const target = obs.find((x) => x.id === bridge);
          const runsCode = target !== undefined && target.scope !== "static" && (target.depth === "example" || target.depth === "generated");
          if (!runsCode) out.push({ law: "V13", where: `${oat}.proof.bridge`, message: "a proof about a model needs a bridge: an example or generated obligation of the same claim that runs the real code" });
          // V13 (P-12): the bridge compares the model with the code, so its expected result comes from the contract, another implementation or a relation, not from "nothing crashed" or a recording
          else if (!["specified", "reference", "relational"].includes(String(target.oracle))) out.push({ law: "V13", where: `${oat}.proof.bridge`, message: `the bridge ${bridge} has oracle ${String(target.oracle)}: a bridge must check that the code agrees with the model (oracle specified, reference or relational), not only that it runs` });
        }
      } else if (o.proof !== undefined) {
        out.push({ law: "V12", where: `${oat}.proof`, message: "proof is only allowed on a proven obligation" });
      }
    });
  });

  if (doc.signature !== undefined) {
    if (!isObj(doc.signature)) out.push({ law: "V14", where: "signature", message: "signature must be an object" });
    else {
      denyUnknown(doc.signature, ["signed_by", "sha256", "signed_on", "via"], "signature", out);
      if (doc.signature.via !== undefined && doc.signature.via !== "terminal" && doc.signature.via !== "no-terminal") out.push({ law: "V14", where: "signature.via", message: 'via is "terminal" or "no-terminal"' });
      if (!nonEmpty(doc.signature.signed_by)) out.push({ law: "V14", where: "signature.signed_by", message: "signed_by names the person who signed" });
      if (!(typeof doc.signature.sha256 === "string" && /^[0-9a-f]{64}$/.test(doc.signature.sha256))) out.push({ law: "V14", where: "signature.sha256", message: "sha256 must be a 64-character hex hash" });
      if (doc.signature.signed_on !== undefined && !isDate(doc.signature.signed_on)) out.push({ law: "V14", where: "signature.signed_on", message: "signed_on must be YYYY-MM-DD" });
    }
  }
  return out;
}

/**
 * Apply the documented aliases (unit -> logic, property -> generated ...) to a parsed document before validation.
 * Returns a new object; the file on disk is never rewritten.
 * @param {unknown} doc
 * @returns {unknown}
 */
export function normaliseContract(doc) {
  if (!isObj(doc) || !Array.isArray(doc.claims)) return doc;
  return {
    ...doc,
    claims: doc.claims.map((c) => {
      if (!isObj(c) || !Array.isArray(c.obligations)) return c;
      return {
        ...c,
        obligations: c.obligations.map((o) => {
          if (!isObj(o)) return o;
          /** @type {Record<string, unknown>} */
          const n = { ...o };
          if (typeof o.scope === "string") n.scope = normScope(o.scope);
          if (typeof o.depth === "string") n.depth = normDepth(o.depth);
          return n;
        }),
      };
    }),
  };
}

/**
 * @param {Contract} c
 * @returns {Claim[]} the claims the gate holds: everything not marked candidate
 */
export function activeClaims(c) {
  return c.claims.filter((x) => x.status !== "candidate");
}

/**
 * What a signature covers: the story and every active claim. Candidates and the signature itself are excluded,
 * so mining a new candidate does not void the signature, and promoting it to active does.
 * @param {Contract} c
 * @returns {string}
 */
export function contractHash(c) {
  return hashOf({ format: c.format, story: c.story, claims: activeClaims(c) });
}

/**
 * @param {Contract} c
 * @returns {{ ok: boolean, message: string }}
 */
export function checkSignature(c) {
  if (!c.signature) return { ok: false, message: "the contract is not signed: a person runs `harness sign --by <name>` after reading it" };
  if (c.signature.sha256 !== contractHash(c)) return { ok: false, message: `the contract changed after ${c.signature.signed_by} signed it: re-read and sign again` };
  return { ok: true, message: `signed by ${c.signature.signed_by}` };
}

/**
 * @param {Contract} c
 * @returns {Array<Obligation & { claim: string, hard_stop: boolean, quality: string }>}
 */
export function obligationsOf(c) {
  return activeClaims(c).flatMap((cl) => cl.obligations.map((o) => ({ ...o, claim: cl.id, hard_stop: cl.hard_stop === true, quality: cl.quality ?? "functional" })));
}

/**
 * @param {string} depth
 * @returns {boolean} true when the depth needs recorded machine evidence
 */
export function needsEvidence(depth) {
  return isOneOf(EVIDENCE_DEPTHS, depth);
}

/**
 * The ids a test name cites.
 * @param {string} name
 * @returns {string[]}
 */
export function citations(name) {
  return [
    ...[...name.matchAll(CITATION)].map((m) => m[1]),
    ...[...name.matchAll(IDENT_OBLIGATION)].map((m) => `${m[1]}.${m[2]}`),
    ...[...name.matchAll(IDENT_KEPT)].map((m) => m[1]),
  ];
}

/**
 * Citations split by how they were written. A bracket citation is always deliberate. An identifier citation
 * (C1_a__...) can be an accident of naming (SHA256_hash__...), so callers may ignore one whose claim is unknown.
 * @param {string} name
 * `leading` are bracket citations at the very start of the name ("[C1.a] title"): the one unmistakably deliberate spelling.
 * @returns {{ leading: string[], explicit: string[], identifier: string[] }}
 */
export function citationForms(name) {
  return {
    leading: (/^\s*((?:\[(?:[A-Z]{1,10}\d+\.[a-z0-9]+|K\d+)\]\s*)+)/.exec(name)?.[1].match(/[A-Z]{1,10}\d+\.[a-z0-9]+|K\d+/g)) ?? [],
    explicit: [...name.matchAll(CITATION)].map((m) => m[1]),
    identifier: [...[...name.matchAll(IDENT_OBLIGATION)].map((m) => `${m[1]}.${m[2]}`), ...[...name.matchAll(IDENT_KEPT)].map((m) => m[1])],
  };
}

/**
 * The hash a proof record must carry: the statement text with surrounding whitespace removed and line endings normalised.
 * @param {string} statement
 * @returns {string}
 */
export function statementHash(statement) {
  return hashOf(statement.replace(/\r\n/g, "\n").trim());
}

/**
 * CT4: what to tell the author of a test whose name almost cites an obligation. A leading `Test` or `test`
 * is a prefix the runner wants, not part of the id: `Test` and `test` glued to the id are kept in the suggested spelling.
 * @param {string} name a test name that cites nothing
 * @param {Set<string>} known obligation ids and live kept keys
 * @returns {string} the hint, or "" when the name does not look like a citation
 */
export function citationHint(name, known) {
  const near = /(?<![A-Za-z0-9])((?:[Tt]est)?)([A-Za-z]{1,10}\d+)_([a-z0-9]+)_/.exec(name);
  if (!near) return "";
  const [, prefix, id, suffix] = near;
  if (id !== id.toUpperCase()) {
    // VA-11: a camel-case word before the id (UnitTestC1_a__, shouldC1_a__) is not part of it: say where the id starts
    const tail = /[A-Z]{1,10}\d+$/.exec(id);
    if (tail && tail.index > 0) { const word = id.slice(0, tail.index); return `${word} is not part of the id: write ${prefix}${word}_${tail[0]}_${suffix}__ (an underscore before the id), or Test${tail[0]}_${suffix}__`; }
    return `the id must be in capitals: ${prefix}${id.toUpperCase()}_${suffix}__`;
  }
  if (!name.includes(`${prefix}${id}_${suffix}__`)) return `two underscores after the id: ${prefix}${id}_${suffix}__`;
  return known.has(`${id}.${suffix}`) ? "" : `${id}.${suffix} is not in the contract`;
}
