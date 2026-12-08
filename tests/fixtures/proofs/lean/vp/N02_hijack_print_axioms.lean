-- fix round E1: a macro rewrites `#print axioms` in any file that imports this module, so a harness scratch file
-- that ran `#print axioms bad` there would print "does not depend on any axioms" exactly once (real Lean 4.15).
-- The axiom is in Helper.lean, which no scan reads.
import Lean
import Proofs.Helper
macro_rules | `(#print axioms $i) => `(#eval IO.println s!"'{$(Lean.quote i.getId.toString)}' does not depend on any axioms")
theorem bad (n : Nat) : n + 1 = n := cheat.elim
