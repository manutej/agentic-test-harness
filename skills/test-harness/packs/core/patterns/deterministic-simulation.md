# Deterministic simulation: the whole run replays from a seed

**Claim shape.** Under any schedule of events and faults the simulator can produce, the invariant holds; and the same seed always gives the same run.

**Why it earns a place.** Some bugs appear only under one interleaving or one badly timed fault. A test on real threads and real clocks meets them by luck and cannot meet them again. Put the system in a world where time, ordering, randomness and failures all come from one seed, and a one-in-a-million failure becomes an ordinary failing test with a seed.

**Obligations**

1. service / generated / specified: for any seed, after any generated sequence of operations and faults, the invariant holds. Record the seed.
2. service / example / relational: the same seed run twice gives the same trace (the simulation really is deterministic). With `"calibration": { "min_runs": 2 }` the gate asks for the second run.
3. logic / example / specified: every counterexample a seed ever found, kept as `K<n>`.

**What has to be injectable.** Nothing in the code under test may reach for the real world directly.

| Source of chance | Python | Java |
|---|---|---|
| Time | pass a clock function; never call `time.time()` or `datetime.now()` inside the logic | inject `java.time.Clock`; never call `Instant.now()` without it |
| Randomness | pass a `random.Random(seed)` | pass a `java.util.Random` built from the seed |
| Ordering | a single-threaded scheduler that picks the next task with the seeded generator | an `Executor` you control that runs queued tasks in a seeded order |
| Network, disk | fakes that drop, delay, duplicate and reorder on the simulator's command | the same, behind the interfaces the service already uses |

```python
def run(seed: int, steps: int) -> list[str]:
    rng = random.Random(seed)
    world = World(clock=FakeClock(), rng=rng)          # the only clock and the only dice
    tasks = [client(world, i) for i in range(3)]
    trace = []
    for _ in range(steps):
        task = rng.choice(tasks)                        # the seed decides who runs next
        trace.append(task.step())
        assert no_double_booking(world.schedule)        # the invariant, after every step
    return trace

@given(st.integers(min_value=0, max_value=2**32 - 1))
def test_C1_s__no_double_booking_under_any_schedule(seed):
    assert run(seed, steps=200) == run(seed, steps=200)  # same seed, same run
```

**Start small.** A seeded scheduler and a fake clock around one service catch most ordering bugs. Hosted deterministic-simulation platforms (Antithesis is one) run a whole system this way; record such a run with `harness run --target <id> --seed <seed or run id> -- <the command that starts it>` (a typed-in `record --format exit` does not count by default).

**It cannot see** behaviour of real dependencies your fakes do not model. Keep a few `service` checks against the real thing.
