import assert from "node:assert/strict";
import test from "node:test";
import { countInSchedule } from "./count-in.ts";

test("4/4 at 60 bpm counts one bar and starts the take on the next beat one", () => {
  const { clicks, recordAt, beatSec } = countInSchedule(4, 60, 10);
  assert.equal(beatSec, 1);
  assert.deepEqual(clicks, [10, 11, 12, 13]);
  assert.equal(recordAt, 14);
});

test("6/8 counts six beat-unit clicks before beat one", () => {
  const { clicks, recordAt } = countInSchedule(6, 120, 0);
  assert.equal(clicks.length, 6);
  assert.deepEqual(clicks, [0, 0.5, 1, 1.5, 2, 2.5]);
  assert.equal(recordAt, 3);
});

test("3/4 at 90 bpm leaves a full beat between the last click and the downbeat", () => {
  const { clicks, recordAt, beatSec } = countInSchedule(3, 90, 5);
  assert.equal(beatSec, 60 / 90);
  assert.equal(clicks.length, 3);
  assert.ok(Math.abs(recordAt - clicks[2] - beatSec) < 1e-9);
});
