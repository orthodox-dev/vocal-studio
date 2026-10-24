/** Duration ladder for a sideways drag: sixteenth, eighth, quarter, half, whole. */
export const DURATION_GRID = [0.25, 0.5, 1, 2, 4] as const;

/** Pixels of horizontal travel for one step on the ladder. */
export const PX_PER_DURATION_STEP = 64;

export function gridIndexForBeats(beats: number) {
  let best = 0;
  let err = Infinity;
  DURATION_GRID.forEach((value, index) => {
    const delta = Math.abs(beats - value);
    if (delta < err) {
      err = delta;
      best = index;
    }
  });
  return best;
}

function quarterOf(quarterMs: number) {
  return Math.max(80, quarterMs);
}

export function snapDurationMs(durationMs: number, quarterMs: number) {
  const quarter = quarterOf(quarterMs);
  return Math.round(DURATION_GRID[gridIndexForBeats(durationMs / quarter)] * quarter);
}

/** One full step changes the length to the next grid value. A shorter drag keeps the original length. */
export function dragDurationMs(originMs: number, dx: number, quarterMs: number) {
  const steps = Math.trunc(dx / PX_PER_DURATION_STEP);
  if (steps === 0) return Math.round(originMs);
  const quarter = quarterOf(quarterMs);
  const index = gridIndexForBeats(originMs / quarter) + steps;
  const clamped = Math.max(0, Math.min(DURATION_GRID.length - 1, index));
  return Math.round(DURATION_GRID[clamped] * quarter);
}

export function stepDurationMs(originMs: number, direction: -1 | 1, quarterMs: number) {
  const quarter = quarterOf(quarterMs);
  const index = Math.max(
    0,
    Math.min(DURATION_GRID.length - 1, gridIndexForBeats(originMs / quarter) + direction),
  );
  return Math.round(DURATION_GRID[index] * quarter);
}
