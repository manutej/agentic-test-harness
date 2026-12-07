"""Slots and reservations. Times are minutes since midnight; a slot is half-open: [start, end)."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Slot:
    start: int
    end: int


class DoubleBooking(Exception):
    """Raised when a new slot overlaps one that is already reserved."""


def overlaps(a: Slot, b: Slot) -> bool:
    """Two half-open slots overlap when each starts before the other ends."""
    return a.start < b.end and b.start < a.end


def reserve(existing: list[Slot], new: Slot) -> list[Slot]:
    """Return the schedule with `new` added, or refuse."""
    if new.end <= new.start:
        raise ValueError("a slot must end after it starts")
    if any(overlaps(s, new) for s in existing):
        raise DoubleBooking(f"{new} overlaps an existing booking")
    return [*existing, new]
