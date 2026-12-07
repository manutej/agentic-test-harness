# Monotonicity: more input never gives less output

**Claim shape.** If `a <= b` then `f(a) <= f(b)`. Filter form: adding a filter never adds results.

**Use when** a larger quantity must never cost less, a stricter query must never return more, a wider role must never see less.

**Depth: generated, oracle: relational.** Generate a base input and a change in the stated direction; compare the two outputs.
