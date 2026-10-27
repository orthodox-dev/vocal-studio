import type { TargetNote } from "@/lib/music";

export type NoteValue =
  | "16th"
  | "eighth"
  | "dotted-eighth"
  | "quarter"
  | "dotted-quarter"
  | "half"
  | "dotted-half"
  | "whole";

const BEATS: Record<NoteValue, number> = {
  "16th": 0.25,
  eighth: 0.5,
  "dotted-eighth": 0.75,
  quarter: 1,
  "dotted-quarter": 1.5,
  half: 2,
  "dotted-half": 3,
  whole: 4,
};

const ATOM = 0.25;

const LADDER: { value: NoteValue; atoms: number }[] = [
  { value: "whole", atoms: 16 },
  { value: "dotted-half", atoms: 12 },
  { value: "half", atoms: 8 },
  { value: "dotted-quarter", atoms: 6 },
  { value: "quarter", atoms: 4 },
  { value: "dotted-eighth", atoms: 3 },
  { value: "eighth", atoms: 2 },
  { value: "16th", atoms: 1 },
];

function takeValue(atoms: number) {
  return LADDER.find((item) => item.atoms <= atoms) ?? LADDER[LADDER.length - 1];
}

/** Spell a length as tied values that add up exactly, in sixteenth-note steps. */
export function spellBeats(beats: number): NoteValue[] {
  let left = Math.max(1, Math.round(beats / ATOM));
  const out: NoteValue[] = [];
  while (left > 0 && out.length < 16) {
    const piece = takeValue(left);
    out.push(piece.value);
    left -= piece.atoms;
  }
  return out;
}

export type Meter = { beats: number; unit: 2 | 4 | 8 };

export const DEFAULT_METER: Meter = { beats: 4, unit: 4 };

export const METER_CHOICES: Meter[] = [
  { beats: 4, unit: 4 },
  { beats: 3, unit: 4 },
  { beats: 2, unit: 4 },
  { beats: 5, unit: 4 },
  { beats: 6, unit: 4 },
  { beats: 2, unit: 2 },
  { beats: 3, unit: 8 },
  { beats: 6, unit: 8 },
  { beats: 9, unit: 8 },
  { beats: 12, unit: 8 },
];

export function meterKey(meter: Meter) {
  return `${meter.beats}/${meter.unit}`;
}

export function parseMeter(key: string): Meter {
  return METER_CHOICES.find((meter) => meterKey(meter) === key) ?? DEFAULT_METER;
}

/** Bar length in quarter-note lengths. 6/8 is 3, 2/2 is 4, 3/8 is 1.5. */
export function barQuarters(meter: Meter) {
  if (meter.unit === 8) return meter.beats / 2;
  if (meter.unit === 2) return meter.beats * 2;
  return meter.beats;
}

export function nearestValue(beats: number): NoteValue {
  let best: NoteValue = "quarter";
  let err = Infinity;
  const safe = Math.max(0.05, beats);
  for (const [name, value] of Object.entries(BEATS) as [NoteValue, number][]) {
    const delta = Math.abs(Math.log(safe / value));
    if (delta < err) {
      err = delta;
      best = name;
    }
  }
  return best;
}

export function beatsOf(value: NoteValue) {
  return BEATS[value];
}

export function quarterMsFor(notes: TargetNote[]) {
  const pitched = notes.filter((n) => n.midi > 0 && !n.glideToMidi);
  const pool = pitched.length ? pitched : notes.filter((n) => n.midi > 0);
  if (!pool.length) return 500;
  const sorted = pool.map((n) => n.durationMs).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 500;
  if (!pitched.length && median > 1400) return median / 4;
  return median;
}

const STEP = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const SHARP = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];

export function pitchPlacement(midi: number) {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return { step: oct * 7 + STEP[pc], sharp: SHARP[pc] === 1 };
}

/** Diatonic staff step back to a natural MIDI note. C4 is step 28. */
export function midiAtStep(step: number) {
  const oct = Math.floor(step / 7);
  const degree = step - oct * 7;
  return (oct + 1) * 12 + NATURAL[degree];
}

export type Glyph = {
  rest: boolean;
  midi: number;
  glideToMidi?: number;
  sharp: boolean;
  beats: number;
  value: NoteValue;
  tieFrom: boolean;
  tieTo: boolean;
  label: string;
  sourceIndex: number;
};

export function engrave(notes: TargetNote[], quarterMs: number, meter: Meter = DEFAULT_METER): Glyph[][] {
  const q = Math.max(80, quarterMs);
  const barAtoms = Math.max(1, Math.round(barQuarters(meter) / ATOM));
  const measures: Glyph[][] = [];
  let bar: Glyph[] = [];
  let room = barAtoms;
  const pushBar = () => {
    if (bar.length) measures.push(bar);
    bar = [];
    room = barAtoms;
  };

  notes.forEach((note, sourceIndex) => {
    const place = note.midi > 0 ? pitchPlacement(note.midi) : { step: 0, sharp: false };
    let left = Math.max(1, Math.round(note.durationMs / q / ATOM));
    let first = true;
    while (left > 0) {
      if (room <= 0) pushBar();
      const piece = takeValue(Math.min(left, room));
      bar.push({
        rest: note.midi <= 0,
        midi: note.midi,
        glideToMidi: note.glideToMidi,
        sharp: place.sharp,
        beats: piece.atoms * ATOM,
        value: piece.value,
        tieFrom: !first,
        tieTo: left > piece.atoms,
        label: note.label,
        sourceIndex,
      });
      left -= piece.atoms;
      room -= piece.atoms;
      first = false;
    }
  });
  pushBar();
  return measures.length ? measures : [[]];
}

export function clefFor(notes: TargetNote[]): "treble" | "bass" {
  const midis = notes.map((n) => n.midi).filter((m) => m > 0);
  if (!midis.length) return "treble";
  const center = [...midis].sort((a, b) => a - b)[Math.floor(midis.length / 2)];
  return center >= 57 ? "treble" : "bass";
}

export function valueName(value: NoteValue) {
  if (value === "16th") return "sixteenth";
  if (value === "dotted-eighth") return "dotted eighth";
  if (value === "dotted-quarter") return "dotted quarter";
  if (value === "dotted-half") return "dotted half";
  return value;
}
