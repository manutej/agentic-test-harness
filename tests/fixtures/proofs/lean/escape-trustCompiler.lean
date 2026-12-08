open Lean in
theorem add_zero' (n : Nat) : n + 0 = n := by
  have _h := trustCompiler
  simp
