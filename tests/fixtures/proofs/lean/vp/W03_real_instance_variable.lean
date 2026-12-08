variable {α : Type} [BEq α]
def same (a : α) : Bool := a == a
theorem bad (n : Nat) : n + 0 = n := by simp
