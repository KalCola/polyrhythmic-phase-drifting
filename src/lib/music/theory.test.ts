import test from "node:test";
import assert from "node:assert/strict";
import { asDenominator, locate, sixteenthsPerBar } from "./theory.ts";
import type { Stem } from "./types.ts";

const stem = (patch: Partial<Stem> = {}): Stem => ({
  id: "test",
  instrumentId: "gtr6",
  meterNum: 4,
  meterDen: 4,
  entrance: 1,
  transient: "natural",
  transientAmount: 0.5,
  grain: 0.1,
  octave: 0,
  drift: 0,
  driftMode: "cyclic",
  mute: false,
  solo: false,
  gain: 0.5,
  ...patch,
});

test("time-signature denominator accepts every integer from 2 through 12", () => {
  for (let value = 2; value <= 12; value += 1) assert.equal(asDenominator(value), value);
  assert.equal(asDenominator(1), 2);
  assert.equal(asDenominator(16), 12);
});

test("bar length preserves fractional sixteenth lengths for uncommon denominators", () => {
  assert.equal(sixteenthsPerBar(7, 8), 14);
  assert.equal(sixteenthsPerBar(4, 3), 64 / 3);
  assert.equal(sixteenthsPerBar(11, 12), 44 / 3);
});

test("continuous drift moves within a bar while cyclic drift holds until the bar line", () => {
  const cyclic = locate(stem({ drift: 2, driftMode: "cyclic" }), 8, 4, 1000);
  const continuous = locate(stem({ drift: 2, driftMode: "continuous" }), 8, 4, 1000);
  assert.equal(cyclic.readStep, 4);
  assert.equal(continuous.readStep, 4.5);
});
