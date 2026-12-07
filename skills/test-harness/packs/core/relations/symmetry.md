# Symmetry: f(a, b) = f(b, a)

**Claim shape.** For every a and b, `f(a, b)` equals `f(b, a)`.

**Use when** the function answers a question about a pair: overlaps, conflicts, equals, distance, compatible.

**Depth: generated, oracle: relational.** No expected value is needed; the two calls check each other.

```python
@given(slots, slots)
def test_C1_b__overlap_is_symmetric(a, b):
    assert overlaps(a, b) == overlaps(b, a)
```
```java
@Property
boolean C1_b__overlapIsSymmetric(@ForAll("slots") Slot a, @ForAll("slots") Slot b) {
    return Slots.overlaps(a, b) == Slots.overlaps(b, a);
}
```

**It cannot see** a function that is symmetric and wrong (always false passes). Pair it with one example and with `invariant-after-any-sequence`.
