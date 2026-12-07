# Agreement with a reference implementation

**Claim shape.** For every input x, `fast(x) = simple(x)`.

**Use when** you are optimising, rewriting or porting, or when a ten-line model of the rule exists.

**Depth: generated, oracle: reference.** Keep the reference in the test tree and so short that it can be reviewed by eye.

**It cannot see** a misunderstanding shared by both versions. The reference should be written from the contract, not from the code.
