# Invariant after any sequence of operations

**Claim shape.** Start from an empty state, apply any sequence of operations (accepting refusals), and the invariant still holds.

**Use when** the promise is about state: no double booking, balance never negative, stock never below zero, no orphan rows.

**Depth: generated, oracle: specified** (the invariant is the claim itself).

```python
@given(st.lists(slots, max_size=12))
def test_C1_c__no_sequence_of_reservations_ends_double_booked(requests):
    schedule = []
    for r in requests:
        try: schedule = reserve(schedule, r)
        except DoubleBooking: pass
    assert not any(overlaps(a, b) for i, a in enumerate(schedule) for b in schedule[i + 1:])
```

In jqwik use `@ForAll List<Slot>` the same way, or its stateful `ActionChain` for richer models.

**Generator health.** Record the seed. If most generated sequences are refused at the first step, the property is barely exercised: widen the generator before trusting the pass.
