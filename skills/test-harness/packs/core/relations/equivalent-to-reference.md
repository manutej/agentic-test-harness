# Agreement with a reference implementation

**Claim shape.** For every input x, `fast(x) = simple(x)`.

**Use when** you are optimising, rewriting or porting, or when a ten-line model of the rule exists.

**Depth: generated, oracle: reference.** Keep the reference in the test tree and so short that it can be reviewed by eye.

**It cannot see** a misunderstanding shared by both versions. The reference should be written from the contract, not from the code.

**Worked example** (names such as `normalise`, `Cart` and `bookings()` stand for your own code and generators)

```python
def overlaps_reference(a, b):               # short enough to check by eye
    return any(b.start <= minute < b.end for minute in range(a.start, a.end))

@given(slots, slots)
def test_C1_r__fast_overlap_agrees_with_the_reference(a, b):
    assert overlaps(a, b) == overlaps_reference(a, b)
```
```java
@Property(seed = "20261207")
boolean C1_r__fastOverlapAgreesWithTheReference(@ForAll("slots") Slot a, @ForAll("slots") Slot b) {
    boolean reference = IntStream.range(a.start(), a.end()).anyMatch(minute -> minute >= b.start() && minute < b.end());
    return Slots.overlaps(a, b) == reference;
}
```
