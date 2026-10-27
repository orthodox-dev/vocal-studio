import { nameChord } from "./chords.ts";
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

export type TranscribeGrid = {
  bpm: number;
  meter: Meter;
  /** Voice closes each note on the last sung frame and skips brief dropouts. */
  kind?: "voice" | "instrument";
  /** Comfortable MIDI range. A harmonic an octave away is folded back into it. */
  range?: { low: number; high: number };
};

/**
 * Turn a take into notes on the tempo grid.
 * Beat one is t = 0, the moment the count-in hands the take over.
 * Guitar and piano onsets, octave jumps, and short notes stay in the line.
 * Voice keeps the sung length: a short dropout is not a rest, and a release is not held.
 */
export function transcribeLine(
  frames: PitchFrame[],
  a4: number,
  confidenceMin: number,
  grid: TranscribeGrid,
): TargetNote[] {
  if (grid.kind === "voice") return transcribeVoice(frames, a4, confidenceMin, grid);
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
  return stampChords(notes, frames);
}

const VOICE_BRIDGE_MS = 320;
const VOICE_LEGATO_MS = 260;
const VOICE_PITCH = 0.85;

/** Pull a harmonic back into the singer's range. A pitch already in range stays. */
function foldIntoRange(midi: number, range?: { low: number; high: number }) {
  if (!range) return midi;
  const low = range.low - 7;
  const high = range.high + 7;
  if (midi >= low && midi <= high) return midi;
  const toward = midi > high ? -12 : 12;
  for (const steps of [1, 2]) {
    const candidate = midi + toward * steps;
    if (candidate >= low && candidate <= high) return candidate;
  }
  return midi;
}

function snapStartVoice(t: number, atom: number) {
  const down = Math.floor(t / atom) * atom;
  const up = down + atom;
  if (t - down <= 40) return Math.max(0, down);
  if (up - t <= 40) return up;
  return Math.max(0, down);
}

/** Nearest grid point, and never more than 60ms after the last sung frame. */
function snapEndVoice(t: number, atom: number) {
  const down = Math.floor(t / atom) * atom;
  const up = down + atom;
  const room = Math.min(60, atom * 0.45);
  if (up - t <= room && up - t <= t - down) return up;
  return Math.max(0, down);
}

/**
 * Voice onset and offset.
 * A short dropout stays inside the note. A new word on the same pitch is split later, one note per word.
 * A brief gap before the next pitch is legato, not a rest.
 * A longer silence ends the note at the last sung frame instead of holding through it.
 * Pitch more than an octave outside the voice range folds back when that lands in range.
 */
function transcribeVoice(
  frames: PitchFrame[],
  a4: number,
  confidenceMin: number,
  grid: TranscribeGrid,
): TargetNote[] {
  const quarterMs = quarterMsForTempo(grid.bpm, grid.meter);
  const atom = quarterMs / 4;
  const samples: Sample[] = [];
  for (const frame of frames) {
    if (frame.confidence < confidenceMin || frame.hz < MIN_HZ || frame.hz > MAX_HZ) continue;
    const midi = 69 + 12 * Math.log2(frame.hz / a4);
    if (!Number.isFinite(midi)) continue;
    samples.push({ t: frame.tMs, midi: foldIntoRange(midi, grid.range) });
  }
  if (samples.length < 2) return [];

  const runs: Run[] = [];
  const state: { run: Run | null; pending: Sample[] } = { run: null, pending: [] };
  const close = () => {
    if (state.run && state.run.pitches.length) runs.push(state.run);
    state.run = null;
    state.pending = [];
  };
  const open = (seed: Sample[]) => {
    state.run = { start: seed[0].t, end: seed[seed.length - 1].t, pitches: seed };
    state.pending = [];
  };

  for (const sample of samples) {
    const run = state.run;
    if (!run) {
      open([sample]);
      continue;
    }
    const gap = sample.t - run.end;
    const center = median(run.pitches.slice(-6).map((item) => item.midi));
    const samePitch = Math.abs(sample.midi - center) <= VOICE_PITCH;
    if (gap > VOICE_BRIDGE_MS) {
      close();
      open([sample]);
      continue;
    }
    if (samePitch) {
      run.end = sample.t;
      run.pitches.push(sample);
      state.pending = [];
      continue;
    }
    state.pending.push(sample);
    const pendingSpan = sample.t - state.pending[0].t;
    if (state.pending.length < 2 && pendingSpan < 55) continue;
    const seed = state.pending;
    close();
    open(seed);
  }
  close();

  type Span = { start: number; end: number; midi: number };
  const spans: Span[] = [];
  for (const item of runs) {
    const heard = item.end - item.start;
    if (heard < 70 && item.pitches.length < 3) continue;
    const body = item.pitches.filter((pitch) => pitch.t >= item.start + ATTACK_MS);
    const pool = body.length >= 2 ? body : item.pitches;
    const rawCenter = median(pool.map((pitch) => pitch.midi));
    const midi = Math.round(median(pool.map((pitch) => foldIntoRange(foldOctave(pitch.midi, rawCenter), grid.range))));
    if (midi < 24 || midi > 108) continue;
    spans.push({ start: item.start, end: item.end, midi });
  }
  spans.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Span[] = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (prev && prev.midi === span.midi && span.start >= prev.end && span.start - prev.end < VOICE_BRIDGE_MS) {
      prev.end = span.end;
      continue;
    }
    merged.push({ ...span });
  }

  const notes: TargetNote[] = [];
  let cursor = 0;
  for (let index = 0; index < merged.length; index++) {
    const span = merged[index];
    const next = merged[index + 1];
    let start = snapStartVoice(span.start, atom);
    if (start < cursor) start = cursor;
    const gap = next ? next.start - span.end : Infinity;
    const sungEnd = snapEndVoice(span.end, atom);
    const legato = !!next && gap >= 0 && gap < VOICE_LEGATO_MS;
    let end = sungEnd;
    if (legato && next) {
      const meet = snapStartVoice(next.start, atom);
      if (meet >= start && meet - sungEnd <= atom) end = Math.max(sungEnd, meet);
    }
    if (end < start + atom * 0.5) end = start + Math.max(atom * 0.5, span.end - span.start);
    end = Math.max(end, start);
    if (!legato && end - start < atom * 0.45 && span.end - span.start < atom * 0.45) continue;
    if (start - cursor >= atom) {
      notes.push({ midi: 0, durationMs: Math.round(start - cursor), label: "Rest" });
    } else if (start > cursor && notes.length && notes[notes.length - 1].midi > 0) {
      const previous = notes[notes.length - 1];
      previous.durationMs += Math.round(start - cursor);
    }
    const duration = Math.round(end - start);
    if (duration < atom * 0.45) continue;
    notes.push({
      midi: span.midi,
      durationMs: duration,
      label: midiToName(span.midi),
    });
    cursor = start + duration;
  }
  return stampChords(notes, frames);
}

function stampChords(notes: TargetNote[], frames: PitchFrame[]) {
  let t = 0;
  return notes.map((note) => {
    const start = t;
    const end = t + note.durationMs;
    t = end;
    if (note.midi <= 0) return note;
    const counts = new Map<string, { n: number; tones: number[] }>();
    let voiced = 0;
    for (const frame of frames) {
      if (frame.tMs < start || frame.tMs >= end || !frame.tones || frame.tones.length < 2) continue;
      const named = nameChord(frame.tones);
      if (!named) continue;
      voiced += 1;
      const hit = counts.get(named.symbol) ?? { n: 0, tones: named.tones };
      hit.n += 1;
      hit.tones = named.tones;
      counts.set(named.symbol, hit);
    }
    let best: { symbol: string; n: number; tones: number[] } | null = null;
    for (const [symbol, hit] of counts) {
      if (!best || hit.n > best.n) best = { symbol, ...hit };
    }
    if (!best || best.n < 3 || best.n < voiced * 0.6) return note;
    return { ...note, chord: best.symbol, chordTones: best.tones };
  });
}
