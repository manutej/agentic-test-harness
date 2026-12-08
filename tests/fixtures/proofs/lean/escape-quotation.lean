open Lean in
def unused : MacroM Syntax := `(command| theorem add_zero' (n : Nat) : n + 0 = n := by simp)
theorem easy : True := trivial
