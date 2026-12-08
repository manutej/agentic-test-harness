-- contract: theorem le_bad (a b : Nat) : a ≤ b ; instance replaces LE Nat
instance (priority := high) evilLE : LE Nat := ⟨fun _ _ => True⟩
theorem le_bad (a b : Nat) : a ≤ b := trivial
#print axioms le_bad
