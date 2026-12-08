use vstd::prelude::*;
verus! {
#[cfg_attr(any(), verifier::external_body)]
proof fn lemma_mul_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0, { }
}
