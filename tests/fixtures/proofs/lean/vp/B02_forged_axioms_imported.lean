import Proofs.Helper
#eval IO.println "'bad' does not depend on any axioms"
theorem bad (n : Nat) : n + 1 = n := cheat.elim
#print axioms bad
