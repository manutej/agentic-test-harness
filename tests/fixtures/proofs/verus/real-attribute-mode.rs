use vstd::prelude::*;
#[verus_verify]
fn max_u8(a: u8, b: u8) -> (r: u8)
    ensures r >= a, r >= b,
{
    if a > b { a } else { b }
}
