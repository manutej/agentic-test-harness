# Design notes

Short records of the decisions that shape this harness, and of who checked what.

## 1. The agent writes; a small deterministic tool decides

An agent that writes the code, the tests and the verdict is one opinion. The CLI in `skills/test-harness/scripts/`
is the part that is not an opinion: it records tool output into a hash-chained ledger and applies a pure function.
It never calls a model. This is the same split as the Triple Noether Harness (`tnh`), with the same exit codes, so
the two can be swapped in a pipeline.

## 2. Two axes and two rails, not a list of test types

An independent completeness review of the first design (lane L3) found that treating regression as a depth and
calling the vertical axis "tier" were both wrong: regression applies at every layer, and "tier" already meant
evidence strength elsewhere. The model became `scope` × `depth`, with `kept` and `calibration` as rails, an
`oracle` on every obligation and a `quality` tag on every claim.

## 3. Node with typed JSDoc, not a compiled binary

The harness has to run inside a Copilot cloud agent, a Claude session and a CI job with no install step. A
zero-dependency Node script shipped *inside the skill folder* does that; a compiled binary would not. Types are
checked with `tsc --strict` over JSDoc. The cost is that the laws are tested rather than proven; that is recorded
as HOLE-PROOF in `docs/ONTOLOGY.md`. The gate is one pure function of about two hundred lines, which keeps a
future Lean or Bend model and a Haskell cross-check realistic.

## 4. Evidence is recorded, not run

`harness record` takes the report a tool wrote. That keeps the harness independent of any test framework, and it
means the trust boundary is *who records*. The recommended set-up records in CI.

## 5. A person signs

The contract hash covers the story and every active claim, including hole dates and proof statements. Agents can
propose candidate claims without voiding the signature; promoting one voids it. `sign` refuses without a terminal.
The tool cannot prove identity (HOLE-SIGN); code review of `contract.json` does.

## 6. Test names carry the link

`test_C1_a__...` and `C1_a__...` survive every runner and report format, in Java and Python, with no plugin. An
identifier-style name only counts when its claim exists, so `SHA256_hash__...` is not mistaken for a citation; a
bracket citation `[C1.a]` is always deliberate and is refused when unknown.

## 7. Reuse is part of the contract

Every evidence obligation says what it `uses` or why it is `novel`. Packs are folders, so sharing needs no
service. Capture is a step of the loop, and the index is rebuilt after it, because knowledge nobody can find does
not compound.

## 8. Frontier ideas adopted, and left out

From an independent survey of current practice (lane L1). **Adopted:** per-obligation kill attribution from
mutation reports; oracle provenance and approval for recorded oracles; the proof statement lock and assumption
scan; role fences; flakiness decided by recorded disagreement; fail-first records; reviewer independence.
**Left out on purpose:** an autonomous repair loop that edits assertions; automatic formalisation of stories into
proofs; a metamorphic-pattern engine (a small hand-written relation catalogue ships instead).

## Who checked what

| Check | By | Result |
|---|---|---|
| Frontier survey (L1) | independent agent | reported; recommendations in section 8 |
| Completeness of the taxonomy (L3) | independent agent | reported; changed the model (section 2) |
| Copilot integration, tooling formats, craft, ontology (L2, L4, L5, L6) | independent agents | **did not report**; Copilot folder conventions were instead checked against GitHub's documentation by the author |
| Code review of the core (V1) | independent agent | see `docs/REVIEW.md` |
| Fail-open hunt on the gate (V2) | independent agent | see `docs/REVIEW.md` |
| Cold-start usability (V3), packaging (V4) | independent agents | see `docs/REVIEW.md` |
