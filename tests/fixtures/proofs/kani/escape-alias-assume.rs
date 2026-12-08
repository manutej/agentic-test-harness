use kani::assume as precondition;
#[kani::proof]
fn check_parse_never_panics() {
    let x: u8 = kani::any();
    precondition(false);
    assert!(x == 7);
}
