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

```java
@Property(seed = "20261207")
void C1_c__noSequenceOfReservationsEndsDoubleBooked(@ForAll List<@From("slots") Slot> requests) {
    List<Slot> schedule = List.of();
    for (Slot r : requests) {
        try { schedule = Slots.reserve(schedule, r); } catch (DoubleBookingException refused) { /* a refusal is a correct outcome */ }
    }
    for (int i = 0; i < schedule.size(); i++)
        for (int j = i + 1; j < schedule.size(); j++)
            assertFalse(Slots.overlaps(schedule.get(i), schedule.get(j)));
}
```

`@From("slots")` names a `@Provide` method: jqwik has no built-in generator for your own types.

**Generator health.** Record the seed. If most generated sequences are refused at the first step, the property is barely exercised: widen the generator before trusting the pass.
