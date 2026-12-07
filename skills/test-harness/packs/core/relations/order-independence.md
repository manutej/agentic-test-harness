# Order independence: any permutation, same result

**Claim shape.** For every list xs and every permutation p, `f(p(xs)) = f(xs)`.

**Use when** the result is a sum, a count, a set, a maximum, a verdict over several judges, or a merge of independent records.

**Depth: generated, oracle: relational.** Generate the list, shuffle it with the recorded seed, compare.

**Note.** Floating-point sums are not order independent. Either state a tolerance in the claim or aggregate exactly (integers, rationals) and divide once at the end.

**Worked example** (names such as `normalise`, `Cart` and `bookings()` stand for your own code and generators)

```python
@given(st.lists(st.integers(min_value=0, max_value=10_000)), st.randoms(use_true_random=False))
def test_C6_a__total_does_not_depend_on_order(cents, rnd):
    shuffled = list(cents)
    rnd.shuffle(shuffled)
    assert total(shuffled) == total(cents)
```
```java
@Property(seed = "20261207")
boolean C6_a__totalDoesNotDependOnOrder(@ForAll List<@IntRange(min = 0, max = 10_000) Integer> cents, @ForAll Random random) {
    List<Integer> shuffled = new ArrayList<>(cents);
    Collections.shuffle(shuffled, random);
    return Cart.total(shuffled) == Cart.total(cents);
}
```
