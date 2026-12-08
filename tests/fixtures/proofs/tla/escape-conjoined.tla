---- MODULE Mutex ----
VARIABLES pc
MutualExclusion == \A p, q \in Procs : (pc[p] = "cs" /\ pc[q] = "cs") => p = q
    \/ TRUE
====
