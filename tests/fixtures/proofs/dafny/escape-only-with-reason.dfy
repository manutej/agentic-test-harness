function Max(a: int, b: int): int { if a > b then a else b }
lemma {:only "focus"} Other() {}
lemma MaxIsUpper(a: int, b: int) ensures Max(a, b) >= a && Max(a, b) >= b {}
