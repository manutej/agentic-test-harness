# The layers: one grid, two rails

A team usually meets testing as a list: unit, integration, UI, regression, property-based, formal. The list mixes
two different questions, which is why people argue about where a test "belongs". Separate them and each test has
exactly one place.

1. **Where is the claim checked?** That is the *scope*.
2. **How strong is the evidence?** That is the *depth*.

Regression is neither. It is a rule that applies everywhere: *what failed once is kept and rerun*. So is the
question "can these tests fail at all?" Those two are the *rails*.

## Scope: where

| Scope | What runs | A pass means | It cannot see | Java | Python |
|---|---|---|---|---|---|
| `static` | Nothing. | The source obeys the rule everywhere the checker looked. | Anything that only shows when the code runs. | `javac -Xlint`, Error Prone, SpotBugs, ArchUnit | mypy, pyright, ruff, bandit |
| `logic` | One function or module, in-process, milliseconds. | This unit behaves as claimed in isolation. | How units talk to each other, real data, the network. | JUnit 5, AssertJ, jqwik | pytest, Hypothesis |
| `service` | One deployable with its real collaborators: database, queue, API. | The service honours its contract for these calls and keeps its data consistent. | What the user sees and does. | REST Assured, Testcontainers, Spring Boot Test, Pact | pytest + httpx/requests, Schemathesis, testcontainers |
| `product` | The whole system through the user interface, from a user story. | A user can finish this story, in this browser, this time. | Paths nobody scripted. Slow; timing makes it flaky. | Selenium, Playwright for Java | Selenium, Playwright for Python |

"Backend testing: do all the correct form fields load?" is a `service` claim: *the API serves every field the form
needs, with the right type*. Whether the user can then fill the form is a `product` claim. They fail for different
reasons, so they are different obligations of the same story.

## Depth: how strongly

| Depth | Evidence | A pass means | It cannot see |
|---|---|---|---|
| `hole` | None. A reason, an owner, an expiry date, signed. | Nothing. The gap is visible and fails the gate when it expires. | Everything. |
| `policy` | A named person's recorded judgement. | That person looked and agreed. | Whatever they did not look at. |
| `example` | One input, one expected result. | This case works. | Every input nobody wrote down. |
| `generated` | A rule checked on many generated inputs; the seed is recorded so the run can be replayed. | No sampled input broke the rule; a failure is shrunk to the smallest case. | Inputs the generator never produced; rules nobody stated. |
| `proven` | A checker verified the rule for all inputs of a named subject, within stated bounds. | Proven for that code or model, against that statement. | A wrong or weakened statement; everything outside the model. |

The depths are ordered by how much of the input space they cover, not by how good they are. A claim about the
network cannot be `proven`; a claim about an interval rule should not stop at `example`.

Property-based, metamorphic and fuzz testing are all `generated`. They differ in the *oracle*.

A generated check is only worth its seed. If the same seed can give a different run, because the code reads the
real clock, real randomness or real thread timing, a failure cannot be replayed and a pass means less than it
says. *Deterministic simulation* takes this to its end: the whole system runs in a simulated world driven by one
seed (`core/deterministic-simulation`).

## Oracle: where the expected answer comes from

| Oracle | The expected result is | Risk |
|---|---|---|
| `specified` | Written in the signed contract. | The promise itself is wrong. |
| `recorded` | An approved past output: golden file, snapshot, baseline screenshot. | It detects change, not correctness. Needs `approved_by`. |
| `relational` | Not a value. Two runs must relate in a stated way (metamorphic). | Bugs that keep the relation intact. |
| `reference` | What another implementation or model returns (differential). | Both share the misunderstanding. |
| `implicit` | "Does not crash, hang or leak." | Wrong answers delivered politely. |
| `judged` | A person's judgement. | Depends on the person. Needs `approved_by`: who judges. |

The oracle says where the expected answer comes from. The gate reads it in one way only: `recorded` and `judged`
need a person's name in `approved_by`. The others describe the check for its reader; the gate does not enforce them.
A judgement made again at every revision is depth `policy`, not an oracle.

## The two rails

1. **Kept (regression).** A confirmed failure becomes a kept case, `K1`, `K2`, ... It records the title, the
   obligation it came from and the failing ledger record. Every later gate needs a passing result for every kept
   case at the current revision. A kept case can be retired with a reason and a name; it is never deleted.
2. **Calibration.** Two questions about the tests themselves.
   1. *Fail-first:* did the new check fail on the code before the change? A check that passes on the old code does
      not test the change.
   2. *Mutation:* when a small bug is planted, does some check fail? Only a mutant killed by a failing assertion
      counts. Timeouts and mutants no test reaches count against the score.
   3. *Determinism:* does the check give the same answer twice on the same code? The same test passing and failing
      is a flake on record. `calibration.min_runs` can require two agreeing runs of service and product checks.

Without calibration a green gate says "nothing failed". With it, a green gate says "nothing failed, and these
tests are able to fail". The gate prints `UNCALIBRATED` when the first is all it has.

## Quality: what kind of promise

Every claim carries a `quality` tag: `functional` (default), `performance`, `security`, `accessibility`,
`compatibility`, `resilience`. It does not change how the gate decides. `harness map` prints it beside each claim
and lists the kinds of promise that have no claim at all, so "nobody has claimed anything about accessibility"
is visible.

## How the classic names map

| You hear | Here it is |
|---|---|
| Unit test | `logic` / `example` |
| Property-based test | any scope / `generated` / `specified` or `relational` |
| Metamorphic test | any scope / `generated` / `relational` |
| Fuzzing | any scope / `generated` / `implicit` |
| Integration, API, contract, backend test | `service` / `example` or `generated` |
| Snapshot, golden, visual regression | any scope / `example` / `recorded` |
| UI, UX, end-to-end, Selenium test | `product` / `example` |
| Exploratory testing, design review | any scope / `policy` |
| Formal verification, model checking | usually `logic` / `proven`, with `subject: code` or `model` |
| Regression test | the **kept** rail |
| Mutation testing | the **calibration** rail |
| Smoke test | a small set of `product` / `example` checks, usually `implicit` |
| Load, security, accessibility test | a claim with that `quality`, at whatever scope and depth fit |

## Reading the map

`harness map` lays the obligations on the grid and lists what is worth a second look:

1. Claims held only by examples.
2. Claims never checked through the product.
3. Signed holes and their dates.
4. Candidate claims waiting for a person.

An empty cell is not a failure. It is a decision someone should be able to explain.
