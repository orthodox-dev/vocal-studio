import type { TargetNote } from "./music.ts";
import { barQuarters, type Meter } from "./notation.ts";

const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;

type Template = { intervals: number[]; suffix: string; rank: number };

const TEMPLATES: Template[] = [
  { intervals: [0, 4, 7], suffix: "", rank: 0 },
  { intervals: [0, 3, 7], suffix: "m", rank: 1 },
  { intervals: [0, 3, 6], suffix: "dim", rank: 2 },
  { intervals: [0, 4, 8], suffix: "aug", rank: 3 },
  { intervals: [0, 5, 7], suffix: "sus4", rank: 4 },
  { intervals: [0, 2, 7], suffix: "sus2", rank: 5 },
  { intervals: [0, 7], suffix: "5", rank: 6 },
  { intervals: [0, 4, 7, 11], suffix: "maj7", rank: 7 },
  { intervals: [0, 4, 7, 10], suffix: "7", rank: 8 },
  { intervals: [0, 3, 7, 10], suffix: "m7", rank: 9 },
  { intervals: [0, 3, 6, 10], suffix: "m7♭5", rank: 10 },
  { intervals: [0, 3, 6, 9], suffix: "dim7", rank: 11 },
  { intervals: [0, 4, 7, 9], suffix: "6", rank: 12 },
  { intervals: [0, 3, 7, 9], suffix: "m6", rank: 13 },
];

export type NamedChord = {
  symbol: string;
  rootPc: number;
  intervals: number[];
  tones: number[];
  bassPc: number;
};

function pcOf(midi: number) {
  return ((midi % 12) + 12) % 12;
}

function sameSteps(a: readonly number[], b: readonly number[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Name a set of sounding MIDI notes. A G major grip is G. One pitch is not a chord. */
export function nameChord(midis: readonly number[]): NamedChord | null {
  const tones = [...new Set(midis.filter((midi) => midi > 0))].sort((a, b) => a - b);
  const pcs = [...new Set(tones.map(pcOf))].sort((a, b) => a - b);
  if (pcs.length < 2) return null;
  const bassPc = pcOf(tones[0]);
  let best: { score: number; rootPc: number; template: Template } | null = null;
  for (const rootPc of pcs) {
    const rel = pcs.map((pc) => (pc - rootPc + 12) % 12).sort((a, b) => a - b);
    for (const template of TEMPLATES) {
      if (!sameSteps(rel, template.intervals)) continue;
      const score = template.rank + (rootPc === bassPc ? 0 : 20);
      if (!best || score < best.score) best = { score, rootPc, template };
    }
  }
  if (!best) return null;
  return {
    symbol: `${NAMES[best.rootPc]}${best.template.suffix}`,
    rootPc: best.rootPc,
    intervals: best.template.intervals,
    tones,
    bassPc,
  };
}

/** Suggest a chord that contains every pitch in the bar. Simpler shapes win. */
export function suggestChord(midis: readonly number[], hintPc: number | null): NamedChord | null {
  const tones = [...new Set(midis.filter((midi) => midi > 0))].sort((a, b) => a - b);
  const pcs = [...new Set(tones.map(pcOf))];
  if (!pcs.length) return null;
  const exact = nameChord(tones);
  if (exact && pcs.length >= 3) return exact;
  const hint = hintPc == null ? pcs[0] : pcOf(hintPc);
  let best: { score: number; rootPc: number; template: Template } | null = null;
  for (const rootPc of pcs) {
    for (const template of TEMPLATES) {
      if (template.suffix === "5") continue;
      const rel = new Set(template.intervals);
      if (pcs.some((pc) => !rel.has((pc - rootPc + 12) % 12))) continue;
      const missing = template.intervals.length - pcs.length;
      const score = missing * 10 + template.rank + (rootPc === hint ? 0 : 5);
      if (!best || score < best.score) best = { score, rootPc, template };
    }
  }
  if (!best) return null;
  const rootMidi = tones.find((midi) => pcOf(midi) === best.rootPc) ?? tones[0];
  return {
    symbol: `${NAMES[best.rootPc]}${best.template.suffix}`,
    rootPc: best.rootPc,
    intervals: best.template.intervals,
    tones: best.template.intervals.map((step) => rootMidi + step),
    bassPc: pcOf(tones[0]),
  };
}

/** Close voicing starting near C4, so the keyboard can light the chord. */
export function pianoVoicing(rootPc: number, intervals: readonly number[], low = 60) {
  const root = low + ((rootPc - pcOf(low) + 12) % 12);
  return intervals.map((step) => root + step);
}

const OPEN_PC = [4, 9, 2, 7, 11, 4];

type Grip = { rootString: number; rootFret: number; frets: number[] };

const GRIPS: Grip[] = [
  { rootString: 0, rootFret: 0, frets: [0, 2, 2, 1, 0, 0] },
  { rootString: 1, rootFret: 0, frets: [-1, 0, 2, 2, 2, 0] },
  { rootString: 0, rootFret: 0, frets: [0, 2, 2, 0, 0, 0] },
  { rootString: 1, rootFret: 0, frets: [-1, 0, 2, 2, 1, 0] },
  { rootString: 0, rootFret: 0, frets: [0, 2, 0, 1, 0, 0] },
  { rootString: 1, rootFret: 0, frets: [-1, 0, 2, 0, 2, 0] },
  { rootString: 0, rootFret: 0, frets: [0, 2, 0, 0, 0, 0] },
  { rootString: 1, rootFret: 0, frets: [-1, 0, 2, 0, 1, 0] },
  { rootString: 0, rootFret: 0, frets: [0, 2, 1, 1, 0, 0] },
  { rootString: 0, rootFret: 0, frets: [0, 2, 2, 2, 0, 0] },
  { rootString: 1, rootFret: 0, frets: [-1, 0, 2, 2, 0, 0] },
  { rootString: 3, rootFret: 0, frets: [-1, -1, 0, 2, 3, 2] },
  { rootString: 3, rootFret: 0, frets: [-1, -1, 0, 2, 3, 1] },
  { rootString: 2, rootFret: 0, frets: [-1, -1, 0, 1, 3, 1] },
  { rootString: 0, rootFret: 0, frets: [0, 2, 2, -1, -1, -1] },
];

const FIXED: number[][] = [
  [3, 2, 0, 0, 0, 3],
  [3, 2, 0, 0, 0, 1],
  [-1, 3, 2, 0, 1, 0],
  [-1, 3, 2, 3, 1, 0],
  [-1, -1, 0, 2, 3, 2],
  [-1, -1, 0, 2, 1, 2],
  [-1, -1, 0, 2, 3, 1],
  [0, 2, 2, 1, 0, 0],
  [0, 2, 2, 0, 0, 0],
  [-1, 0, 2, 2, 2, 0],
  [-1, 0, 2, 2, 1, 0],
  [-1, 0, 2, 0, 2, 0],
];

function sounding(frets: readonly number[]) {
  const set = new Set<number>();
  frets.forEach((fret, index) => {
    if (fret >= 0) set.add((OPEN_PC[index] + fret) % 12);
  });
  return [...set].sort((a, b) => a - b);
}

function wanted(rootPc: number, intervals: readonly number[]) {
  return intervals.map((step) => (rootPc + step) % 12).sort((a, b) => a - b);
}

function fits(frets: readonly number[], rootPc: number, intervals: readonly number[]) {
  if (frets.some((fret) => fret > 12)) return false;
  const heard = sounding(frets);
  const need = wanted(rootPc, intervals);
  if (!heard.includes(rootPc) || heard.length !== need.length) return false;
  return heard.every((pc, index) => pc === need[index]);
}

function shiftGrip(grip: Grip, rootPc: number) {
  const offset = (rootPc - OPEN_PC[grip.rootString] - grip.rootFret + 12) % 12;
  return grip.frets.map((fret) => (fret < 0 ? -1 : fret + offset));
}

/** Six strings, low E to high e. -1 is muted. Prefers the lowest familiar grip. */
export function guitarFrets(rootPc: number, intervals: readonly number[]) {
  const candidates: number[][] = [...FIXED.filter((frets) => fits(frets, rootPc, intervals))];
  for (const grip of GRIPS) {
    const frets = shiftGrip(grip, rootPc);
    if (fits(frets, rootPc, intervals)) candidates.push(frets);
  }
  if (!candidates.length) return [-1, -1, -1, -1, -1, -1];
  candidates.sort((a, b) => {
    const high = Math.max(...a.filter((fret) => fret >= 0)) - Math.max(...b.filter((fret) => fret >= 0));
    if (high) return high;
    const muted = a.filter((fret) => fret < 0).length - b.filter((fret) => fret < 0).length;
    return muted;
  });
  return candidates[0];
}

export type BarHarmony = {
  index: number;
  symbol: string | null;
  rootPc: number | null;
  intervals: number[];
  tones: number[];
  heard: boolean;
  noteIndexes: number[];
};

const ATOM = 0.25;

function emptyBar(index: number): BarHarmony {
  return { index, symbol: null, rootPc: null, intervals: [], tones: [], heard: false, noteIndexes: [] };
}

type Chunk = { note: TargetNote; atoms: number; index: number };

function harmonyForBar(chunks: Chunk[], index: number): BarHarmony {
  const noteIndexes = [...new Set(chunks.map((chunk) => chunk.index))];
  const explicit = new Map<string, { atoms: number; note: TargetNote }>();
  for (const chunk of chunks) {
    if (!chunk.note.chord || chunk.note.midi <= 0) continue;
    const hit = explicit.get(chunk.note.chord) ?? { atoms: 0, note: chunk.note };
    hit.atoms += chunk.atoms;
    explicit.set(chunk.note.chord, hit);
  }
  let heard: { atoms: number; note: TargetNote } | null = null;
  for (const hit of explicit.values()) {
    if (!heard || hit.atoms > heard.atoms) heard = hit;
  }
  if (heard?.note.chord) {
    const named = nameChord(heard.note.chordTones ?? []) ?? suggestChord(heard.note.chordTones ?? [heard.note.midi], pcOf(heard.note.midi));
    const rootPc = named?.rootPc ?? pcOf(heard.note.midi);
    const intervals = named?.intervals ?? [0, 4, 7];
    return {
      index,
      symbol: heard.note.chord,
      rootPc,
      intervals,
      tones: heard.note.chordTones?.length ? heard.note.chordTones : pianoVoicing(rootPc, intervals),
      heard: true,
      noteIndexes,
    };
  }
  let hint: number | null = null;
  const midis: number[] = [];
  for (const chunk of chunks) {
    if (chunk.note.midi <= 0) continue;
    if (hint == null) hint = pcOf(chunk.note.midi);
    midis.push(chunk.note.midi);
  }
  if (!midis.length) return { ...emptyBar(index), noteIndexes };
  const named = suggestChord(midis, hint);
  if (!named) return { ...emptyBar(index), noteIndexes };
  return {
    index,
    symbol: named.symbol,
    rootPc: named.rootPc,
    intervals: named.intervals,
    tones: pianoVoicing(named.rootPc, named.intervals),
    heard: false,
    noteIndexes,
  };
}

/** One chord per bar, using a played chord when the take has one. */
export function lineHarmony(notes: readonly TargetNote[], quarterMs: number, meter: Meter): BarHarmony[] {
  const q = Math.max(80, quarterMs);
  const size = Math.max(1, Math.round(barQuarters(meter) / ATOM));
  const bars: BarHarmony[] = [];
  let chunks: Chunk[] = [];
  let room = size;
  const flush = () => {
    bars.push(harmonyForBar(chunks, bars.length));
    chunks = [];
    room = size;
  };
  notes.forEach((note, index) => {
    let left = Math.max(1, Math.round(note.durationMs / q / ATOM));
    while (left > 0) {
      if (room <= 0) flush();
      const take = Math.min(left, room);
      chunks.push({ note, atoms: take, index });
      left -= take;
      room -= take;
    }
  });
  if (chunks.length) flush();
  return bars.length ? bars : [emptyBar(0)];
}

export function barOfNote(bars: readonly BarHarmony[], noteIndex: number) {
  return bars.findIndex((bar) => bar.noteIndexes.includes(noteIndex));
}
