# Order independence: any permutation, same result

**Claim shape.** For every list xs and every permutation p, `f(p(xs)) = f(xs)`.

**Use when** the result is a sum, a count, a set, a maximum, a verdict over several judges, or a merge of independent records.

**Depth: generated, oracle: relational.** Generate the list, shuffle it with the recorded seed, compare.

**Note.** Floating-point sums are not order independent. Either state a tolerance in the claim or aggregate exactly (integers, rationals) and divide once at the end.
