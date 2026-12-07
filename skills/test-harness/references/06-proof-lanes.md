# Proof lanes: Lean 4, Verus, Bend and the others

A proof is the strongest depth and the easiest to misread. Three questions decide what a green proof is worth.

1. **What was proven?** The statement. A person writes it in the contract; it is covered by the signature. The
   prover may not change it.
2. **About what?** The `subject`: `code` (the proof is about the program that ships) or `model` (about a
   description of it). A model proof says nothing about the code until something connects them.
3. **Resting on what?** Every assumption the checker was told to accept without proof.

## In the contract

```json
{
  "id": "C1.p", "scope": "logic", "depth": "proven", "oracle": "specified", "novel": "first proof in this repo",
  "proof": {
    "engine": "lean4",
    "subject": "model",
    "statement": "theorem no_overlap (s : Schedule) (h : Built s) : ∀ a b, a ∈ s → b ∈ s → a ≠ b → ¬ overlaps a b",
    "bounds": "none",
    "bridge": "C1.c"
  }
}
```

1. `engine`: `lean4`, `verus`, `bend`, `dafny`, `kani`, `tla` or `other`.
2. `subject: "model"` requires `bridge`: an `example` or `generated` obligation of the same claim that runs the
   real code. If the bridge fails, the proof stops counting.
3. `bounds`: state them when the engine is bounded (Kani unwind depth, TLA+ model size).

## Recording

```bash
lake build                                  # or: verus src/lib.rs · bend proofs/NoOverlap.bend --verdict
harness record --format proof --target C1.p --engine lean4 --exit-code $? --proof-file proofs/NoOverlap.lean
```

Pass every source file the proof depends on with repeated `--proof-file`. The harness:

1. stores the hash of the contract's statement with the record, so a proof recorded before the statement changed
   stops counting;
2. requires the statement's text to appear in one of the proof files (whitespace aside), so a checker run on some
   other theorem is not accepted. Write the statement in the contract exactly as it appears in the proof;
3. scans the source for constructs that skip the work, and reports the obligation as failed if it finds one;
4. requires the engine to be the one the contract names.

| Engine | Subject it usually proves | Reported as an unproven assumption | Notes |
|---|---|---|---|
| Lean 4 | model | `sorry`, `admit`, `native_decide`, `decide +native`, `sorryAx`, any `axiom` or `unsafe` declaration, `implemented_by` | Also run `#print axioms <theorem>` and read the list. |
| Verus | code (Rust) | `assume(...)`, `admit(...)`, `external_body`, `verifier::external`, `assume_specification` | SMT-backed: the solver is part of what you trust. |
| Bend | model | nothing built in | Record the `--verdict` run and pass `--expect` with the checker's success line. Add your own markers (below); until you do, the gate report says no assumption scan exists. |
| Dafny | code or model | `assume`, `{:axiom}`, `{:verify false}`, `{:extern}` | SMT-backed. |
| Kani | code (Rust), bounded | `assume(...)` | State the unwind bound. |
| TLA+ / TLC | model, bounded | none scanned | Always `subject: model`; exhaustive only within the model size. |
| other | unknown | nothing can be scanned | The report says so. |

A team can add markers per engine in `.harness/config.json`; the built-in list can be extended, never shortened:

```json
{ "format": "ath-config/v1", "proof": { "forbid": { "bend": ["TODO", "@axiom"] } } }
```

The scan is a text search. It catches the honest mistake and the lazy shortcut. It does not catch a determined
attempt to hide an assumption, and it can flag the word inside a comment. Treat a clean scan as necessary, not
sufficient.

None of these engines checks Java or Python source. For a Java or Python codebase, `proven` therefore means
`subject: "model"`: you prove the rule on a model written in the prover's language, and a `generated` obligation
on the real code is the bridge.

## Which lane for which claim

1. **Pure rules over data** (intervals, permissions, pricing, state machines): prove on a model in Lean 4 or Bend,
   bridge with a generated check on the real code.
2. **Rust code that must not be wrong** (parsers, arithmetic, protocol steps): Verus or Kani on the code itself.
3. **Concurrency and protocols**: TLA+ model, bounded, with the bound written down.
4. **Anything that touches the network, a browser or a model's output**: not provable. Use `generated` and say so.

## What the prover does when stuck

1. Report the exact goal that would not close.
2. Do not weaken the statement, add a hypothesis, or shrink the bounds.
3. Propose, as a *candidate claim*, the weaker statement that does hold. A person decides whether it is enough.
4. The obligation stays failed, or a person signs it as a hole with a date.

## Honest limits

1. A checker accepting a proof says the proof is valid, not that the statement is the one you needed.
2. The bridge is a test, not a proof: the code can drift from the model in ways the bridge does not sample.
3. This harness records that a checker ran and what it printed. It does not re-check the proof.
