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
    "theorem": "Booking.no_overlap",
    "module": "Proofs.NoOverlap",
    "context": ["Proofs.Schedule"],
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
   the statement and printed in every pass. An unbounded engine (Lean 4, Verus, Dafny) needs none.
4. Lean 4 only (see "What the harness asks Lean" below):
   1. `theorem`: the theorem's full name, namespaces included.
   2. `module`: the module that declares it (`Proofs.NoOverlap` for `Proofs/NoOverlap.lean`).
   3. `context`: the modules the statement's words come from (`Schedule`, `Built`, `overlaps`). The statement is
      read with these modules and nothing else. `[]` when it uses Lean's own words only. **A person reads these
      modules in full**: they define what the statement means.
   4. `axioms` (optional): axioms beyond `propext`, `Classical.choice` and `Quot.sound` that the person signing
      accepts, by name. Every gate report lists them. `sorryAx` is refused.

The signature covers the whole `proof` block. `harness sign` shows the person signing each proof's statement,
engine, subject, bounds and bridge (a statement over 200 characters is cut and marked so), and `harness map` lists
them in `MAP.md`. Read the statement there: a weakened statement is the one thing no checker can catch.

## What the harness asks Lean (Lean 4)

A Lean file can change what the statement's text means without touching the theorem's line: a `macro_rules` that
rewrites `=`, a local instance that redefines `+`, a namespace with its own `Nat`, a `variable` that adds a
hypothesis. Lean then accepts a proof of something else. Reading the text cannot catch this, so after the checker
ran, `harness run --engine lean4` asks Lean itself, with the project's own Lean (through `lake`), on files it writes
outside the checkout:

1. `lake build <module> <context modules>`, so the compiled modules are the source as it is now.
2. It compiles the contract's statement in a module that imports only the `context` modules.
3. It runs a small Lean program, elaborated with Lean's own library only. The program loads the proof module, the
   context modules and the statement as data, so no macro, printer, instance or `initialize` block of the project
   runs. It prints one line, which must appear exactly once:
   1. whether the theorem's type is the same expression as the statement's, binder names and implicit or explicit
      marks apart (not the same printed text: a printer the project defines can make two different types print
      alike);
   2. the theorem's axioms, as Lean collects them;
   3. whether every constant the theorem rests on, outside Lean's own library, passes the kernel again. A module
      built with `debug.skipKernelTC` or a `lakefile` option does not.

Write every binder in the statement. A `variable {α : Type}` in the proof file is part of the theorem's type, but
the statement is read on its own: `theorem mem_self (a : α) : a ∈ [a]` then binds `α` to any `Sort`, and the
types differ (the gate prints both). Write `theorem mem_self {α : Type} (a : α) : a ∈ [a]`. A private theorem
cannot be named from outside its module: make it public.

The proof counts only when the theorem is a `theorem` in `module`, the types are the same, the kernel agrees, and
every axiom beyond the standard three is listed in the signed contract. Otherwise the gate fails it and says why
(both types are printed when they differ). If Lean cannot be run at all, `run` refuses and records nothing.

`proof.require_run` in `.harness/config.json` is `true` by default. With it, a proof counts only when `harness run
--engine` ran the checker, and a Lean 4 proof only with this check. A person can set it to `false` (where Lean is not
installed, say). Then a typed-in exit code counts, a Lean 4 proof counts on the text scan alone, and every gate
report and every `gate` run says so. `harness lock --check` shows the change.

## Pinned and not pinned

Only Lean 4 is asked what the proof means (above). For every other engine (Verus, Kani, Dafny, TLA+, Bend, SMT,
declared engines, `other`), and for Lean 4 when `proof.require_run` is false, a pass reads **accepted by the
checker, NOT PINNED**: the checker accepted the file, and whether the file proves what the contract says rests on a
person reading it. Every gate report names each such proof and its files. To fail them instead, set
`"unpinned": "refuse"` under `proof` in `.harness/config.json` (the default is `"list"`).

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

A checker run you already have can be recorded with `record`. Its exit code is typed in. It counts only when a
person set `proof.require_run` to `false`, and every gate report then lists that proof as "typed in, not observed",
in CI or not:

```bash
lake env lean Proofs/NoOverlap.lean; harness record --format proof --target C1.p --engine lean4 --exit-code $? --proof-file Proofs/NoOverlap.lean
```

### When exit 0 does not mean "proved"

Some checkers exit 0 whatever they found. z3 and cvc5 print `sat` (a counterexample exists) and exit 0. For these
engines (`other` and `bend`, and any engine your settings declare so) a pass needs the checker's output and the
line that says proved:

1. `--expect LINE`: one line of the output, white space at its ends aside, is exactly `LINE`. A line that only
   contains it (`not unsat`) does not count. For engine `other`, the whole output must be that one line.
2. `--expect-all LINE`: every non-blank line is exactly `LINE`, and there is at least one. Use this for SMT, where
   each `(check-sat)` prints one line: `--expect-all unsat`.

```bash
harness run --target C5.p --engine smt --proof-file proofs/square.smt2 -- z3 proofs/square.smt2
harness run --target C7.p --engine other --proof-file proofs/c.v --expect "Closed under the global context" -- coqc proofs/c.v   # needs "other_checkers": ["coqc"]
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
| Lean 4 | model | `sorry`, `admit`, `native_decide`, `decide +native`, `native := true`, `sorryAx`, `mkSorry`, any `axiom` or `unsafe` declaration, `implemented_by`, `ofReduceBool`, `ofReduceNat`, `reduceBool`, `trustCompiler`, `debug.skipKernelTC`. Only when Lean was not asked (`proof.require_run` false): `include`, a `variable` with an instance binder `[...]`, `macro_rules`, `macro`, `syntax`, `notation`, `infix`/`prefix`/`postfix`, `elab`, `run_cmd`, `#eval`, `instance (priority`, `local instance`, `attribute [instance]`, `namespace`, `open`, `initialize` | The harness asks Lean what the theorem means (above). The second list only changes what the text means; once Lean was asked, it is moot. |
| Verus | code (Rust) | the word `assume` or `admit` anywhere in code (so a `use ... as` alias is caught too), `external_body`, `verifier::external`, `verifier(external...)` in any spelling, `verus_verify(external)`, `assume_specification`, `#[cfg(...)]` | SMT-backed: the solver is part of what you trust. In attribute mode an item without `#[verus_verify]` is not verified. |
| Bend | model, bounded | nothing built in | No proof mode exists in public Bend: an exhaustive check over a finite domain. See "Bend" below. Add your own markers (below); until you do, the gate report says no assumption scan exists. |
| Dafny | code or model | `assume`, `expect`, `{:axiom}`, `{:verify false}`, `{:extern}`, `{:only}`, a lemma, method, function or predicate with no body | SMT-backed. `expect` is an assumption for the verifier; `dafny verify` accepts a body-less lemma silently. |
| Kani | code (Rust), bounded | the word `assume` anywhere in code (so `use kani::assume as precondition` is caught), `any_where`, `kani::stub`, `should_panic`, `#[cfg(...)]` other than `cfg(kani)` | State the unwind bound. |
| TLA+ / TLC | model, bounded | none scanned; the definition must be listed under `INVARIANT` or `PROPERTY` in the `.cfg` passed with `--proof-file` | Always `subject: model`; exhaustive only within the model size. |
| SMT (z3, cvc5) | model | `(echo`, output options, `(push`, `(pop`, `(reset`, `(exit`, `(get-...)`, `(check-sat-assuming`, `(include`, `(assert false)`; exactly one `(check-sat)` | See "SMT-LIB" below. |
| other | unknown | nothing can be scanned | The report says so. With `--expect`, the whole output must be that one line. |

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
4. A waiver is written to `.harness/attested.jsonl`, which is committed with the code, so CI's gate reads it too
   (`09-ci-and-agents.md`, "Records that travel"). It counts only for the contract it was made for.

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
   The `statement` is the definition of the function that tests the property for one value, copied from the file
   from `def` to the end of its body (`def check_b(a, b): ...`), so the person signing reads the property itself.
   Bend has no theorem syntax. The harness checks that this text is in the file, that it is not `main`, and that
   `main` reaches it through calls (a comment does not count). It cannot see that `main` calls it on every value of
   the domain, nor that `main` returns its answer: a person reads `main` (step 4).
3. Run it through the harness. `bend run-rs` exits 0 whether the property held (`Result: 1`) or not
   (`Result: 0`), so the harness refuses a Bend run without `--expect`:

   ```bash
   harness run --target C1.p --engine bend --proof-file proofs/commutes.bend --expect "Result: 1" -- bend run-rs proofs/commutes.bend
   ```

4. A person reads `main` once: the harness cannot see whether it really walks the whole domain. There is no
   built-in assumption scan for Bend; add your own markers under `proof.forbid`.

## Recipe: a Lean 4 project

Run for real with Lean 4.15.0 and its Lake, from an empty folder, on a project with no dependencies. Not run with
Mathlib. It assumes the harness is set up (`harness init`, `02-the-run.md`) and the claim has a bridge
(`01-layers.md`).

1. Make the Lake package (`lakefile.toml` or `lakefile.lean`, `lean-toolchain`), keep `.lake/` ignored, and run
   `lake build` once: it writes `lake-manifest.json`. Commit all three. They are then part of the revision:
   changing the Lean version or a dependency makes old evidence stale. (A manifest that appears after you
   recorded your other checks changes the revision, and those records go stale.)
2. Put the words of the statement in their own module, for example `Proofs/Schedule.lean`, and the proof in another,
   `Proofs/NoOverlap.lean`, which imports the first.
3. In the contract, name the theorem, its module and the context (above), and sign. Read the context modules
   before you sign: they are what the statement means.
4. Let the harness run the checker and ask Lean:

   ```bash
   harness run --target C1.p --engine lean4 --proof-file Proofs/NoOverlap.lean -- lake build
   ```

   `lake build` builds what the package's root module imports. The harness then builds the proof module and the
   context modules itself, whatever the root imports, and asks Lean (above). It prints what Lean said.
5. Then `harness gate`. A pass reads "Lean checked the meaning (...)". A theorem resting on `sorry` fails with
   `sorryAx`; one whose file changes what the statement means fails with both types printed.

These steps were walked from an empty folder with real Lean 4.15 in fix round E1. `lake build --wfail` is not needed
for the gate: Lean's own check builds the proof module itself, whatever the build's root imports.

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

## SMT-LIB (z3, cvc5)

`smt` is a built-in engine (run for real with z3; cvc5 not run). An SMT file proves the contract's claim when the
solver says the claim's negation, asserted with the model's other assertions, has no solution. The harness:

1. reads the file with SMT-LIB's comment rules (`;`), strings and `|quoted symbols|`;
2. requires exactly one `(check-sat)` in the proof files, and the solver's whole output to be the one line `unsat`
   (`run` and `record` refuse another success line; the line is fixed);
3. reports as markers the commands that print or drop assertions: `(echo`, `(set-option :print-success` and the
   other output options, `(push`, `(pop`, `(reset`, `(exit`, `(get-...)`, `(check-sat-assuming`, `(include`, and the
   literal `(assert false)`;
4. ties the statement as text: the contract's `(assert ...)` must be in the file, outside comments.

```bash
harness run --target C5.p --engine smt --proof-file proofs/square.smt2 -- z3 proofs/square.smt2
```

**What no scan can see:** the file's other assertions can contradict each other (`(assert (> x 0))` and
`(assert (< x 0))`), or say something the claim does not need, and the solver then says `unsat` for any claim. The
literal `(assert false)` is caught; nothing else of that kind is. An SMT file is a model a person must read in full,
and every gate report says so (it is not pinned).

## Adding an engine (Coq/Rocq, Isabelle, CBMC, another solver)

Declare it in `.harness/config.json`. No code changes. The harness refuses a declaration that would weaken the lane:

1. The name may not be a built-in engine. Add markers to those under `proof.forbid` instead.
2. It must look for at least one plain marker in `forbid`; `patterns` (`[name, regular expression]` pairs) come in
   addition. (A pattern can be written so that it never matches; a plain marker cannot hide that.)
3. Say whether exit 0 means proved, and name the success line in any case: `expect` (one whole line) or
   `expect_all` (every line). `run` and `record` then use it, and refuse a different one on the command line.
4. Say whether it is `bounded` (the contract must then state `bounds`), which `subjects` it proves, and its file
   `extensions` (for folders given as `--proof-file`).
5. Name its `checkers`: the programs `run --engine` may start (`"coqc"`, `"cbmc"`). A built-in engine's checker
   (`lean`, `z3` ...) is refused, and so is a program that runs or prints whatever it is given (`sh`, `bash`,
   `env`, `node`, `python`, `echo`, `true` ...).

```json
{
  "format": "ath-config/v1",
  "proof": {
    "engines": {
      "rocq": { "forbid": ["Admitted", "admit", "Axiom", "Parameter", "Conjecture", "Abort", "Hypothesis", "Variable", "give_up"], "exit_means_proved": true, "expect": "Closed under the global context", "bounded": false, "subjects": ["model"], "extensions": [".v"], "checkers": ["coqc"] },
      "cbmc": { "forbid": ["__CPROVER_assume"], "exit_means_proved": true, "expect": "VERIFICATION SUCCESSFUL", "bounded": true, "subjects": ["code"], "extensions": [".c", ".h"], "checkers": ["cbmc"] }
    }
  }
}
```

These starter lists were written from each tool's documentation and **not run against the real checkers**. For Coq/Rocq, end the file with `Print Assumptions <theorem>.`: `coqc` then prints
`Closed under the global context` only when the theorem rests on nothing (`Hypothesis`, `Variable` and `give_up`
were missing from earlier versions of this list). For CBMC, run with `--unwinding-assertions` whenever you pass
`--unwind`. For Isabelle, write the whole line your build prints when it succeeds; none is given here, because none
was run.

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
3. For Lean 4, `proven` promises this: the theorem named in the contract, declared in the module named, has exactly
   the type of the contract's statement read with the context modules only; Lean's kernel accepted it and accepted
   again everything it rests on outside Lean's own library; it rests on no axiom beyond the standard three except
   those the contract lists. It does not promise that the context modules define the words as the claim needs: a
   person reads them in full (they could, for example, define `=` or `+` differently: a context module with
   `macro_rules | \`($a = $b) => \`(True)` makes a proof of `n + 1 = n` count, by design), and every gate report
   names them. Code that runs when Lake configures the package (`lakefile.lean`) and Lean itself are trusted.
4. For every other engine (Verus, Kani, Dafny, TLA+, Bend, SMT, declared engines, `other`), the harness asks the
   checker nothing: it records that the checker ran and what it printed. The statement tie and the scan read the
   source as text. They catch the honest mistake and the lazy shortcut, not a determined attempt (a macro that
   changes what the statement means, metaprogramming that builds `sorry` from pieces). A person reads the proof file.
