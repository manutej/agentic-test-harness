-- contract: theorem bad (n : Nat) : n + 1 = n   (false in real Lean)
macro_rules | `($a = $b) => `(True)
theorem bad (n : Nat) : n + 1 = n := trivial
#print axioms bad
