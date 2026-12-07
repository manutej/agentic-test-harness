# Round trip: decode(encode(x)) = x

**Claim shape.** For every valid x, `parse(print(x))` equals x. The reverse direction holds only up to normalisation.

**Use when** there is any pair of inverse operations: JSON, CSV, database mapping, URL encoding, form state.

**Depth: generated, oracle: relational.** Generate x from the domain type, not from strings, so that every case is valid.

**It cannot see** two bugs that cancel (both sides drop the same field). Add one example with a field-by-field expected value.

**Worked example** (names such as `normalise`, `Cart` and `bookings()` stand for your own code and generators)

```python
@given(bookings())                       # generate the domain object, not a string
def test_C5_a__json_round_trip(booking):
    assert Booking.from_json(booking.to_json()) == booking
```
```java
@Property(seed = "20261207")
boolean C5_a__jsonRoundTrip(@ForAll("bookings") Booking booking) throws Exception {
    return Booking.fromJson(booking.toJson()).equals(booking);
}
```
