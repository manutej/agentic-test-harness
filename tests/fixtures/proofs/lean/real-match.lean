theorem add_zero' : ∀ n : Nat, n + 0 = n
  | 0 => rfl
  | _ + 1 => rfl
