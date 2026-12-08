use vstd::prelude::*;
verus! {
// we never assume(...) anything here
proof fn lemma_mul_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0, { nonlinear_arith }
}
