# Idempotence: doing it twice equals doing it once

**Claim shape.** `f(f(x)) = f(x)`, or for a service: the same request sent twice leaves one effect.

**Use when** clients retry, messages can be delivered twice, or the function normalises its input.

**Depth: generated, oracle: relational.** At service scope send any valid payload twice and compare the stored state with the state after one call.

**Watch for** generated ids and timestamps in the response: compare the effect (rows, balance), not the raw body.

**Worked example** (names such as `normalise`, `Cart` and `bookings()` stand for your own code and generators)

```python
@given(st.text())
def test_C4_a__normalising_twice_changes_nothing(raw):
    once = normalise(raw)
    assert normalise(once) == once
```
```java
@Property(seed = "20261207")
boolean C4_a__normalisingTwiceChangesNothing(@ForAll String raw) {
    String once = Names.normalise(raw);
    return Names.normalise(once).equals(once);
}
```
