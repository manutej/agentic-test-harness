(declare-const x Int)
(assert false)
(assert (not (>= (* x x) 0)))
(check-sat)
