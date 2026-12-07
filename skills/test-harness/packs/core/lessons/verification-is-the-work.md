# Writing code is cheap now; verifying it is the work

**Seen as.** A change arrives in minutes, looks finished, and nobody can say what it was checked against.

**Rule.** Nothing is done until there is evidence for a stated claim, recorded against the exact code, that someone else could replay. More generated code needs more checking, not less, and the checking has to be cheap enough to run on every change. That is what the gate is for. The specialist knowledge (which relation, which generator, how to state the proof) goes into packs once, so the next person does not have to be a specialist.

The idea, and the phrase for the opposite, are Geoffrey Huntley's: "engineer away the slop" (2026), https://ghuntley.com/slop/
