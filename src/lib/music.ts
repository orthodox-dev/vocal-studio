export type TargetNote = {
  midi: number;
  glideToMidi?: number;
  durationMs: number;
  label: string;
  lyric?: string;
  /** swell: crescendo then decrescendo. staccato: a short attack. */
  shape?: "swell" | "staccato";
  /** Chord symbol heard while this note sounded, such as G or Am. */
  chord?: string;
  /** MIDI notes of that chord, low to high. */
  chordTones?: number[];
};

const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;

export function midiToHz(midi: number, a4 = 440) {
  return a4 * 2 ** ((midi - 69) / 12);
}

export function hzToMidi(hz: number, a4 = 440) {
  return 69 + 12 * Math.log2(hz / a4);
}

export function midiToName(midi: number) {
  const n = ((Math.round(midi) % 12) + 12) % 12;
  const oct = Math.floor(Math.round(midi) / 12) - 1;
  return `${NAMES[n]}${oct}`;
}

export function centsBetween(hz: number, targetHz: number) {
  return 1200 * Math.log2(hz / targetHz);
}

/** Cents of a frequency above A4 (concert pitch), as the scoring spec describes. */
export function centsFromA(hz: number, a4 = 440) {
  return 1200 * Math.log2(hz / a4);
}

export function describeHz(hz: number, a4 = 440) {
  const midiFloat = hzToMidi(hz, a4);
  const midi = Math.round(midiFloat);
  return {
    midi,
    name: midiToName(midi),
    cents: (midiFloat - midi) * 100,
  };
}

export function formatCents(cents: number) {
  const r = Math.round(cents);
  if (Math.abs(r) < 4) return "in tune";
  const sign = r > 0 ? "+" : "−";
  return `${sign}${Math.abs(r)} cents`;
}

export function coachPhrase(cents: number | null, voiced: boolean) {
  if (!voiced || cents == null || Number.isNaN(cents)) return "Listening";
  const a = Math.abs(cents);
  if (a <= 12) return "Locked in";
  if (a <= 30) return cents > 0 ? "A shade high" : "A shade low";
  if (a <= 50) return cents > 0 ? "High — ease off" : "Low — lift it";
  return cents > 0 ? "Sharp of the target" : "Flat of the target";
}

export function totalDuration(notes: TargetNote[]) {
  return notes.reduce((sum, n) => sum + n.durationMs, 0);
}

export function targetAt(notes: TargetNote[], tMs: number, a4 = 440) {
  let t = 0;
  for (let index = 0; index < notes.length; index++) {
    const note = notes[index];
    const end = t + note.durationMs;
    if (tMs < end) {
      if (note.midi <= 0) return { hz: 0, index, label: note.label, midi: 0 };
      const startHz = midiToHz(note.midi, a4);
      if (note.glideToMidi && note.glideToMidi > 0) {
        const p = note.durationMs === 0 ? 0 : (tMs - t) / note.durationMs;
        const endHz = midiToHz(note.glideToMidi, a4);
        const hz = Math.exp(Math.log(startHz) + (Math.log(endHz) - Math.log(startHz)) * p);
        return { hz, index, label: note.label, midi: note.midi };
      }
      return { hz: startHz, index, label: note.label, midi: note.midi };
    }
    t = end;
  }
  return null;
}

export function noteBounds(notes: TargetNote[]) {
  const midis = notes.flatMap((n) => [n.midi, n.glideToMidi ?? 0]).filter((m) => m > 0);
  if (!midis.length) return null;
  return { low: Math.min(...midis), high: Math.max(...midis) };
}

export function spanLabel(notes: TargetNote[]) {
  const bounds = noteBounds(notes);
  if (!bounds) return "—";
  if (bounds.low === bounds.high) return midiToName(bounds.low);
  return `${midiToName(bounds.low)}–${midiToName(bounds.high)}`;
}

export function formatClock(ms: number) {
  const s = Math.max(0, ms) / 1000;
  return `${s.toFixed(1)}s`;
}

export function todayKey(date = new Date()) {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

export function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}
