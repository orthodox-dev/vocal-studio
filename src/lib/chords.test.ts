import assert from "node:assert/strict";
import test from "node:test";
import { barOfNote, guitarFrets, lineHarmony, nameChord, pianoVoicing, suggestChord } from "./chords.ts";
import type { TargetNote } from "./music.ts";

const meter = { beats: 4, unit: 4 as const };

test("a G major grip is named G, and a piano A minor grip is Am", () => {
  const g = nameChord([55, 59, 62]);
  assert.equal(g?.symbol, "G");
  const am = nameChord([57, 60, 64]);
  assert.equal(am?.symbol, "Am");
  const seventh = nameChord([55, 59, 62, 65]);
  assert.equal(seventh?.symbol, "G7");
  assert.equal(nameChord([67]), null);
});

test("a sung bar of C E G suggests C, and one pitch suggests a major triad on that pitch", () => {
  assert.equal(suggestChord([60, 64, 67], 0)?.symbol, "C");
  assert.equal(suggestChord([64], 4)?.symbol, "E");
  const keys = pianoVoicing(7, [0, 4, 7]);
  assert.deepEqual(keys, [67, 71, 74]);
});

test("guitar G uses the open grip", () => {
  assert.deepEqual(guitarFrets(7, [0, 4, 7]), [3, 2, 0, 0, 0, 3]);
  assert.deepEqual(guitarFrets(0, [0, 4, 7]), [-1, 3, 2, 0, 1, 0]);
  assert.deepEqual(guitarFrets(9, [0, 3, 7]), [-1, 0, 2, 2, 1, 0]);
});

test("a played chord names the bar, and a melody bar is only a suggestion", () => {
  const quarter = 500;
  const notes: TargetNote[] = [
    { midi: 55, durationMs: 2000, label: "G3", chord: "G", chordTones: [55, 59, 62] },
    { midi: 60, durationMs: 500, label: "C4" },
    { midi: 64, durationMs: 500, label: "E4" },
    { midi: 67, durationMs: 500, label: "G4" },
    { midi: 64, durationMs: 500, label: "E4" },
  ];
  const bars = lineHarmony(notes, quarter, meter);
  assert.equal(bars.length, 2);
  assert.equal(bars[0].symbol, "G");
  assert.equal(bars[0].heard, true);
  assert.equal(bars[1].symbol, "C");
  assert.equal(bars[1].heard, false);
  assert.equal(barOfNote(bars, 0), 0);
  assert.equal(barOfNote(bars, 2), 1);
});
