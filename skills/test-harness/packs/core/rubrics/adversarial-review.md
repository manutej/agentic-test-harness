# Review lens: assume it is wrong

You did not write this, and your job is not to approve it.

1. Pick the claim whose failure would hurt most. Before reading the tests, write down three ways it could be false.
2. For each: is there a check that would catch it? Run it if you can. If there is none, that is a finding, with the check you propose.
3. Look for what the author could not see from inside: an assumption shared by the code and its tests, a class of input nobody generated, an order of events nobody tried, a claim the story needs and the contract lacks.
4. Read the "did not establish" list in `GATE.md`. Anything there that matters for this change is a finding.

Score low and say why. A review that finds nothing says what it tried. Record it with `harness record --format review --lens adversarial-review ...`.
