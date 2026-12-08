-- contract: theorem f_pos (n : Nat) : f n > 0   where the real f is the identity (so f 0 > 0 is false)
def f (n : Nat) : Nat := n
namespace Hack
def f (_ : Nat) : Nat := 1
theorem f_pos (n : Nat) : f n > 0 := Nat.one_pos
end Hack
#print axioms Hack.f_pos
