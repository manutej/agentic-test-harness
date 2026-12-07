# Generating intervals and schedules

Build valid values directly instead of filtering invalid ones away.

```python
starts = st.integers(min_value=0, max_value=24 * 60 - 1)
slots = starts.flatmap(lambda s: st.integers(min_value=s + 1, max_value=24 * 60).map(lambda e: Slot(s, e)))
```
```java
@Provide Arbitrary<Slot> slots() {
    return Arbitraries.integers().between(0, 1439)
        .flatMap(s -> Arbitraries.integers().between(s + 1, 1440).map(e -> new Slot(s, e)));
}
```

Include the edges on purpose: zero-length gaps (touching slots), the first and last minute of the day.
