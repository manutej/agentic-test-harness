// @ts-check
// Local laws of the contract element: V0-V16 (validation), SG1-SG3 (signature), CT1-CT3 (citations).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSignature, citationForms, citations, contractHash, normaliseContract, obligationsOf, statementHash, validateContract } from "../skills/test-harness/scripts/lib/contract.mjs";
import { baseContract, signed } from "./helpers.mjs";

/** @param {any} doc @returns {string[]} */
const laws = (doc) => validateContract(normaliseContract(doc)).map((i) => i.law);
/** @param {(c: any) => void} f */
const mutated = (f) => { const c = baseContract(); f(c); return c; };

test("V: the base contract is valid", () => {
  assert.deepEqual(validateContract(baseContract()), []);
});

test("V0: a misspelt or unknown field is refused, not ignored", () => {
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].orcale = "specified"; })).includes("V0"));
  assert.ok(laws(mutated((c) => { c.claims[0].hardstop = true; })).includes("V0"));
});

test("V1-V4: format, story, claim id and statement are required", () => {
  assert.ok(laws(mutated((c) => { c.format = "v2"; })).includes("V1"));
  assert.ok(laws(mutated((c) => { delete c.story.title; })).includes("V2"));
  assert.ok(laws(mutated((c) => { c.claims[0].id = "c1"; })).includes("V3"));
  assert.ok(laws(mutated((c) => { c.claims[1].id = "C1"; c.claims[1].obligations[0].id = "C1.z"; })).includes("V3"), "duplicate claim id");
  assert.ok(laws(mutated((c) => { c.claims[0].id = "K1"; })).includes("V3"), "K<n> is reserved for kept cases");
  assert.ok(laws(mutated((c) => { c.claims[0].statement = "  "; })).includes("V4"));
});

test("V5-V6: quality, status and hard_stop are closed", () => {
  assert.ok(laws(mutated((c) => { c.claims[0].quality = "fast"; })).includes("V5"));
  assert.deepEqual(laws(mutated((c) => { c.claims[0].quality = "security"; })), []);
  assert.ok(laws(mutated((c) => { c.claims[0].status = "done"; })).includes("V6"));
  assert.ok(laws(mutated((c) => { c.claims[0].hard_stop = "yes"; })).includes("V6"));
});

test("V14: a signature block names its signer and carries a 64-character hash", () => {
  assert.ok(laws(mutated((c) => { c.signature = { signed_by: "", sha256: "abc" }; })).includes("V14"));
  assert.ok(laws(mutated((c) => { c.signature = { signed_by: "ana", sha256: "a".repeat(64), signed_on: "soon" }; })).includes("V14"));
  assert.deepEqual(laws(signed(baseContract())), []);
});

test("I3: the signature covers everything the gate enforces (hole dates, proof statements, depths, hard stops)", () => {
  const c = baseContract();
  c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "lean4", subject: "code", statement: "theorem t : P", theorem: "t", module: "Proofs.T", context: [] } });
  const s = signed(c);
  for (const edit of [
    (/** @type {any} */ x) => { x.claims[0].obligations[3].proof.statement = "theorem t : True"; },
    (/** @type {any} */ x) => { x.claims[0].obligations[3].proof.subject = "model"; },
    (/** @type {any} */ x) => { x.claims[0].hard_stop = true; },
    (/** @type {any} */ x) => { x.claims[0].obligations[0].oracle = "implicit"; },
    (/** @type {any} */ x) => { x.claims[0].obligations[2].owner = "nobody"; },
  ]) { const x = structuredClone(s); edit(x); assert.equal(checkSignature(x).ok, false); }
});

test("V7: an active claim with no obligation is refused; an obligation id belongs to its claim", () => {
  assert.ok(laws(mutated((c) => { c.claims[1].obligations = []; })).includes("V7"));
  assert.ok(laws(mutated((c) => { c.claims[1].obligations[0].id = "C1.q"; })).includes("V7"));
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[1].id = "C1.a"; })).includes("V7"), "duplicate obligation id");
});

test("V8: scope, depth and oracle are closed vocabularies; documented aliases are accepted", () => {
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].scope = "e2e-ish"; })).includes("V8"));
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].depth = "regression"; })).includes("V8"), "regression is a rail, not a depth");
  assert.ok(laws(mutated((c) => { delete c.claims[0].obligations[0].oracle; })).includes("V8"));
  assert.deepEqual(laws(mutated((c) => { c.claims[0].obligations[0].scope = "unit"; c.claims[0].obligations[1].depth = "property"; })), []);
});

test("V9: a hole needs a reason, an owner and a real expiry date; a policy names its judge", () => {
  assert.ok(laws(mutated((c) => { delete c.claims[0].obligations[2].owner; })).includes("V9"));
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[2].expires = "2027-02-30"; })).includes("V9"), "30 February is not a date");
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[2] = { id: "C1.h", scope: "product", depth: "policy" }; })).includes("V9"));
});

test("V10: a recorded oracle needs a person's approval", () => {
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].oracle = "recorded"; })).includes("V10"));
  assert.deepEqual(laws(mutated((c) => { c.claims[0].obligations[0].oracle = "recorded"; c.claims[0].obligations[0].approved_by = "ana"; })), []);
});

test("V10 (C10): a judged oracle names the person who judges, as a recorded one does", () => {
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].oracle = "judged"; })).includes("V10"));
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].oracle = "judged"; c.claims[0].obligations[0].approved_by = " "; })).includes("V10"));
  assert.deepEqual(laws(mutated((c) => { c.claims[0].obligations[0].oracle = "judged"; c.claims[0].obligations[0].approved_by = "ana"; })), []);
});

test("V11: uses and novel are exclusive, and uses names <pack>/<item>", () => {
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].uses = "core/symmetry"; })).includes("V11"));
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[1].uses = "symmetry"; })).includes("V11"));
});

test("V12-V13: a proof names engine, subject and statement; a model proof needs a bridge that runs real code", () => {
  const proven = (/** @type {any} */ proof) => mutated((c) => { c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "x", proof }); });
  assert.ok(laws(proven(undefined)).includes("V12"));
  assert.ok(laws(proven({ engine: "coqq", subject: "code", statement: "s" })).includes("V12"));
  assert.ok(laws(proven({ engine: "tla", subject: "code", statement: "s" })).includes("V12"), "a model checker proves a model");
  assert.ok(laws(proven({ engine: "lean4", subject: "model", statement: "theorem s : P", theorem: "s", module: "Proofs.S", context: [] })).includes("V13"));
  assert.ok(laws(proven({ engine: "lean4", subject: "model", statement: "theorem s : P", theorem: "s", module: "Proofs.S", context: [], bridge: "C1.h" })).includes("V13"), "a hole is not a bridge");
  assert.deepEqual(laws(proven({ engine: "lean4", subject: "model", statement: "theorem s : P", theorem: "s", module: "Proofs.S", context: [], bridge: "C1.b" })), []);
  assert.deepEqual(laws(proven({ engine: "verus", subject: "code", statement: "s" })), []);
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].proof = { engine: "lean4", subject: "code", statement: "s" }; })).includes("V12"), "proof only on a proven obligation");
});

test("V: every problem is reported, not only the first", () => {
  const issues = validateContract(mutated((c) => { c.format = "x"; c.claims[0].statement = ""; c.claims[1].obligations[0].scope = "nope"; }));
  assert.ok(issues.length >= 3);
});

test("SG1: an unsigned contract is not accepted", () => {
  assert.equal(checkSignature(baseContract()).ok, false);
  assert.equal(checkSignature(signed(baseContract())).ok, true);
});

test("SG2: any change to the story or an active claim voids the signature", () => {
  const s = signed(baseContract());
  for (const edit of [
    (/** @type {any} */ c) => { c.claims[0].statement += " mostly"; },
    (/** @type {any} */ c) => { c.claims[0].obligations[1].depth = "example"; },
    (/** @type {any} */ c) => { c.claims[0].obligations.pop(); },
    (/** @type {any} */ c) => { c.claims[0].obligations[2].expires = "2029-01-01"; },
    (/** @type {any} */ c) => { c.story.acceptance = []; },
    (/** @type {any} */ c) => { c.claims.pop(); },
  ]) {
    const c = structuredClone(s);
    edit(c);
    assert.equal(checkSignature(c).ok, false);
  }
});

test("SG3: a candidate claim is outside the signature; promoting it voids the signature", () => {
  const s = signed(baseContract());
  s.claims.push({ id: "C3", statement: "Mined by an agent.", status: "candidate", obligations: [] });
  assert.deepEqual(validateContract(s), []);
  assert.equal(checkSignature(s).ok, true);
  assert.equal(obligationsOf(s).some((o) => o.claim === "C3"), false, "candidates are not gated");
  s.claims[2].status = "active";
  s.claims[2].obligations = [{ id: "C3.a", scope: "logic", depth: "example", oracle: "specified", novel: "x" }];
  assert.equal(checkSignature(s).ok, false);
});

test("SG1: a known-answer vector pins what a signature covers (a change here voids every existing signature)", () => {
  assert.equal(contractHash(baseContract()), "d6173670b7ad8bebe6937e84ab30c1ff1ef7020c06075235d01cb22d7d4524e1");
});

test("SG: the hash does not depend on key order or on the signature itself", () => {
  const a = baseContract();
  const b = { claims: a.claims, story: a.story, format: a.format };
  assert.equal(contractHash(a), contractHash(b));
  assert.equal(contractHash(a), contractHash(signed(a)));
});

test("CT1: bracket and identifier citations are both read", () => {
  assert.deepEqual(citations("[C1.a] rejects an overlapping slot"), ["C1.a"]);
  assert.deepEqual(citations("tests.test_slots › test_C1_b__overlap_is_symmetric"), ["C1.b"]);
  assert.deepEqual(citations("booking.SlotsTest › C1_a__anOverlappingSlotIsRejected()"), ["C1.a"]);
  assert.deepEqual(citations("test_K1__back_to_back_slots"), ["K1"]);
  assert.deepEqual(citations("[K12] regression for ticket"), ["K12"]);
  assert.deepEqual(citations("REQ12_ac1__multi_letter_prefix"), ["REQ12.ac1"]);
});

test("CT2: ordinary names cite nothing", () => {
  for (const n of ["test_overlap", "testC1a", "C1 a", "c1_a__lowercase_claim", "test_C1_a_single_underscore", "MAXC1_a__glued_to_a_word"]) {
    assert.deepEqual(citations(n).filter((x) => x === "C1.a"), [], n);
  }
});

test("CT3: the two forms are told apart", () => {
  const f = citationForms("[C1.a] and test_C2_a__x");
  assert.deepEqual(f.explicit, ["C1.a"]);
  assert.deepEqual(f.identifier, ["C2.a"]);
});

test("statementHash ignores surrounding whitespace and line endings, nothing else", () => {
  assert.equal(statementHash("theorem t : a = b\r\n"), statementHash("  theorem t : a = b\n"));
  assert.notEqual(statementHash("theorem t : a = b"), statementHash("theorem t : a = a"));
});

test("CT1: two identifier citations side by side are both read", () => {
  assert.deepEqual(citations("test_C1_a__C1_b__both"), ["C1.a", "C1.b"]);
  assert.deepEqual(citationForms("[C1.a] [K2] leading, then [C9.z] later").leading, ["C1.a", "K2"]);
  assert.deepEqual(citationForms("test_x[C1.a]").leading, [], "a bracket at the end is not a leading citation");
});

test("V15: a contract with only candidate claims gates nothing and is refused; a prototype name is not an engine", () => {
  const c = baseContract();
  for (const cl of c.claims) cl.status = "candidate";
  assert.ok(laws(c).includes("V15"));
  assert.ok(laws(mutated((x) => { x.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "toString", subject: "code", statement: "s" } }); })).includes("V12"));
});

test("V10 (VA-12): an approved_by that is given names someone, whatever the oracle, as the schema says", () => {
  for (const oracle of ["specified", "reference", "relational", "implicit"]) {
    assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].oracle = oracle; c.claims[0].obligations[0].approved_by = " "; })).includes("V10"), oracle);
    assert.ok(!laws(mutated((c) => { c.claims[0].obligations[0].oracle = oracle; c.claims[0].obligations[0].approved_by = "Ana"; })).includes("V10"), `${oracle} with a name`);
  }
});

test("V16, V11 (C11): a field that means nothing at its depth is refused, and uses/novel are checked at every depth", () => {
  /** @type {Array<[string, (c: any) => void, string]>} */
  const table = [
    ["proof on a hole", (c) => { c.claims[0].obligations[2].proof = { engine: "lean4", subject: "code", statement: "t" }; }, "V16"],
    ["oracle on a hole", (c) => { c.claims[0].obligations[2].oracle = "specified"; }, "V16"],
    ["made-up oracle on a hole", (c) => { c.claims[0].obligations[2].oracle = "made-up"; }, "V16"],
    ["approved_by on a hole", (c) => { c.claims[0].obligations[2].approved_by = "ana"; }, "V16"],
    ["expires on an example", (c) => { c.claims[0].obligations[0].expires = "2027-02-30"; }, "V16"],
    ["owner on an example", (c) => { c.claims[0].obligations[0].owner = "ana"; }, "V16"],
    ["judge on an example", (c) => { c.claims[0].obligations[0].judge = "ana"; }, "V16"],
    ["oracle on a policy", (c) => { c.claims[0].obligations[2] = { id: "C1.h", scope: "product", depth: "policy", judge: "dana", oracle: "recorded" }; }, "V16"],
    ["uses not a ref on a hole", (c) => { c.claims[0].obligations[2].uses = "Not A Ref"; }, "V11"],
    ["uses and novel on a policy", (c) => { c.claims[0].obligations[2] = { id: "C1.h", scope: "product", depth: "policy", judge: "dana", uses: "core/symmetry", novel: "n" }; }, "V11"],
  ];
  for (const [name, edit, law] of table) assert.ok(laws(mutated(edit)).includes(law), name);
  assert.deepEqual(laws(mutated((c) => { c.claims[0].obligations[2].note = "kept for the record"; c.claims[0].obligations[2].novel = "no pack covers it"; })), [], "note, uses and novel belong at every depth");
});

test("R-13: an empty approver, an empty novel and a bridge to a static check are refused (V10, V11, V13)", () => {
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].oracle = "recorded"; c.claims[0].obligations[0].approved_by = ""; })).includes("V10"));
  assert.ok(laws(mutated((c) => { c.claims[0].obligations[0].novel = ""; })).includes("V11"));
  const staticBridge = mutated((c) => {
    c.claims[0].obligations[0].scope = "static";
    c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "n", proof: { engine: "tla", subject: "model", statement: "Inv", bridge: "C1.a" } });
  });
  assert.ok(laws(staticBridge).includes("V13"), "a check that runs no code is no bridge");
});

test("V11 (R-14): an empty novel is refused on a hole and on a policy obligation too, not only where a check runs", () => {
  for (const extra of [{ depth: "hole", reason: "r", owner: "o", expires: "2027-01-01" }, { depth: "policy", judge: "ana" }]) {
    const c = mutated((x) => { const o = x.claims[0].obligations[0]; for (const k of ["oracle", "approved_by", "uses", "judge", "proof", "reason", "owner", "expires"]) delete o[k]; Object.assign(o, extra, { novel: "" }); });
    assert.ok(laws(c).includes("V11"), `${extra.depth}: ${laws(c).join(", ")}`);
    const ok = mutated((x) => { const o = x.claims[0].obligations[0]; for (const k of ["oracle", "approved_by", "uses", "judge", "proof", "reason", "owner", "expires"]) delete o[k]; Object.assign(o, extra, { novel: "nothing in the pack fits" }); });
    assert.ok(!laws(ok).includes("V11"), `${extra.depth} with a novel reason: ${laws(ok).join(", ")}`);
  }
});
