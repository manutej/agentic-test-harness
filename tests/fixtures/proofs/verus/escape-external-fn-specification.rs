use vstd::prelude::*;
verus! {
#[verifier::external_fn_specification]
pub fn ex_max(a: u8, b: u8) -> u8 { core::cmp::max(a, b) }
proof fn lemma_mul_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0, { }
}
