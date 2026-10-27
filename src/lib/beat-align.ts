import type { PitchFrame } from "./score.ts";

const MIN_HZ = 32;
const MAX_HZ = 2200;

/** Metronome count length. This is the same beat the count-in clicks. */
export function beatMs(bpm: number) {
  const safe = Math.min(240, Math.max(40, Number.isFinite(bpm) ? bpm : 80));
  return 60000 / safe;
}

/**
 * Move the whole take so the first sound is on beat one.
 * Later notes and rests keep their spacing. Silence before the entrance is dropped,
 * so a late start does not leave a pause in front of the line.
 */
export function alignTakeToBeat(frames: PitchFrame[], bpm: number, confidenceMin: number) {
  const beat = beatMs(bpm);
  if (!(beat > 0)) return { frames, shiftMs: 0 };
  const onset = frames.find(
    (frame) => frame.tMs >= 0 && frame.confidence >= confidenceMin && frame.hz >= MIN_HZ && frame.hz <= MAX_HZ,
  );
  if (!onset) return { frames, shiftMs: 0 };
  const shiftMs = onset.tMs;
  if (shiftMs < 0.5) return { frames, shiftMs: 0 };
  return {
    shiftMs,
    frames: frames.flatMap((frame) => {
      const tMs = frame.tMs - shiftMs;
      if (tMs < -1) return [];
      return [{ ...frame, tMs: tMs < 0 ? 0 : tMs }];
    }),
  };
}

export function shiftTimes<T extends { tMs: number }>(items: T[], shiftMs: number): T[] {
  if (!shiftMs) return items;
  return items.map((item) => ({ ...item, tMs: Math.max(0, item.tMs - shiftMs) }));
}
