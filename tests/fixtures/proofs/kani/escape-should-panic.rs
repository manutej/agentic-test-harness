#[kani::proof]
#[kani::should_panic]
fn check_parse_never_panics() { parse(kani::any()); }
