import assert from "node:assert/strict";
import test from "node:test";
import { applyLyrics, slideLyricWord } from "./lyrics.ts";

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
