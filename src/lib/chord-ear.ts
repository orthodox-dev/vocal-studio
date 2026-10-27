/**
 * Pitches sounding at the same time.
 * A single note's harmonics are folded back into that note.
 * Extra fundamentals, such as the B and D of a G chord, stay.
 */

const PARTIALS = [0, 12, 19, 24, 28, 31];
const WEIGHTS = [1, 0.55, 0.4, 0.28, 0.2, 0.14];
const MIN_MIDI = 36;
const MAX_MIDI = 88;

function goertzel(samples: Float32Array, sampleRate: number, freq: number) {
  const omega = (2 * Math.PI * freq) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < samples.length; i++) {
    s0 = samples[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return power > 0 ? power : 0;
}

function scoreAt(energy: Float64Array, midi: number) {
  let score = 0;
  for (let i = 0; i < PARTIALS.length; i++) {
    const at = midi + PARTIALS[i];
    if (at >= 0 && at < energy.length) score += WEIGHTS[i] * energy[at];
  }
  return score;
}

/** MIDI notes of a chord, low to high. A pure tone comes back as one note. */
export function hearChord(samples: Float32Array, sampleRate: number): number[] {
  if (samples.length < 512 || sampleRate < 8000) return [];
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= samples.length;
  const centered = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) centered[i] = samples[i] - mean;

  const energy = new Float64Array(128);
  for (let midi = 28; midi <= 120; midi++) {
    const freq = 440 * 2 ** ((midi - 69) / 12);
    if (freq < 30 || freq >= sampleRate * 0.45) continue;
    energy[midi] = goertzel(centered, sampleRate, freq);
  }
  const work = energy.slice();
  const found: number[] = [];
  let origin = 0;
  for (let pass = 0; pass < 6; pass++) {
    let best = 0;
    const scores = new Float64Array(128);
    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi++) {
      if (work[midi] < work[midi - 1] || work[midi] <= work[midi + 1]) continue;
      let peakPartial = work[midi];
      for (const offset of PARTIALS) {
        const at = midi + offset;
        if (at > 0 && at < work.length && work[at] > peakPartial) peakPartial = work[at];
      }
      // A low ghost of a higher chord borrows its harmonics. The fundamental has to be real.
      if (work[midi] < peakPartial * 0.22) continue;
      const score = scoreAt(work, midi);
      scores[midi] = score;
      if (score > best) best = score;
    }
    if (!(best > 0)) break;
    if (pass === 0) origin = best;
    else if (best < origin * 0.32) break;
    let pick = -1;
    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi++) {
      if (scores[midi] >= best * 0.55) {
        pick = midi;
        break;
      }
    }
    if (pick < 0 || found.includes(pick)) break;
    found.push(pick);
    for (const offset of PARTIALS) {
      const at = pick + offset;
      if (at < 0 || at >= work.length) continue;
      work[at] *= 0.05;
      if (at - 1 >= 0) work[at - 1] *= 0.4;
      if (at + 1 < work.length) work[at + 1] *= 0.4;
    }
  }
  return found.sort((a, b) => a - b);
}
