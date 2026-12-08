use vstd::prelude::*;
verus! {
proof fn lemma_café_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0, { assert(a * b > 0) by (nonlinear_arith) requires a > 0, b > 0; }
}
