theorem t : 2 + 2 = 4 := by decide (config := { native := true })
theorem add_zero' (n : Nat) : n + 0 = n := by simp
