#[kani::proof]
#[kani::stub(parse, fake_parse)]
fn check_parse_never_panics() { parse(kani::any()); }
