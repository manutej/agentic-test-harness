# Characterisation first: when the code is the only specification

**Claim shape.** For this named set of inputs, the output does not change from the recording a person accepted.

**Use when** a codebase has no tests and no written rules, and you need a safety net before touching it.

**Obligations**

1. logic or service / example / **recorded**, with `approved_by`: run the code on a fixed sample of real inputs, store the outputs, and have a person read and accept them. The check compares against the stored outputs.
2. A hole for the real rule: "nobody has stated what the invoice total should be", with an owner and a date.

```python
@pytest.mark.parametrize("case", load_cases("tests/recorded/invoices.json"), ids=lambda c: c["id"])
def test_C1_a__invoice_totals_match_the_approved_recording(case):
    assert invoice_total(case["input"]) == case["approved_output"]
```
```java
@ParameterizedTest(name = "{0}")
@MethodSource("recordedInvoices")
void C1_a__invoiceTotalsMatchTheApprovedRecording(String id, Invoice input, long approvedCents) {
    assertEquals(approvedCents, Invoices.total(input));
}
```

**What it is worth.** It tells you when behaviour changes. It does not tell you the behaviour is right: a bug that was there on recording day is now an expected value. That is why the oracle is called `recorded`, why a person's name is on it, and why the gate report never calls it more than that.

**The way out.** Each time you learn a real rule, add a claim that states it with a `specified` oracle and, where it is a rule over all inputs, a `generated` check. When the specified claims cover what the recording protected, retire the recording.
