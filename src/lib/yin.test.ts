import assert from "node:assert/strict";
import test from "node:test";
import { yinPitch } from "./yin.ts";

function tone(freq: number, sampleRate: number, length: number, partials: { ratio: number; amp: number }[]) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let sample = 0;
    for (const partial of partials) {
      sample += partial.amp * Math.sin((2 * Math.PI * freq * partial.ratio * i) / sampleRate);
    }
    out[i] = sample;
  }
  return out;
}

test("a pure tone is the fundamental, from a low piano note up to a high guitar note", () => {
  const rate = 44100;
  const cases = [
    { freq: 32.7, length: 4096 },
    { freq: 82.41, length: 2048 },
    { freq: 440, length: 2048 },
    { freq: 1760, length: 2048 },
  ];
  for (const item of cases) {
    const heard = yinPitch(tone(item.freq, rate, item.length, [{ ratio: 1, amp: 0.2 }]), rate);
    assert.ok(heard.confidence > 0.4, `${item.freq} Hz was silent`);
    assert.ok(Math.abs(heard.freq - item.freq) < item.freq * 0.015, `${item.freq} heard as ${heard.freq}`);
  }
});

test("a weak fundamental under a strong harmonic is still the sounding pitch", () => {
  const rate = 44100;
  const heard = yinPitch(
    tone(196, rate, 4096, [
      { ratio: 1, amp: 0.22 },
      { ratio: 2, amp: 0.7 },
      { ratio: 3, amp: 0.28 },
    ]),
    rate,
  );
  assert.ok(Math.abs(heard.freq - 196) < 8, `heard ${heard.freq}`);
});

test("a pure tone an octave higher is not pulled down", () => {
  const rate = 44100;
  const heard = yinPitch(tone(392, rate, 4096, [{ ratio: 1, amp: 0.25 }]), rate);
  assert.ok(Math.abs(heard.freq - 392) < 8, `heard ${heard.freq}`);
});
