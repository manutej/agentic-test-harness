"""Invoice totals, in whole cents. This module existed before it had a single test."""


def total_cents(lines: list[tuple[int, int]], tax_percent: int) -> int:
    """Each line is (quantity, unit price in cents). Tax is rounded half up, once, on the net amount."""
    net = sum(quantity * unit_cents for quantity, unit_cents in lines)
    return net + (net * tax_percent + 50) // 100
