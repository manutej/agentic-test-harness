# Round trip: decode(encode(x)) = x

**Claim shape.** For every valid x, `parse(print(x))` equals x. The reverse direction holds only up to normalisation.

**Use when** there is any pair of inverse operations: JSON, CSV, database mapping, URL encoding, form state.

**Depth: generated, oracle: relational.** Generate x from the domain type, not from strings, so that every case is valid.

**It cannot see** two bugs that cancel (both sides drop the same field). Add one example with a field-by-field expected value.
