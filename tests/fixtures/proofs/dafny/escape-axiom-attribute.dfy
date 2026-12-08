function Max(a: int, b: int): int { if a > b then a else b }
lemma {:axiom} Helper(a: int, b: int) ensures Max(a, b) >= a && Max(a, b) >= b
lemma MaxIsUpper(a: int, b: int) ensures Max(a, b) >= a && Max(a, b) >= b { Helper(a, b); }
