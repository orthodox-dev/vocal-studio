import assert from "node:assert/strict";
import test from "node:test";
import { applyLyrics, slideLyricWord, splitNotesAtWords } from "./lyrics.ts";

test("puts recognized words under successive notes when timestamps collapse", () => {
  const notes = [
    { midi: 60, durationMs: 500, label: "C" },
    { midi: 62, durationMs: 500, label: "D" },
    { midi: 64, durationMs: 500, label: "E" },
  ];
  const placed = applyLyrics(notes, [
    { word: "do", tMs: 10 },
    { word: "re", tMs: 20 },
    { word: "mi", tMs: 30 },
  ]);
  assert.deepEqual(
    placed.map((note) => note.lyric),
    ["do", "re", "mi"],
  );
});

test("joy to the world is four notes on one pitch, each as long as that word", () => {
  const notes = [{ midi: 72, durationMs: 2400, label: "C" }];
  const split = splitNotesAtWords(
    notes,
    [
      { word: "joy", tMs: 40 },
      { word: "to", tMs: 640 },
      { word: "the", tMs: 1240 },
      { word: "world", tMs: 1840 },
    ],
    150,
  );
  assert.deepEqual(
    split.map((note) => note.lyric),
    ["joy", "to", "the", "world"],
  );
  assert.deepEqual(
    split.map((note) => note.durationMs),
    [600, 600, 600, 600],
  );
  assert.equal(
    split.reduce((sum, note) => sum + note.durationMs, 0),
    2400,
  );
});

test("a word held longer keeps that longer note", () => {
  const split = splitNotesAtWords(
    [{ midi: 72, durationMs: 2100, label: "C" }],
    [
      { word: "joy", tMs: 30 },
      { word: "to", tMs: 630 },
      { word: "the", tMs: 1230 },
      { word: "world", tMs: 1530 },
    ],
    150,
  );
  assert.deepEqual(
    split.map((note) => [note.lyric, note.durationMs]),
    [
      ["joy", 600],
      ["to", 600],
      ["the", 300],
      ["world", 600],
    ],
  );
});

test("a pitch change still keeps its own note when each pitch has one word", () => {
  const split = splitNotesAtWords(
    [
      { midi: 72, durationMs: 600, label: "C" },
      { midi: 71, durationMs: 600, label: "B" },
    ],
    [
      { word: "joy", tMs: 40 },
      { word: "to", tMs: 640 },
    ],
    150,
  );
  assert.deepEqual(
    split.map((note) => [note.midi, note.lyric, note.durationMs]),
    [
      [72, "joy", 600],
      [71, "to", 600],
    ],
  );
});

test("slides one word onto another note and leaves the rest of the line", () => {
  const notes = [
    { midi: 60, durationMs: 500, label: "C", lyric: "do re" },
    { midi: 62, durationMs: 500, label: "D", lyric: "mi" },
    { midi: 0, durationMs: 500, label: "rest" },
  ];
  const moved = slideLyricWord(notes, 0, 1, 1);
  assert.equal(moved[0].lyric, "do");
  assert.equal(moved[1].lyric, "mi re");
  assert.equal(moved[0].durationMs, 500);
  assert.equal(moved[2].durationMs, 500);
  assert.equal(slideLyricWord(notes, 0, 0, 2), notes);
  assert.equal(slideLyricWord(notes, 0, 0, 0), notes);
});
