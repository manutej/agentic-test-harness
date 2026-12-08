(declare-const x Int)
(assert (not (>= (* x x) 1)))
(check-sat)
