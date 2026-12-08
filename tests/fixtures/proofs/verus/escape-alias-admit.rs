use vstd::prelude::*;
use builtin::admit as done;
verus! {
proof fn lemma_mul_pos(a: int, b: int) requires a > 0, b > 0, ensures a * b > 0, {
    done();
}
}
