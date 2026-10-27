import { midiToName, type TargetNote } from "./music.ts";
import type { Meter } from "./notation.ts";
import type { PitchFrame } from "./score.ts";

const MIN_HZ = 32;
const MAX_HZ = 2200;
const ATTACK_MS = 45;
const HOP_MS = 30;

export function quarterMsForTempo(bpm: number, meter: Meter) {
  const safe = Math.min(240, Math.max(30, bpm || 80));
  const beatMs = 60000 / safe;
  return beatMs * (4 / meter.unit);
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

type Sample = { t: number; midi: number };

type Run = { start: number; end: number; pitches: Sample[] };

function foldOctave(midi: number, center: number) {
  let next = midi;
  for (let hop = 0; hop < 2; hop++) {
    if (next - center > 10.4) next -= 12;
    else if (center - next > 10.4) next += 12;
    else break;
  }
  return next;
}

/**
 * Turn a take into notes on the tempo grid.
 * Beat one is t = 0, the moment the count-in hands the take over.
 * Guitar and piano onsets, octave jumps, and short notes stay in the line.
 */
export function transcribeLine(
  frames: PitchFrame[],
  a4: number,
  confidenceMin: number,
  grid: { bpm: number; meter: Meter },
): TargetNote[] {
  const quarterMs = quarterMsForTempo(grid.bpm, grid.meter);
  const atom = quarterMs / 4;
  const samples: Sample[] = [];
  for (const frame of frames) {
    if (frame.confidence < confidenceMin || frame.hz < MIN_HZ || frame.hz > MAX_HZ) continue;
    const midi = 69 + 12 * Math.log2(frame.hz / a4);
    if (!Number.isFinite(midi)) continue;
    samples.push({ t: frame.tMs, midi });
  }
  if (samples.length < 2) return [];

  const runs: Run[] = [];
  let run: Run | null = null;
  let drift: Sample[] = [];

  const close = () => {
    if (run && run.pitches.length) runs.push(run);
    run = null;
    drift = [];
  };

  for (const sample of samples) {
    if (!run) {
      run = { start: sample.t, end: sample.t, pitches: [sample] };
      continue;
    }
    const gap = sample.t - run.end;
    const center = median(run.pitches.slice(-8).map((item) => item.midi));
    const samePitch = Math.abs(sample.midi - center) <= 0.8;
    if (gap <= atom * 1.2 && samePitch) {
      run.end = sample.t;
      run.pitches.push({ t: sample.t, midi: sample.midi });
      drift = [];
      continue;
    }
    if (gap > atom * 1.2) {
      close();
      run = { start: sample.t, end: sample.t, pitches: [sample] };
      continue;
    }
    drift.push(sample);
    const driftCenter = median(drift.map((item) => item.midi));
    const stable = drift.every((item) => Math.abs(foldOctave(item.midi, driftCenter) - driftCenter) <= 0.8);
    const held = sample.t - drift[0].t;
    if (!stable || held < Math.min(80, atom * 0.45)) continue;
    const next = drift.map((item) => ({ t: item.t, midi: foldOctave(item.midi, driftCenter) }));
    const start = drift[0].t;
    close();
    run = { start, end: sample.t, pitches: next };
  }
  close();

  const snap = (t: number) => Math.max(0, Math.round(t / atom) * atom);
  type Span = { start: number; end: number; midi: number };
  const spans: Span[] = [];
  for (const item of runs) {
    const heard = item.end - item.start;
    if (heard < atom * 0.35 && item.pitches.length < 2) continue;
    const body = item.pitches.filter((pitch) => pitch.t >= item.start + ATTACK_MS);
    const pool = body.length >= 2 ? body : item.pitches;
    const rawCenter = median(pool.map((pitch) => pitch.midi));
    const midi = Math.round(median(pool.map((pitch) => foldOctave(pitch.midi, rawCenter))));
    if (midi < 24 || midi > 108) continue;
    const start = snap(Math.max(0, item.start - HOP_MS));
    let end = snap(item.end + 20);
    if (end <= start) end = start + atom;
    spans.push({ start, end, midi });
  }
  spans.sort((a, b) => a.start - b.start || a.end - b.end);

  const placed: Span[] = [];
  for (const span of spans) {
    const prev = placed[placed.length - 1];
    if (!prev) {
      placed.push({ ...span });
      continue;
    }
    if (span.start < prev.end) {
      if (span.midi === prev.midi) {
        prev.end = Math.max(prev.end, span.end);
        continue;
      }
      prev.end = Math.max(prev.start, span.start);
      if (prev.end - prev.start < atom) placed.pop();
    }
    const last = placed[placed.length - 1];
    if (last && last.midi === span.midi && span.start <= last.end) {
      last.end = Math.max(last.end, span.end);
      continue;
    }
    placed.push({ ...span });
  }

  const notes: TargetNote[] = [];
  let cursor = 0;
  for (const span of placed) {
    const start = span.start <= cursor ? cursor : span.start;
    if (start - cursor >= atom) {
      notes.push({ midi: 0, durationMs: Math.round(start - cursor), label: "Rest" });
    }
    const duration = span.end - start;
    if (duration < atom * 0.5) continue;
    notes.push({
      midi: span.midi,
      durationMs: Math.round(duration),
      label: midiToName(span.midi),
    });
    cursor = start + Math.round(duration);
  }
  return notes;
}
