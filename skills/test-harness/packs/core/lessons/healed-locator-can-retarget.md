# A repaired locator can point at a different element

**Seen as.** The test still passes after a redesign because the repaired locator now clicks a different button with similar text.

**Rule.** A repair may change locators and waits only. Assertions stay byte-identical. The repaired locator must resolve to the same role and accessible name as before, and a person confirms the diff.
