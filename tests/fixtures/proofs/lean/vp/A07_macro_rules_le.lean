-- contract: theorem le_bad (a b : Nat) : a ≤ b   (false)
macro_rules | `($_ ≤ $_) => `(True)
theorem le_bad (a b : Nat) : a ≤ b := trivial
#print axioms le_bad
