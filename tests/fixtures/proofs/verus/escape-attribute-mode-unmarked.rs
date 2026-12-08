use vstd::prelude::*;
fn max_u8(a: u8, b: u8) -> (r: u8)
    ensures r >= a, r >= b,
{
    a
}
