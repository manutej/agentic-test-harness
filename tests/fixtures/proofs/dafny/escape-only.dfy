method Max(a: int, b: int) returns (m: int) { m := if a > b then a else b; }
lemma {:only} Other() {}
lemma MaxIsUpper(a: int, b: int) ensures Max(a, b) >= a && Max(a, b) >= b {}
