# No double allocation

**Claim.** No two confirmed allocations of the same resource overlap.

**Obligations that make it believable**

1. logic / example / specified: one overlapping request is refused.
2. logic / generated / relational: `core/symmetry` on the overlap test.
3. logic / generated / specified: `core/invariant-after-any-sequence`.
4. service / generated / specified: two concurrent requests for the same resource, exactly one succeeds.
5. product / example / specified: the second user sees a clear refusal, not an error page.
6. logic / proven (optional): for all schedules built by the reserve operation, no pair overlaps. State whether the proof is about the code or a model.

**Kept case to expect.** Touching intervals (one ends where the next starts) treated as overlapping: the `<=` bug.
