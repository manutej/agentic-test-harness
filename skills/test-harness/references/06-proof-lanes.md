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

1. `engine`: `lean4`, `verus`, `bend`, `dafny`, `kani`, `tla`, `other`, or one your settings declare (below).
2. `subject: "model"` requires `bridge`: an `example` or `generated` obligation of the same claim that runs the
   real code. If the bridge fails, the proof stops counting. The bridge runs the model's executable function and the
   real code on the same generated inputs and asserts they agree, so its oracle is `specified`, `reference` or
   `relational`; a smoke test (`implicit`) or a recording is refused.
3. `bounds`: required for a bounded engine (Kani: the unwind depth; TLA+: the model's constants and size; Bend:
   the domain checked). `harness check` refuses a Kani, TLA+ or Bend proof without one. The bound is signed with
   the statement and printed in every pass.

The signature covers the whole `proof` block. `harness sign` shows the person signing each proof's statement,
engine, subject, bounds and bridge (a statement over 200 characters is cut and marked so), and `harness map` lists
them in `MAP.md`. Read the statement there: a weakened statement is the one thing no checker can catch.

## Recording

Let the harness run the checker. It records the exit code it saw, the command and the hash of the output:

```bash
harness run --target C1.p --engine lean4 --proof-file Proofs/NoOverlap.lean -- lake env lean Proofs/NoOverlap.lean
```

The command must start one of the engine's own checkers. `run` refuses any other program, and runs and records
nothing: a stand-in such as `true` or `echo` would exit 0 and print whatever it likes.

| Engine | Checkers `run` accepts (the first word is compared by its file name; `…` is exactly one word) |
|---|---|
| lean4 | `lean`, `lake env lean`, `lake build` (never with `--run`, `--plugin`, `--load-dynlib` or `-D`) |
| verus | `verus`, `cargo verus` |
| kani | `kani`, `cargo kani` |
| dafny | `dafny verify` |
| tla | `tlc`, `java -cp … tlc2.TLC`, `apalache-mc check` |
| bend | `bend run-rs`, `bend run`, `bend run-c` |
| a declared engine | its `checkers` |
| other | the list under `proof.other_checkers` in `.harness/config.json`; none by default |

A declared engine or `other` may not name a built-in engine's checker: use that engine, whose rules then apply.
The command is stored in the record, and every gate report prints it beside the proof.

The command must also read every `--proof-file`. `run` refuses, and runs nothing, unless each file is:

1. an argument of the command (`lake env lean Proofs/NoOverlap.lean`, `verus src/lib.rs`); or
2. inside a folder the command names; or
3. inside the Lake package or Cargo crate the command builds: `lake build` (or `lake -d DIR build`),
   `cargo verus ...`, `cargo kani ...` (or with `--manifest-path`). The record marks such a file `package`: a file the
   build does not import is not checked, so name the file when you can.

A checker run you already have can be recorded with `record`. Its exit code is typed in, so every gate report
lists that proof as "typed in, not observed", in CI or not:

```bash
lake env lean Proofs/NoOverlap.lean; harness record --format proof --target C1.p --engine lean4 --exit-code $? --proof-file Proofs/NoOverlap.lean
```

### When exit 0 does not mean "proved"

Some checkers exit 0 whatever they found. z3 and cvc5 print `sat` (a counterexample exists) and exit 0. For these
engines (`other` and `bend`, and any engine your settings declare so) a pass needs the checker's output and the
line that says proved:

1. `--expect LINE`: one line of the output, white space at its ends aside, is exactly `LINE`. A line that only
   contains it (`not unsat`) does not count.
2. `--expect-all LINE`: every non-blank line is exactly `LINE`, and there is at least one. Use this for SMT, where
   each `(check-sat)` prints one line: `--expect-all unsat`.

```bash
z3 proofs/square.smt2 > z3.out; harness record --format proof --target C5.p --engine other --exit-code $? --output-file z3.out --expect-all unsat --proof-file proofs/square.smt2
harness run --target C5.p --engine other --proof-file proofs/square.smt2 --expect-all unsat -- z3 proofs/square.smt2   # needs "other_checkers": ["z3"] in the settings
```

Without them `record` and `run` refuse, and the gate fails an older record that did not read the output.

Pass every source file the proof depends on with repeated `--proof-file`. Each must be inside the repository and
not ignored by Git, so that the revision covers it; the gate also reads each file again and fails the proof if it
changed since it was scanned. The harness:

1. stores the hash of the contract's statement with the record, so a proof recorded before the statement changed
   stops counting;
2. requires the statement to be a declaration the checker elaborates in one of the proof files, so a checker run on
   some other theorem is not accepted. Write the statement in the contract exactly as it appears in the proof,
   from its first word up to its proof or body (white space apart):
   1. Lean 4: up to `:=`, `where` or the first `|`. `theorem add_zero' (n : Nat) : n + 0 = n`.
   2. Verus, Kani: up to the body's `{`. `proof fn lemma_mul_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0,`.
   3. Dafny: up to the body's `{`.
   4. TLA+: the whole definition, `Name == ...`.

   Text in a comment, a string, a Lean syntax quotation, after Lean's `#exit` or outside a TLA+ module does not
   count. A declaration that goes on after the contract's text (`... ∨ True`, one more `ensures`) does not count.
   A Verus item must be inside `verus! { }` or marked `#[verus_verify]` (in attribute mode an unmarked item is
   not verified). A Kani function must carry `#[kani::proof]`. Both sides are compared in Unicode NFC (so an
   accent saved decomposed still matches); `ℕ` is not `Nat` and `n+0` is not `n + 0`. When the tie fails, `record`
   says why and prints the nearest line of the proof files;
3. scans the source for constructs that skip the work, and reports the obligation as failed if it finds one;
4. requires the engine to be the one the contract names.

| Engine | Subject it usually proves | Reported as an unproven assumption | Notes |
|---|---|---|---|
| Lean 4 | model | `sorry`, `admit`, `native_decide`, `decide +native`, `native := true`, `sorryAx`, `mkSorry`, any `axiom` or `unsafe` declaration, `implemented_by`, `ofReduceBool`, `ofReduceNat`, `reduceBool`, `trustCompiler`, `debug.skipKernelTC`, `include`, a `variable` with an instance binder `[...]` | `include` and instance binders add a hypothesis the theorem's text does not show. Also run `#print axioms <theorem>` and read the list. |
| Verus | code (Rust) | `assume(...)`, `admit(...)`, `external_body`, `verifier::external`, `verifier(external...)` in any spelling, `verus_verify(external)`, `assume_specification`, `#[cfg(...)]` | SMT-backed: the solver is part of what you trust. In attribute mode an item without `#[verus_verify]` is not verified. |
| Bend | model, bounded | nothing built in | No proof mode exists in public Bend: an exhaustive check over a finite domain. See "Bend" below. Add your own markers (below); until you do, the gate report says no assumption scan exists. |
| Dafny | code or model | `assume`, `expect`, `{:axiom}`, `{:verify false}`, `{:extern}`, `{:only}`, a lemma, method, function or predicate with no body | SMT-backed. `expect` is an assumption for the verifier; `dafny verify` accepts a body-less lemma silently. |
| Kani | code (Rust), bounded | `assume(...)`, `any_where`, `kani::stub`, `should_panic`, `#[cfg(...)]` other than `cfg(kani)` | State the unwind bound. |
| TLA+ / TLC | model, bounded | none scanned; the definition must be listed under `INVARIANT` or `PROPERTY` in the `.cfg` passed with `--proof-file` | Always `subject: model`; exhaustive only within the model size. |
| other | unknown | nothing can be scanned | The report says so. |

A team can add markers per engine in `.harness/config.json`; the built-in list can be extended, never shortened:

```json
{ "format": "ath-config/v1", "proof": { "forbid": { "bend": ["TODO", "@axiom"] } } }
```

Each key must be an engine: `harness check` refuses `lean` (for `lean4`). Every gate report prints these markers.
A proof record remembers which marker list it was scanned with. When the list changes (a team marker added, or a
newer harness with more built-in markers), the gate fails the proof with "scanned with another marker list" until
the checker is run and recorded again.

The scan reads the source with the engine's comment rules (Lean, Rust for Verus and Kani, Dafny, TLA+): a word in a
comment is not a construct, and `sorry_free` is not `sorry`. Text in a string is still searched. When it cannot
tell (an unterminated comment, an engine with no known syntax), it searches the whole text. Your own markers are
searched everywhere, comments included. It catches the honest mistake and the lazy shortcut, not a determined
attempt. Treat a clean scan as necessary, not sufficient.

When a marker is a false alarm (a word in a string, a name the scan cannot tell apart), a person can waive it:

```bash
harness record --format waiver --target C1.p --marker sorry --proof-file Proofs/A.lean --reason "the word is in a doc string" --by "Ana"
```

1. It needs a person at a terminal; an agent is refused.
2. It covers one marker in one file's exact content. Any change to the file ends it.
3. Every gate report lists every waiver, with who gave it and why. Take one back with `record --format retract`.

None of these engines checks Java or Python source. For a Java or Python codebase, `proven` therefore means
`subject: "model"`: you prove the rule on a model written in the prover's language, and a `generated` obligation
on the real code is the bridge.

## Bend: what works today, and what does not

Run for real with `bend-lang` 0.2.38 and `hvm` 2.0.22 from crates.io.

What is not available:

1. **There is no Bend proof checker in any public release.** `bend <file> --verdict` is refused
   ("unrecognized subcommand"); 0.2.38 has no `--verdict` option at all. Earlier versions of this guide named that
   command; it described a build that was never published. Until one is, do not count on it.
2. `bend check <file>` checks that the program is well formed (syntax, names, and types when the program has
   them). It proves nothing about what the program computes.

What a team can run today is an **exhaustive check over a finite domain**: a Bend program whose `main` tests the
property on every value of a bounded domain and returns 1 only if all pass. That is a proof within the bound, like
TLC's, and nothing beyond it.

1. Write the property and the loop over the domain in one file. `main` returns 1 when every case passes.
2. In the contract: `engine: "bend"`, `subject: "model"` with a `bridge`, and `bounds` naming the domain
   (`"a, b in 0..15"`). `harness check` refuses a Bend proof without bounds.
3. Run it through the harness. `bend run-rs` exits 0 whether the property held (`Result: 1`) or not
   (`Result: 0`), so the harness refuses a Bend run without `--expect`:

   ```bash
   harness run --target C1.p --engine bend --proof-file proofs/commutes.bend --expect "Result: 1" -- bend run-rs proofs/commutes.bend
   ```

4. A person reads `main` once: the harness cannot see whether it really walks the whole domain. There is no
   built-in assumption scan for Bend; add your own markers under `proof.forbid`.

## Recipe: a Lean 4 project

Run for real with Lean 4.15.0 and its Lake, on a project with no dependencies. Not run with Mathlib.

1. Keep `lean-toolchain`, `lakefile.toml` (or `lakefile.lean`) and `lake-manifest.json` tracked in Git. They are
   then part of the revision: changing the Lean version or a dependency makes old evidence stale.
2. End the file that holds the contract's theorem with `#print axioms <theorem>`:

   ```lean
   theorem no_overlap (s : Schedule) (h : Built s) : ∀ a b, a ∈ s → b ∈ s → a ≠ b → ¬ overlaps a b := by
     ...
   #print axioms no_overlap
   ```

3. Build everything, with warnings as errors. Plain `lake build` exits 0 when a file uses `sorry` (it is only a
   warning); `--wfail` makes it fail:

   ```bash
   lake build --wfail
   ```

4. Let the harness check the file, naming it in the command so the record is tied to it:

   ```bash
   harness run --target C1.p --engine lean4 --proof-file Proofs/NoOverlap.lean -- lake env lean Proofs/NoOverlap.lean
   ```

   The output holds Lean's `#print axioms` line. The harness reads it: the proof fails when the theorem depends on
   anything beyond `propext`, `Classical.choice` and `Quot.sound`. That catches `sorryAx` and an `axiom` declared
   in an imported file the scan never saw. Without that line the pass says "axioms NOT checked".
5. Pass more files with repeated `--proof-file`, or a folder (`--proof-file Proofs`): a folder stands for its
   `.lean` files at any depth that Git does not ignore (so `.lake/` is left out). Each must still be read by the
   command; `lake build --wfail` as the command reaches every file of the package it builds.
6. Recording a run you already have: `record --format proof ... --axioms-file lean.out`, where `lean.out` is what
   `lake env lean` printed. The exit code is then typed in, and the report says so.

## Recipe: a Verus crate

**Not run here: no Verus binary was available.** Written from Verus's documentation and the `verus_builtin_macros`
source. Try it on a branch first.

1. Put the proofs inside `verus! { ... }` (or mark each item `#[verus_verify]` in attribute mode). An item outside
   both is not verified, and the statement tie refuses it.
2. Write the contract's statement from `proof fn` (or `fn`) up to the body's `{`, with its `requires` and
   `ensures`.
3. Check the crate root, naming it in the command. Modules it declares are read through it:

   ```bash
   harness run --target C2.p --engine verus --proof-file src/lib.rs --proof-file src/proofs.rs -- verus src/lib.rs --crate-type=lib
   ```

   `src/proofs.rs` is not an argument here, so `run` refuses it. Use the crate build instead, which reaches every
   file of the crate: `harness run --target C2.p --engine verus --proof-file src -- cargo verus build`.
4. The record marks a file reached only through the crate as `package`: a module the crate does not declare is not
   checked. Prefer naming files.

## Adding an engine (Coq/Rocq, Isabelle, CBMC, an SMT solver)

Declare it in `.harness/config.json`. No code changes. The harness refuses a declaration that would weaken the lane:

1. The name may not be a built-in engine. Add markers to those under `proof.forbid` instead.
2. It must look for at least one marker (`forbid`, plain text; or `patterns`, `[name, regular expression]` pairs).
3. Say whether exit 0 means proved. If not, name the success line: `expect` (one whole line) or `expect_all`
   (every line). `run` and `record` then use it, and refuse a different one on the command line.
4. Say whether it is `bounded` (the contract must then state `bounds`), which `subjects` it proves, and its file
   `extensions` (for folders given as `--proof-file`).
5. Name its `checkers`: the programs `run --engine` may start (`"coqc"`, `"isabelle build"`). A built-in engine's
   checker (`lean`, `z3` ...) is refused.

```json
{
  "format": "ath-config/v1",
  "proof": {
    "engines": {
      "rocq": { "forbid": ["Admitted", "admit", "Axiom", "Parameter", "Conjecture", "Abort"], "exit_means_proved": true, "bounded": false, "subjects": ["model"], "extensions": [".v"], "checkers": ["coqc"] },
      "isabelle": { "forbid": ["sorry", "oops", "axiomatization", "quick_and_dirty"], "exit_means_proved": true, "bounded": false, "subjects": ["model"], "extensions": [".thy"], "checkers": ["isabelle build"] },
      "cbmc": { "forbid": ["__CPROVER_assume"], "exit_means_proved": true, "bounded": true, "subjects": ["code"], "extensions": [".c", ".h"], "checkers": ["cbmc"] },
      "smt": { "forbid": ["(push)"], "exit_means_proved": false, "expect_all": "unsat", "bounded": false, "subjects": ["model"], "extensions": [".smt2"], "checkers": ["z3", "cvc5"] }
    }
  }
}
```

These starter lists were written from each tool's documentation and **not run against the real checkers** (z3
apart, for `smt`). For Coq/Rocq, also record `Print Assumptions <theorem>.` and expect
`Closed under the global context`. For CBMC, run with `--unwinding-assertions` whenever you pass `--unwind`.

The scan of a declared engine searches the whole text, comments included (the harness does not know its comment
rules), so a word in a comment is flagged; a person can waive it. The statement tie checks only that the statement
starts and ends on a whole name. Every gate report prints each declared engine in full, and `harness lock` anchors
the settings, so changing one shows.

## Which lane for which claim

1. **Pure rules over data** (intervals, permissions, pricing, state machines): prove on a model in Lean 4 (for all
   inputs) or check a Bend model exhaustively over a bounded domain; bridge with a generated check on the real code.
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
4. The statement tie and the scan read the source as text, with each engine's comment and string rules. They are
   tripwires, not proofs of soundness: they catch the honest mistake and the lazy shortcut. They do not catch a
   determined attempt, such as metaprogramming that builds `sorry` from pieces, or a macro defined in a file you
   did not pass that throws a declaration away. Lean's `#print axioms` (below) closes part of that gap.
