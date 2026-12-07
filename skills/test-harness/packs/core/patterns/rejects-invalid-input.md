# Invalid input is refused, visibly

**Claim.** A request outside the stated domain is refused and the caller is told why.

**Obligations**

1. logic / example / specified: one refusal per rule.
2. logic / generated / specified: for any input violating a rule, the function refuses.
3. service / example / specified: the API answers 4xx with a field-level message, never 5xx.
4. product / example / specified: the form shows the message next to the field and keeps what the user typed.

**Common gap.** Client and server validate differently. Add a generated check that both accept and refuse the same inputs.
