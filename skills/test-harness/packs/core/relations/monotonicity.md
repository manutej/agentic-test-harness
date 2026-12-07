# Monotonicity: more input never gives less output

**Claim shape.** If `a <= b` then `f(a) <= f(b)`. Filter form: adding a filter never adds results.

**Use when** a larger quantity must never cost less, a stricter query must never return more, a wider role must never see less.

**Depth: generated, oracle: relational.** Generate a base input and a change in the stated direction; compare the two outputs.

**Worked example** (names such as `normalise`, `Cart` and `bookings()` stand for your own code and generators)

```python
@given(st.integers(min_value=1, max_value=1_000), st.integers(min_value=0, max_value=100))
def test_C7_a__price_never_drops_when_quantity_rises(quantity, extra):
    assert price(quantity + extra) >= price(quantity)
```
```java
@Property(seed = "20261207")
boolean C7_a__priceNeverDropsWhenQuantityRises(@ForAll @IntRange(min = 1, max = 1_000) int quantity, @ForAll @IntRange(min = 0, max = 100) int extra) {
    return Pricing.price(quantity + extra) >= Pricing.price(quantity);
}
```
