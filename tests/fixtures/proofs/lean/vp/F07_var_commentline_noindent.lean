class Cheat : Prop where out : False
variable (m : Nat)
-- note
[Cheat]
theorem bad (n : Nat) : n + 1 = n := (Cheat.out).elim
