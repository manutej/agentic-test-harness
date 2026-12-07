# From a user story to browser and API checks

## The story is the oracle

A product-scope check is worth what its expected results are worth. They come from the acceptance lines a person
signed, not from what the page showed when the test was written.

```
Given a room with a booking from 9:00 to 10:00,
when I ask for 9:30 to 10:30,
then I am refused and told the slot is taken.
```

One acceptance line becomes one check. Its assertions are the *then* part, word for word.

| Part | Becomes |
|---|---|
| Given | setup through the API or a fixture, not through the UI |
| When | the user's actions, through the UI |
| Then | assertions on what the user can perceive: text, state, navigation |

## Writing the check (Selenium or Playwright, Java or Python)

1. Locate by role and accessible name first, then by label, then by a test id. Not by CSS position or generated
   class names.
2. Wait for a condition, never for a duration.
3. Each check creates what it needs and can run alone, in any order.
4. Name it for its obligation: `test_C1_e__second_member_sees_a_clear_refusal`, `C1_e__secondMemberSeesAClearRefusal`.
5. Keep page objects thin. An assertion hidden inside a page object is an assertion nobody reviews.

With Playwright for Python (`page` and `expect` come from pytest-playwright; `booked_room` is your own fixture
that creates the Given through the API). Selenium versions in Python and Java are in `04-python.md` and `05-java.md`.

```python
def test_C1_e__second_member_sees_a_clear_refusal(page, booked_room):
    page.goto(f"/rooms/{booked_room.id}")
    page.get_by_label("Start").fill("09:30")
    page.get_by_label("End").fill("10:30")
    page.get_by_role("button", name="Reserve").click()
    expect(page.get_by_role("alert")).to_contain_text("already booked")
```

## When the page changes and a locator breaks

A broken locator is a fault in the test (bin `test-bug`, see `03-roles.md`) only if the user-visible behaviour is
unchanged.

1. The repair touches locators and waits. Assertions stay byte-identical.
2. The repaired locator must resolve to an element with the same role and accessible name as before.
3. The repair is a diff a person reads. "Self-healing" that silently retargets a different button keeps the test
   green and stops testing the story (`core/healed-locator-can-retarget`).
4. If the behaviour did change, it is not a repair. It is a contract change, and the signature says so.

## Exploration

An agent driving the application freely finds things scripts do not. Treat what it finds as *candidates*:

1. A crash, a dead end, an unlabelled control: add a candidate claim, with the steps.
2. A person promotes it to an active claim (this voids the signature, which is the point) or declines it.
3. Do not let exploration write assertions from what it observed.

A generated product-scope check with an `implicit` oracle is a fair use of crawling: every page reachable from
the story loads without an error, has a title, and has labelled controls.

## Service scope: "do all the correct form fields load?"

This is a claim about the API, checked without a browser.

```json
{
  "id": "C3",
  "statement": "GET /rooms/{id}/booking-form returns the fields start, end and purpose, each with type, required flag and limits as listed in the story.",
  "obligations": [
    { "id": "C3.a", "scope": "service", "depth": "example",   "oracle": "specified", "uses": "core/form-fields-served" },
    { "id": "C3.b", "scope": "service", "depth": "example",   "oracle": "recorded",  "approved_by": "Ana Souza", "uses": "core/form-fields-served" },
    { "id": "C3.c", "scope": "service", "depth": "generated", "oracle": "implicit",  "uses": "core/form-fields-served" }
  ]
}
```

1. `C3.a`: the response contains each field the contract lists, with the listed type.
2. `C3.b`: the schema equals the last approved schema. A change is a diff for a person, not a failure to silence.
3. `C3.c`: any schema-valid request gets an answer that is not a 5xx.

Then the matching product claim: the form renders those fields and submits them. When `C3` passes and the product
claim fails, the bug is in the front end; the reverse points at the API. That is why they are separate.

## Other service checks worth a claim

1. Creating twice creates once (`core/idempotent-create`).
2. Invalid input gets a 4xx with a field-level message, never a 5xx (`core/rejects-invalid-input`).
3. A caller without the role is refused by every protected route (`core/authz-deny-by-default`, `hard_stop`).
4. What is written can be read back unchanged (`core/round-trip`).

## Accessibility

An automated scan is an `implicit` oracle and finds only part of what matters. Pair it with a `policy` obligation:
a named person completes the story with the keyboard and a screen reader (`core/accessible-form`).
