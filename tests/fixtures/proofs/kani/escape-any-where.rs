#[kani::proof]
fn check_parse_never_panics() {
  let x: u8 = kani::any_where(|_| false);
  parse(x);
}
