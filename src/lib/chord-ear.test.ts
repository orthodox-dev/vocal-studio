import assert from "node:assert/strict";
import test from "node:test";
import { hearChord } from "./chord-ear.ts";
import { nameChord } from "./chords.ts";
import { midiToHz } from "./music.ts";

function mix(midis: number[], rate: number, length: number, amp = 0.2) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let sample = 0;
    for (const midi of midis) {
      sample += amp * Math.sin((2 * Math.PI * midiToHz(midi) * i) / rate);
    }
    out[i] = sample;
  }
  return out;
}

function rich(midi: number, rate: number, length: number) {
  const freq = midiToHz(midi);
  const partials = [
    { ratio: 1, amp: 0.22 },
    { ratio: 2, amp: 0.7 },
    { ratio: 3, amp: 0.28 },
    { ratio: 4, amp: 0.12 },
    { ratio: 5, amp: 0.08 },
  ];
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let sample = 0;
    for (const partial of partials) {
      sample += partial.amp * Math.sin((2 * Math.PI * freq * partial.ratio * i) / rate);
    }
    out[i] = sample;
  }
  return out;
}

test("a guitar G chord and a piano C chord are named, and a single note is not", () => {
  const rate = 44100;
  const g = hearChord(mix([55, 59, 62], rate, 4096), rate);
  assert.equal(nameChord(g)?.symbol, "G", `heard ${g.join(",")}`);
  const c = hearChord(mix([60, 64, 67], rate, 4096), rate);
  assert.equal(nameChord(c)?.symbol, "C", `heard ${c.join(",")}`);
  const one = hearChord(rich(55, rate, 4096), rate);
  assert.equal(nameChord(one), null, `a single G was heard as ${one.join(",")}`);
});
