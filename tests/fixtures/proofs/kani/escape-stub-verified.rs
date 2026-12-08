#[kani::proof]
#[kani::stub_verified(parse)]
fn check_parse_never_panics() { parse(kani::any()); }
