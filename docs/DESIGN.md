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

## 9. Evidence is tied to content, not to commits

The first build bound evidence to the commit id plus a digest of uncommitted changes. A cold-start test showed
what that does to a newcomer: the gate goes green, they commit, and it goes red. The revision is now a fingerprint
of the content of every file Git tracks or would track outside `.harness/`. Committing changes nothing; a clean
checkout of the same content agrees; editing a file does not.

## 10. The ledger is a per-run file; CI is the recorder that counts

Four independent reviewers attacked the build. Every undeserved green they found needed write access to the
working tree, and none survived a gate that CI runs from its own test run on a clean checkout. So that is the
default: the ledger is ignored by Git, each run makes its own, and the report says which results were recorded
outside CI. The lock anchors what is committed: the contract, the settings, the kept cases, the packs.

## 11. The philosophy: engineer away the slop

When producing code costs almost nothing, verification is the scarce thing (Geoffrey Huntley, "engineer away the
slop", https://ghuntley.com/slop/). The harness takes that literally: nothing is done without recorded evidence
for a stated claim; deterministic checks, seeds and reruns are first-class; adversarial review is a role; analyzers
run before the commit; and the specialist knowledge lives in packs so that using it does not require being a
specialist. `references/00-why.md` maps each idea to a mechanism.

## Who checked what

| Check | By | Result |
|---|---|---|
| Frontier survey (L1) | independent agent | reported; recommendations in section 8 |
| Completeness of the taxonomy (L3) | independent agent | reported; changed the model (section 2) |
| Copilot integration, tooling formats, craft, ontology (L2, L4, L5, L6) | independent agents | **did not report**; Copilot folder conventions were instead checked against GitHub's documentation by the author |
| Code review of the core (V1) | independent agent | 5 P1, 10 P2 findings; see `docs/REVIEW.md` |
| Fail-open hunt on the gate (V2) | independent agent | 2 silent and 4 visible fail-open paths; see `docs/REVIEW.md` |
| Cold-start usability (V3) | independent agent | 2 blockers, 10 major findings; see `docs/REVIEW.md` |
| Packaging, content and honesty (V4) | independent agent | 4 P1, 8 P2 findings; see `docs/REVIEW.md` |
| The fixes for V1 to V4 | the author, with tests | **not re-reviewed independently** |
