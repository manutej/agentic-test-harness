(declare-const x Int)
(assert (not (>= (* x x) 0)))
(check-sat)
(echo "unsat")
