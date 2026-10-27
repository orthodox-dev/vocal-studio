import assert from "node:assert/strict";
import test from "node:test";
import { dropLeadingRests, eraseWhere, insertEvent, nextNotePitch } from "./line-edit.ts";
test("beat one drops only the pauses in front of the line", () => {
  const next = dropLeadingRests([
    { midi: 0, durationMs: 500, label: "Rest" },
    { midi: 0, durationMs: 500, label: "Rest" },
    { midi: 60, durationMs: 500, label: "C4", lyric: "do" },
    { midi: 0, durationMs: 500, label: "Rest" },
    { midi: 64, durationMs: 500, label: "E4" },
  ]);
  assert.deepEqual(
    next.map((note) => note.midi),
    [60, 0, 64],
  );
  assert.equal(next[0].lyric, "do");
  assert.equal(dropLeadingRests(line), line);
});

const line = [
  { midi: 60, durationMs: 500, label: "C4", lyric: "do" },
  { midi: 0, durationMs: 500, label: "Rest" },
  { midi: 64, durationMs: 500, label: "E4", lyric: "mi" },
];

test("add note and add pause land after the selection, or at the end", () => {
  const note = insertEvent(line, [0], { midi: 62, durationMs: 500, label: "D4" });
  assert.equal(note.index, 1);
  assert.equal(note.notes[1].midi, 62);
  assert.equal(note.notes[0].lyric, "do");

  const pause = insertEvent(line, [], { midi: 0, durationMs: 500, label: "Rest" });
  assert.equal(pause.index, 3);
  assert.equal(pause.notes[3].midi, 0);
  assert.equal(line.length, 3);
});

test("erase note removes pitched notes and leaves pauses", () => {
  const next = eraseWhere(line, [0, 1], "note");
  assert.equal(next.length, 2);
  assert.equal(next[0].midi, 0);
  assert.equal(next[1].midi, 64);
  assert.equal(eraseWhere(line, [1], "note"), line);
});

test("erase pause removes rests and closes the gap", () => {
  const next = eraseWhere(line, [1], "pause");
  assert.deepEqual(
    next.map((note) => note.midi),
    [60, 64],
  );
  assert.equal(next[0].lyric, "do");
  assert.equal(eraseWhere(line, [0], "pause"), line);
});

test("a new note copies the selected pitch, then the last pitch", () => {
  assert.equal(nextNotePitch(line, [2], 48), 64);
  assert.equal(nextNotePitch(line, [1], 48), 64);
  assert.equal(nextNotePitch([], [], 48), 48);
});
