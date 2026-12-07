# The user can finish the story

**Claim.** A user in the story's role can complete it through the interface.

**Obligations**

1. product / example / specified: one check per Given / When / Then line. Assertions are the Then lines, copied from the contract.
2. product / generated / implicit (optional): crawl every page reachable from the story; none errors, each has a title and labelled controls.
3. product / policy / judged: a person walks the story once per release and records a judgement.

**Rules for the author.** Locate by role and accessible name. Never assert on text you first read from the page. A repaired locator must still point at the element with the same role and name.
