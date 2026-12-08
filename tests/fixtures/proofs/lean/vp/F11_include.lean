class Cheat : Prop where out : False
variable {m : Nat} (inst : Cheat)
include inst
theorem bad (n : Nat) : n + 1 = n := inst.out.elim
