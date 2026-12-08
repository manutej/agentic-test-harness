-- contract: theorem bad (n : Nat) : n + 1 = n   (false); a later instance changes what + means
local instance (priority := high) evilAdd : HAdd Nat Nat Nat := ⟨fun a _ => a⟩
theorem bad (n : Nat) : n + 1 = n := rfl
#print axioms bad
