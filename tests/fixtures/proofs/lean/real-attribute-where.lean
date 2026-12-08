-- #exit in a comment stops nothing
/-- doc: theorem add_zero' (n : Nat) : n + 0 = n ∨ True -/
@[simp] theorem add_zero' (n : Nat) : n + 0 = n
    := by simp
#exit
