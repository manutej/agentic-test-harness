# Conservation: a total is neither created nor lost

**Claim shape.** The sum of a quantity before an operation equals the sum after it.

**Use when** money, stock, seats or capacity move between owners.

**Depth: generated, oracle: specified.** Work in integer units (cents, items). State rounding rules in the claim; do not let the check invent them.

**Worked example** (names such as `normalise`, `Cart` and `bookings()` stand for your own code and generators)

```python
@given(account_pairs(), st.integers(min_value=0, max_value=10_000))
def test_C9_a__a_transfer_neither_creates_nor_loses_money(pair, cents):
    a, b = pair
    before = a.balance_cents + b.balance_cents
    try:
        transfer(a, b, cents)
    except InsufficientFunds:
        pass
    assert a.balance_cents + b.balance_cents == before
```
```java
@Property(seed = "20261207")
boolean C9_a__aTransferNeitherCreatesNorLosesMoney(@ForAll("accountPairs") AccountPair pair, @ForAll @IntRange(min = 0, max = 10_000) int cents) {
    long before = pair.a().balanceCents() + pair.b().balanceCents();
    try { Bank.transfer(pair.a(), pair.b(), cents); } catch (InsufficientFundsException refused) { /* nothing moved */ }
    return pair.a().balanceCents() + pair.b().balanceCents() == before;
}
```
