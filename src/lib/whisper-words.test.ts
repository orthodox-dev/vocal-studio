import assert from "node:assert/strict";
import test from "node:test";
import { resampleTo16k, tidyLyric, tokensToWords, wordsFromSegments } from "./whisper-words.ts";

test("keeps Arabic and Spanish letters and drops the whisper space", () => {
  assert.equal(tidyLyric(" مرحبا"), "مرحبا");
  assert.equal(tidyLyric(" canción."), "canción");
});

test("drops special tokens and keeps timed words", () => {
  const words = tokensToWords([
    { text: "<|en|>", fromMs: 0 },
    { text: " hello", fromMs: 400 },
    { text: "[_BEG_]", fromMs: 10 },
    { text: " سلام", fromMs: 900 },
  ]);
  assert.deepEqual(words, [
    { word: "hello", tMs: 400 },
    { word: "سلام", tMs: 900 },
  ]);
});

test("uses the segment text when tokens are only special markers", () => {
  const words = wordsFromSegments([
    { text: "hello there", fromMs: 0, toMs: 1000, tokens: [{ text: "<|en|>", fromMs: 0 }] },
  ]);
  assert.deepEqual(words, [
    { word: "hello", tMs: 0 },
    { word: "there", tMs: 500 },
  ]);
});

test("resamples 48 kHz down to 16 kHz", () => {
  const input = new Float32Array(48);
  input[0] = 1;
  const out = resampleTo16k(input, 48000);
  assert.equal(out.length, 16);
  assert.ok(out[0] > 0.5);
});
