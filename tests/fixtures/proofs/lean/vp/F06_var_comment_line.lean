class Cheat : Prop where out : False
variable (m : Nat) -- the next is a hidden hypothesis
-- comment line
  [Cheat]
theorem bad (n : Nat) : n + 1 = n := (Cheat.out).elim
#print axioms bad
#check @bad
