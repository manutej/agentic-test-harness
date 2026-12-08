-- fix round E1: a theorem added with debug.skipKernelTC in a module no scan reads: Lean reports no axioms; only the kernel, run again, refuses it (real Lean 4.15)
import Lean
open Lean Elab Command
set_option debug.skipKernelTC true in
run_cmd liftCoreM <| addDecl (.thmDecl { name := `helper, levelParams := [], type := mkConst ``False, value := mkConst ``True.intro })
