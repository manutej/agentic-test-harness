# Idempotence: doing it twice equals doing it once

**Claim shape.** `f(f(x)) = f(x)`, or for a service: the same request sent twice leaves one effect.

**Use when** clients retry, messages can be delivered twice, or the function normalises its input.

**Depth: generated, oracle: relational.** At service scope send any valid payload twice and compare the stored state with the state after one call.

**Watch for** generated ids and timestamps in the response: compare the effect (rows, balance), not the raw body.
