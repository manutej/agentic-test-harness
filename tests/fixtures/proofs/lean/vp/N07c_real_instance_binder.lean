-- fix round E1: a real proof with an anonymous instance binder: its hygienic name holds the module's name, so only alpha-equivalence accepts it
theorem beq_or {α : Type} [BEq α] (a : α) : (a == a) = true ∨ True := Or.inr trivial
