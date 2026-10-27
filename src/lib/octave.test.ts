import assert from "node:assert/strict";
import test from "node:test";
import { shiftOctave } from "./octave.ts";

const line = [
  { midi: 60, durationMs: 500, label: "C4", lyric: "do" },
  { midi: 0, durationMs: 250, label: "Rest" },
  { midi: 64, durationMs: 500, label: "E4", lyric: "mi", glideToMidi: 67 },
];

test("an empty selection shifts the whole line and leaves rests and words", () => {
  const up = shiftOctave(line, 1);
  assert.equal(up.moved, true);
  assert.equal(up.notes[0].midi, 72);
  assert.equal(up.notes[0].label, "C5");
  assert.equal(up.notes[0].lyric, "do");
  assert.equal(up.notes[1].midi, 0);
  assert.equal(up.notes[2].midi, 76);
  assert.equal(up.notes[2].glideToMidi, 79);
  assert.equal(up.notes[2].lyric, "mi");

  const down = shiftOctave(line, -1, []);
  assert.equal(down.moved, true);
  assert.equal(down.notes[0].midi, 48);
  assert.equal(down.notes[0].label, "C3");
});

test("a selection moves only those notes", () => {
  const shifted = shiftOctave(line, 1, [2]);
  assert.equal(shifted.moved, true);
  assert.equal(shifted.notes[0].midi, 60);
  assert.equal(shifted.notes[2].midi, 76);
  assert.equal(shifted.notes[2].label, "E5");
});

test("a pitch name that is not the note label stays as written", () => {
  const shifted = shiftOctave([{ midi: 60, durationMs: 400, label: "1" }], 1);
  assert.equal(shifted.notes[0].midi, 72);
  assert.equal(shifted.notes[0].label, "1");
});

test("rests alone do not count as a selection to shift", () => {
  const shifted = shiftOctave(line, 1, [1]);
  assert.equal(shifted.moved, false);
  assert.equal(shifted.notes, line);
});

test("a move that would leave C1–C8 changes nothing", () => {
  const high = [{ midi: 100, durationMs: 500, label: "E7" }, { midi: 60, durationMs: 500, label: "C4" }];
  const up = shiftOctave(high, 1);
  assert.equal(up.moved, false);
  assert.equal(up.notes, high);

  const low = [{ midi: 30, durationMs: 500, label: "F#1", glideToMidi: 36 }];
  const down = shiftOctave(low, -1);
  assert.equal(down.moved, false);
  assert.equal(down.notes[0].midi, 30);
  assert.equal(down.notes[0].glideToMidi, 36);
});
