import assert from "node:assert/strict";
import test from "node:test";
import { dragDurationMs, PX_PER_DURATION_STEP, snapDurationMs, stepDurationMs } from "./duration-grid.ts";

const quarter = 500;

test("snaps a length to a sixteenth, eighth, quarter, half, or whole", () => {
  assert.equal(snapDurationMs(500, quarter), 500);
  assert.equal(snapDurationMs(125, quarter), 125);
  assert.equal(snapDurationMs(250, quarter), 250);
  assert.equal(snapDurationMs(1000, quarter), 1000);
  assert.equal(snapDurationMs(2000, quarter), 2000);
  assert.equal(snapDurationMs(700, quarter), 500);
  assert.equal(snapDurationMs(1600, quarter), 2000);
});

test("a short sideways drag does not change the length", () => {
  assert.equal(dragDurationMs(500, 20, quarter), 500);
  assert.equal(dragDurationMs(500, -20, quarter), 500);
  assert.equal(dragDurationMs(640, PX_PER_DURATION_STEP - 1, quarter), 640);
});

test("one step walks to the next grid value and stops at the ends", () => {
  assert.equal(dragDurationMs(500, PX_PER_DURATION_STEP, quarter), 1000);
  assert.equal(dragDurationMs(500, -PX_PER_DURATION_STEP, quarter), 250);
  assert.equal(dragDurationMs(500, PX_PER_DURATION_STEP * 2, quarter), 2000);
  assert.equal(dragDurationMs(500, PX_PER_DURATION_STEP * 8, quarter), 2000);
  assert.equal(dragDurationMs(125, -PX_PER_DURATION_STEP, quarter), 125);
  assert.equal(stepDurationMs(500, 1, quarter), 1000);
  assert.equal(stepDurationMs(500, -1, quarter), 250);
  assert.equal(stepDurationMs(2000, 1, quarter), 2000);
});
