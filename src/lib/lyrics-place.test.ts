import assert from "node:assert/strict";
import test from "node:test";
import { applyLyrics } from "./lyrics.ts";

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
