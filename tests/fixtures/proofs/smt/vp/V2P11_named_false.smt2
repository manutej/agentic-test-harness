(declare-const x Int)
(assert (! false :named h))
(assert (not (< (* x x) 0)))
(check-sat)
