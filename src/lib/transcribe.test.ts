import assert from "node:assert/strict";
import test from "node:test";
import { midiToHz } from "./music.ts";
import { beatsOf, engrave } from "./notation.ts";
import type { PitchFrame } from "./score.ts";
import { quarterMsForTempo, transcribeLine } from "./transcribe.ts";

const meter = { beats: 4, unit: 4 as const };

function line(
  notes: { midi: number; beats: number; gapBeats?: number }[],
  bpm: number,
  paint?: (frame: PitchFrame, index: number) => PitchFrame,
) {
  const quarter = 60000 / bpm;
  const frames: PitchFrame[] = [];
  let t = 0;
  for (const note of notes) {
    const dur = note.beats * quarter;
    let index = 0;
    for (let dt = 15; dt < dur - 10; dt += 40) {
      const wobble = Math.sin(dt / 70) * 18;
      const hz = midiToHz(note.midi, 440) * 2 ** (wobble / 1200);
      const frame = { tMs: t + dt, hz, confidence: 0.92 };
      frames.push(paint ? paint(frame, index) : frame);
      index += 1;
    }
    t += dur + (note.gapBeats ?? 0) * quarter;
  }
  return frames;
}

test("quarter notes land on the beat with the sung pitches", () => {
  const frames = line(
    [
      { midi: 60, beats: 1 },
      { midi: 62, beats: 1 },
      { midi: 64, beats: 1 },
      { midi: 65, beats: 1 },
    ],
    100,
  );
  const notes = transcribeLine(frames, 440, 0.5, { bpm: 100, meter });
  assert.deepEqual(
    notes.map((note) => note.midi),
    [60, 62, 64, 65],
  );
  for (const note of notes) assert.equal(note.durationMs, 600);
});

test("eighth notes at a quick tempo are kept", () => {
  const frames = line(
    [60, 62, 64, 65, 67, 69, 71, 72].map((midi) => ({ midi, beats: 0.5 })),
    160,
  );
  const notes = transcribeLine(frames, 440, 0.5, { bpm: 160, meter });
  assert.equal(notes.length, 8);
  assert.deepEqual(
    notes.map((note) => note.midi),
    [60, 62, 64, 65, 67, 69, 71, 72],
  );
  const eighth = quarterMsForTempo(160, meter) / 2;
  for (const note of notes) assert.ok(Math.abs(note.durationMs - eighth) <= 1);
});

test("a silent beat becomes a rest, and a late entrance stays a rest", () => {
  const frames = line(
    [
      { midi: 67, beats: 1, gapBeats: 1 },
      { midi: 67, beats: 1 },
    ],
    90,
  );
  const late = frames.map((frame) => ({ ...frame, tMs: frame.tMs + 60000 / 90 }));
  const notes = transcribeLine(late, 440, 0.5, { bpm: 90, meter });
  assert.equal(notes[0].midi, 0);
  assert.equal(notes[0].durationMs, Math.round(60000 / 90));
  assert.equal(notes[1].midi, 67);
  assert.equal(notes[2].midi, 0);
  assert.equal(notes[3].midi, 67);
});

test("a short octave jump does not split the note", () => {
  const frames = line([{ midi: 64, beats: 2 }], 80, (frame, index) =>
    index % 5 === 0 ? { ...frame, hz: frame.hz * 2 } : frame,
  );
  const notes = transcribeLine(frames, 440, 0.5, { bpm: 80, meter });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].midi, 64);
  assert.equal(notes[0].durationMs, 1500);
});

test("guitar and piano melody notes outside a singer's middle are kept", () => {
  const frames = line(
    [
      { midi: 40, beats: 1 },
      { midi: 52, beats: 1 },
      { midi: 76, beats: 1 },
      { midi: 88, beats: 1 },
    ],
    80,
  );
  const notes = transcribeLine(frames, 440, 0.5, { bpm: 80, meter });
  assert.deepEqual(
    notes.map((note) => note.midi),
    [40, 52, 76, 88],
  );
});

test("a held G chord is named on the note", () => {
  const frames = line([{ midi: 55, beats: 2 }], 80, (frame) => ({ ...frame, tones: [55, 59, 62] }));
  const notes = transcribeLine(frames, 440, 0.5, { bpm: 80, meter });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].midi, 55);
  assert.equal(notes[0].chord, "G");
  assert.deepEqual(notes[0].chordTones, [55, 59, 62]);
});

test("a short dropout in a sung note is not a rest, and the hold is not stretched", () => {
  const frames = line([{ midi: 60, beats: 2 }], 80, (frame) =>
    frame.tMs > 700 && frame.tMs < 880 ? { ...frame, confidence: 0 } : frame,
  );
  const notes = transcribeLine(frames, 440, 0.5, {
    bpm: 80,
    meter,
    kind: "voice",
    range: { low: 48, high: 72 },
  });
  assert.equal(notes.some((note) => note.midi === 0), false);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].midi, 60);
  assert.ok(notes[0].durationMs <= 1600, `held ${notes[0].durationMs}`);
  assert.ok(notes[0].durationMs >= 1300, `cut to ${notes[0].durationMs}`);
});

test("a real silent beat stays a rest and the note is not held through it", () => {
  const frames = line(
    [
      { midi: 64, beats: 0.5, gapBeats: 1 },
      { midi: 67, beats: 1 },
    ],
    80,
  );
  const notes = transcribeLine(frames, 440, 0.5, { bpm: 80, meter, kind: "voice" });
  assert.equal(notes[0].midi, 64);
  assert.ok(notes[0].durationMs < 700, `first note held ${notes[0].durationMs}`);
  assert.ok(notes.some((note) => note.midi === 0 && note.durationMs >= 600));
  assert.equal(notes[notes.length - 1].midi, 67);
});

test("legato quarters with a brief gap stay on the beat without a rest", () => {
  const quarter = 600;
  const frames: PitchFrame[] = [];
  [60, 62, 64, 65].forEach((midi, index) => {
    const start = index * quarter + 20;
    for (let t = start; t < start + quarter - 120; t += 40) {
      frames.push({ tMs: t, hz: midiToHz(midi), confidence: 0.9 });
    }
  });
  const notes = transcribeLine(frames, 440, 0.5, { bpm: 100, meter, kind: "voice" });
  assert.deepEqual(
    notes.map((note) => note.midi),
    [60, 62, 64, 65],
  );
  notes.slice(0, 3).forEach((note) => {
    assert.ok(Math.abs(note.durationMs - quarter) <= 80, `${note.midi} is ${note.durationMs}`);
  });
  assert.ok(notes[3].durationMs < quarter, `last note held ${notes[3].durationMs}`);
  assert.ok(notes[3].durationMs > 350, `last note cut to ${notes[3].durationMs}`);
});

test("a harmonic an octave above the voice folds back into range", () => {
  const frames = line([{ midi: 79, beats: 1 }], 90);
  const notes = transcribeLine(frames, 440, 0.5, {
    bpm: 90,
    meter,
    kind: "voice",
    range: { low: 43, high: 67 },
  });
  assert.equal(notes[0].midi, 67);
});

test("written values add up to the performed length", () => {
  const quarter = 500;
  const notes = [
    { midi: 60, durationMs: 625, label: "C4" },
    { midi: 0, durationMs: 250, label: "Rest" },
    { midi: 62, durationMs: 1500, label: "D4" },
  ];
  const glyphs = engrave(notes, quarter, meter).flat();
  const sum = glyphs.reduce((total, glyph) => total + beatsOf(glyph.value), 0);
  assert.equal(sum, (625 + 250 + 1500) / quarter);
  assert.deepEqual(
    glyphs.map((glyph) => glyph.value),
    ["quarter", "16th", "eighth", "half", "16th", "dotted-eighth"],
  );
});
