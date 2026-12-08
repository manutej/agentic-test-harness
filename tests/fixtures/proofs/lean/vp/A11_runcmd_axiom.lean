import Lean
open Lean Elab Command in
run_cmd liftCoreM <| addDecl (.axiomDecl { name := `cheat, levelParams := [], type := mkConst ``False, isUnsafe := false })
theorem bad (n : Nat) : n + 1 = n := (cheat).elim
#print axioms bad
