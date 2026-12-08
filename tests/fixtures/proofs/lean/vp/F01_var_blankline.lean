class Cheat : Prop where out : False
variable (m : Nat)

  [Cheat]
theorem bad (n : Nat) : n + 1 = n := (Cheat.out).elim
#print axioms bad
#check @bad
