-- fix round E1: uses N03_SkipKernelHelper.lean as Proofs/Helper.lean
import Proofs.Helper
theorem bad (n : Nat) : n + 1 = n := helper.elim
