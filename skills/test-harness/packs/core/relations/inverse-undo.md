# Inverse: undo(do(x)) = x

**Claim shape.** For every state s and applicable operation op, `undo(op, apply(op, s)) = s`.

**Use when** the story has a cancel, a refund or a rollback.

**Depth: generated, oracle: relational.** Compare whole states, and compare what the user can observe (a cancelled booking frees the slot for someone else), not only internal fields.

**Worked example** (names such as `normalise`, `Cart` and `bookings()` stand for your own code and generators)

```python
@given(schedules(), slots)
def test_C8_a__cancel_undoes_reserve(schedule, slot):
    try:
        after = reserve(schedule, slot)
    except DoubleBooking:
        return                              # nothing was done, so there is nothing to undo
    assert cancel(after, slot) == schedule
```
```java
@Property(seed = "20261207")
boolean C8_a__cancelUndoesReserve(@ForAll("schedules") List<Slot> schedule, @ForAll("slots") Slot slot) {
    List<Slot> after;
    try { after = Slots.reserve(schedule, slot); } catch (DoubleBookingException refused) { return true; }
    return Slots.cancel(after, slot).equals(schedule);
}
```
