import assert from "node:assert/strict";
import test from "node:test";
import { alignTakeToBeat } from "./beat-align.ts";
import { midiToHz } from "./music.ts";
import type { PitchFrame } from "./score.ts";
import { transcribeLine } from "./transcribe.ts";

const meter = { beats: 4, unit: 4 as const };

function tone(midi: number, start: number, dur: number): PitchFrame[] {
  const frames: PitchFrame[] = [];
  for (let t = start; t < start + dur - 20; t += 40) {
    frames.push({ tMs: t, hz: midiToHz(midi), confidence: 0.92 });
  }
  return frames;
}

test("a late entrance on a later count moves the whole line to beat one", () => {
  const late = [...tone(60, 220, 600), ...tone(62, 820, 600)];
  const aligned = alignTakeToBeat(late, 100, 0.5);
  assert.ok(Math.abs(aligned.shiftMs - 220) < 1);
  assert.equal(aligned.frames[0].tMs, 0);
  const notes = transcribeLine(aligned.frames, 440, 0.5, { bpm: 100, meter });
  assert.deepEqual(
    notes.map((note) => note.midi),
    [60, 62],
  );
  assert.equal(notes[0].durationMs, 600);

  const onThree = alignTakeToBeat(tone(67, 1200 + 200, 600), 100, 0.5);
  assert.ok(Math.abs(onThree.shiftMs - 1400) < 1);
  const rested = transcribeLine(onThree.frames, 440, 0.5, { bpm: 100, meter });
  assert.equal(rested[0].midi, 67);
  assert.equal(
    rested.some((note) => note.midi === 0),
    false,
  );
});

test("a rest after the entrance stays when the line snaps to beat one", () => {
  const frames = [...tone(60, 1400, 500), ...tone(62, 1400 + 500 + 600, 500)];
  const aligned = alignTakeToBeat(frames, 100, 0.5);
  assert.ok(Math.abs(aligned.shiftMs - 1400) < 1);
  const notes = transcribeLine(aligned.frames, 440, 0.5, { bpm: 100, meter });
  assert.equal(notes[0].midi, 60);
  assert.ok(notes.some((note) => note.midi === 0));
  assert.equal(notes[notes.length - 1].midi, 62);
});

test("an entrance already on beat one does not move", () => {
  const frames = tone(60, 0, 600);
  const aligned = alignTakeToBeat(frames, 100, 0.5);
  assert.equal(aligned.shiftMs, 0);
  assert.equal(aligned.frames, frames);
});
