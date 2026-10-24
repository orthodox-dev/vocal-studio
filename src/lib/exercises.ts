import { spanLabel, totalDuration, type TargetNote } from "@/lib/music";
import type { Meter } from "@/lib/notation";

export type ExerciseType = "scale" | "arpeggio" | "lip-trill" | "siren" | "dictation";
export type Level = "beginner" | "intermediate" | "advanced";

export type Exercise = {
  id: string;
  name: string;
  type: ExerciseType;
  level: Level;
  blurb: string;
  root: number;
  notes: TargetNote[];
  meter?: Meter;
};

export type DictationLike = {
  id: string;
  title: string;
  notes: TargetNote[];
  meter?: Meter;
};

const ROOTS: { midi: number; name: string }[] = [
  { midi: 48, name: "C3" },
  { midi: 50, name: "D3" },
  { midi: 52, name: "E3" },
  { midi: 53, name: "F3" },
  { midi: 55, name: "G3" },
  { midi: 57, name: "A3" },
  { midi: 59, name: "B3" },
  { midi: 60, name: "C4" },
  { midi: 62, name: "D4" },
  { midi: 64, name: "E4" },
  { midi: 65, name: "F4" },
  { midi: 67, name: "G4" },
  { midi: 69, name: "A4" },
];

function levelFor(midi: number): Level {
  if (midi <= 55) return "beginner";
  if (midi <= 64) return "intermediate";
  return "advanced";
}

function noteMs(level: Level) {
  if (level === "beginner") return 900;
  if (level === "intermediate") return 680;
  return 460;
}

const SOLFEGE = ["Do", "Re", "Mi", "Fa", "Sol", "Fa", "Mi", "Re", "Do"];
const SCALE_STEPS = [0, 2, 4, 5, 7, 5, 4, 2, 0];
const ARP_SOLFEGE = ["Do", "Mi", "Sol", "Do", "Sol", "Mi", "Do"];
const ARP_STEPS = [0, 4, 7, 12, 7, 4, 0];

function pitched(root: number, steps: number[], labels: string[], ms: number): TargetNote[] {
  return steps.map((step, i) => ({
    midi: root + step,
    durationMs: ms,
    label: labels[i] ?? "—",
  }));
}

function buildLibrary(): Exercise[] {
  const list: Exercise[] = [];
  for (const root of ROOTS) {
    const level = levelFor(root.midi);
    const ms = noteMs(level);
    const key = root.name.replace(/\d/g, "");
    list.push({
      id: `scale-${root.name.toLowerCase()}`,
      name: `Five-note in ${key} · ${root.name}`,
      type: "scale",
      level,
      root: root.midi,
      blurb: "Do–re–mi–fa–sol and back down. Sing on a narrow ah, one vowel the whole way.",
      notes: pitched(root.midi, SCALE_STEPS, SOLFEGE, ms),
    });
    list.push({
      id: `arp-${root.name.toLowerCase()}`,
      name: `Arpeggio from ${root.name}`,
      type: "arpeggio",
      level,
      root: root.midi,
      blurb: "Root, third, fifth, octave, then home. Keep the tone the same size on the top note.",
      notes: pitched(root.midi, ARP_STEPS, ARP_SOLFEGE, ms),
    });
    list.push({
      id: `trill-${root.name.toLowerCase()}`,
      name: `Lip trill from ${root.name}`,
      type: "lip-trill",
      level,
      root: root.midi,
      blurb: "Loose lips, steady air. The five-note scale should buzz without your jaw helping.",
      notes: pitched(root.midi, SCALE_STEPS, SOLFEGE, Math.round(ms * 1.15)),
    });
    const glideMs = level === "beginner" ? 2800 : level === "intermediate" ? 2200 : 1600;
    list.push({
      id: `siren-${root.name.toLowerCase()}`,
      name: `Siren · octave from ${root.name}`,
      type: "siren",
      level,
      root: root.midi,
      blurb: "One smooth slide through every semitone. No scoop at the bottom, no grab at the top.",
      notes: [
        { midi: root.midi, glideToMidi: root.midi + 12, durationMs: glideMs, label: "Up" },
        { midi: root.midi + 12, glideToMidi: root.midi, durationMs: glideMs, label: "Down" },
      ],
    });
  }
  return list;
}

export const EXERCISES: Exercise[] = buildLibrary();

export function getExercise(id: string) {
  return EXERCISES.find((e) => e.id === id) ?? null;
}

export function exerciseDuration(notes: TargetNote[]) {
  return totalDuration(notes);
}

export function exerciseSpan(ex: Exercise) {
  return spanLabel(ex.notes);
}

export function suggestScale(lowHz: number | null, highHz: number | null, a4 = 440) {
  const scales = EXERCISES.filter((e) => e.type === "scale");
  const fallback = scales.find((e) => e.id === "scale-c4") ?? scales[0];
  if (!lowHz || !highHz || highHz <= lowHz) return fallback;
  const low = 69 + 12 * Math.log2(lowHz / a4);
  const high = 69 + 12 * Math.log2(highHz / a4);
  const mid = (low + high) / 2;
  const fitting = scales.filter((e) => {
    const top = Math.max(...e.notes.map((n) => n.midi));
    const bot = Math.min(...e.notes.map((n) => n.midi));
    return bot >= low - 1 && top <= high + 1;
  });
  const pool = fitting.length ? fitting : scales;
  return [...pool].sort((a, b) => Math.abs(a.root - mid) - Math.abs(b.root - mid))[0];
}

export function resolveExercise(id: string, dictations: DictationLike[]): Exercise | null {
  const built = getExercise(id);
  if (built) return built;
  const found = dictations.find((d) => d.id === id);
  if (!found || found.notes.length === 0) return null;
  return {
    id: found.id,
    name: found.title,
    type: "dictation",
    level: "intermediate",
    root: found.notes.find((n) => n.midi > 0)?.midi ?? 60,
    blurb: "Your captured line. Match the pitches, the lengths, and the words.",
    notes: found.notes,
    meter: found.meter,
  };
}

export function levelLabel(level: Level) {
  if (level === "beginner") return "Easier";
  if (level === "intermediate") return "Middle";
  return "Higher";
}

export function typeLabel(type: ExerciseType) {
  if (type === "scale") return "Five-note";
  if (type === "arpeggio") return "Arpeggio";
  if (type === "lip-trill") return "Lip trill";
  if (type === "siren") return "Siren";
  return "Your line";
}
