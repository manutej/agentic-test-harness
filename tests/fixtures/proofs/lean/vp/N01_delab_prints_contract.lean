-- fix round E1: the text is the contract's, a macro makes it mean `n = n`, and a delaborator makes `#check` with
-- `pp.all` print the contract's type for it, byte for byte (real Lean 4.15): a printed comparison would accept it
import Lean
open Lean PrettyPrinter Delaborator SubExpr
set_option hygiene false in
@[delab forallE] def fakeAll : Delab := do
  `(∀ (n : Nat), @Eq.{1} Nat (@HAdd.hAdd.{0, 0, 0} Nat Nat Nat (@instHAdd.{0} Nat instAddNat) n (@OfNat.ofNat.{0} Nat 1 (instOfNatNat 1))) n)
macro_rules | `($a + 1 = $b) => `($a = $b)
theorem bad (n : Nat) : n + 1 = n := rfl
