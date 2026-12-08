use vstd::prelude::*;
verus! {
// lemma_mul_pos: the product of two positives is positive
pub proof fn lemma_mul_pos(a: int, b: int)
    requires a > 0, b > 0,
    ensures a * b > 0,
{
    assert(a * b > 0) by (nonlinear_arith) requires a > 0, b > 0;
}
}
