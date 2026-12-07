"""The first two checks this module ever had. Their names cite the obligations they hold."""
from hypothesis import given
from hypothesis import strategies as st

from invoices.totals import total_cents

lines = st.lists(st.tuples(st.integers(min_value=1, max_value=50), st.integers(min_value=1, max_value=100_000)), max_size=8)


def test_C1_a__two_lines_at_19_percent_total_as_in_the_story():
    # 2 x 10.00 + 1 x 5.00 = 25.00 net; 19% of 25.00 = 4.75; the story says 29.75
    assert total_cents([(2, 1000), (1, 500)], 19) == 2975


@given(lines, lines)
def test_C1_b__adding_lines_never_lowers_the_total(first, more):
    assert total_cents(first + more, 19) >= total_cents(first, 19)
