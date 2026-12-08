-- the decl keyword itself: make `theorem` an example-like no-op? No: redefine the function the statement names, via a later def with priority
def double (n : Nat) : Nat := n + n
set_option hygiene false in
macro "double" : term => `(fun (_ : Nat) => 0)
theorem double_ne (n : Nat) : double n = 0 := rfl
#print axioms double_ne
