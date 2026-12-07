"""Checks for the booking story. Each test name cites the obligation it holds: test_<Claim>_<suffix>__<what>.

Run:  pytest --junitxml=report.xml --hypothesis-seed=20261207
"""
import pytest
from hypothesis import given
from hypothesis import strategies as st

from booking.slots import DoubleBooking, Slot, overlaps, reserve

# Build valid slots directly (core/intervals): filtering invalid ones away is slow and skews what gets generated.
starts = st.integers(min_value=0, max_value=24 * 60 - 1)
slots = starts.flatmap(lambda s: st.integers(min_value=s + 1, max_value=24 * 60).map(lambda e: Slot(s, e)))


def test_C1_a__an_overlapping_slot_is_rejected():
    booked = reserve([], Slot(540, 600))  # 9:00-10:00
    with pytest.raises(DoubleBooking):
        reserve(booked, Slot(570, 630))  # 9:30-10:30


@given(slots, slots)
def test_C1_b__overlap_is_symmetric(a, b):
    assert overlaps(a, b) == overlaps(b, a)


@given(st.lists(slots, max_size=12))
def test_C1_c__no_sequence_of_reservations_ends_double_booked(requests):
    schedule: list[Slot] = []
    for r in requests:
        try:
            schedule = reserve(schedule, r)
        except DoubleBooking:
            pass
    assert not any(overlaps(a, b) for i, a in enumerate(schedule) for b in schedule[i + 1:])


@pytest.mark.parametrize("bad", [Slot(600, 540), Slot(600, 600)], ids=["ends-before", "ends-when"])
def test_C2_a__a_slot_that_ends_before_or_when_it_starts_is_refused(bad):
    with pytest.raises(ValueError):
        reserve([], bad)


def test_K1__back_to_back_slots_are_not_a_double_booking():
    booked = reserve([], Slot(540, 600))
    assert reserve(booked, Slot(600, 660)) == [Slot(540, 600), Slot(600, 660)]
