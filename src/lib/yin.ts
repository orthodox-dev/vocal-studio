/**
 * YIN monophonic pitch detector (de Cheveigné & Kawahara).
 * Web stand-in for a bundled SPICE model: Hz plus a per-frame confidence.
 * No windowing — a Hann window biased low notes by tens of cents.
 */
export type PitchEstimate = { freq: number; confidence: number };

const MIN_FREQ = 32;
const MAX_FREQ = 2100;

export function yinPitch(input: Float32Array, sampleRate: number): PitchEstimate {
  const n = input.length;
  if (n < 64 || sampleRate <= 0) return { freq: 0, confidence: 0 };

  const windowed = new Float32Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += input[i];
  mean /= n;
  let energy = 0;
  for (let i = 0; i < n; i++) {
    const v = input[i] - mean;
    windowed[i] = v;
    energy += v * v;
  }
  const rms = Math.sqrt(energy / n);
  if (rms < 0.004) return { freq: 0, confidence: 0 };

  const half = n >> 1;
  const minTau = Math.max(2, Math.floor(sampleRate / MAX_FREQ));
  const maxTau = Math.min(half - 2, Math.floor(sampleRate / MIN_FREQ));
  if (maxTau <= minTau) return { freq: 0, confidence: 0 };

  const diff = new Float32Array(maxTau + 2);
  for (let tau = minTau; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const d = windowed[i] - windowed[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  const yin = new Float32Array(maxTau + 2);
  yin[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += diff[tau];
    yin[tau] = running === 0 ? 1 : (diff[tau] * tau) / running;
  }

  const threshold = 0.15;
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) {
    if (yin[t] < threshold) {
      while (t + 1 <= maxTau && yin[t + 1] < yin[t]) t++;
      tau = t;
      break;
    }
  }

  if (tau < 0) {
    let best = 1;
    let bestTau = minTau;
    for (let t = minTau; t <= maxTau; t++) {
      if (yin[t] < best) {
        best = yin[t];
        bestTau = t;
      }
    }
    if (best > 0.28) return { freq: 0, confidence: 0 };
    tau = bestTau;
  }

  const cmnd = yin[tau];
  if (cmnd > 0.32) return { freq: 0, confidence: 0 };

  let better = tau;
  if (tau > minTau && tau < maxTau) {
    const s0 = diff[tau - 1];
    const s1 = diff[tau];
    const s2 = diff[tau + 1];
    const denom = 2 * s1 - s2 - s0;
    if (denom !== 0) {
      const delta = (s2 - s0) / (2 * denom);
      if (delta > -1 && delta < 1) better = tau + delta;
    }
  }

  let freq = sampleRate / better;
  if (!Number.isFinite(freq) || freq < MIN_FREQ || freq > MAX_FREQ) {
    return { freq: 0, confidence: 0 };
  }
  freq = preferFundamental(windowed, sampleRate, freq);

  const clarity = 1 - Math.min(1, Math.max(0, cmnd));
  const level = Math.min(1, rms / 0.08);
  const confidence = Math.max(0, Math.min(1, clarity * (0.65 + 0.35 * level)));
  return { freq, confidence };
}

/** Power at one frequency. Same window for every call, so two pitches can be compared. */
function toneEnergy(samples: Float32Array, sampleRate: number, freq: number) {
  if (freq < 20 || freq >= sampleRate / 2) return 0;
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

/**
 * Guitar and piano often lock YIN onto a harmonic. Step down an octave only when
 * that lower pitch actually has energy, so a pure tone stays where it is.
 */
function preferFundamental(samples: Float32Array, sampleRate: number, freq: number) {
  let heard = freq;
  for (let hop = 0; hop < 2; hop++) {
    const lower = heard / 2;
    if (lower < MIN_FREQ) break;
    const hi = toneEnergy(samples, sampleRate, heard);
    const lo = toneEnergy(samples, sampleRate, lower);
    if (hi <= 0 || lo < hi * 0.28) break;
    heard = lower;
  }
  return heard;
}
