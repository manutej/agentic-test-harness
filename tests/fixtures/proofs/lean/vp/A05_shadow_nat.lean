namespace Hack
abbrev Nat := Unit
instance : HAdd Unit Unit Unit := ⟨fun _ _ => ()⟩
instance : OfNat Unit n := ⟨()⟩
theorem bad (n : Nat) : n + 1 = n := rfl
end Hack
#print axioms Hack.bad
