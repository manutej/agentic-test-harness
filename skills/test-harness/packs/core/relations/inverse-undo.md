# Inverse: undo(do(x)) = x

**Claim shape.** For every state s and applicable operation op, `undo(op, apply(op, s)) = s`.

**Use when** the story has a cancel, a refund or a rollback.

**Depth: generated, oracle: relational.** Compare whole states, and compare what the user can observe (a cancelled booking frees the slot for someone else), not only internal fields.
