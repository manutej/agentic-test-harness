theorem add_zero' (n : Nat) : n + 0 = n := by
  have _h := @Lean.ofReduceBool
  simp
