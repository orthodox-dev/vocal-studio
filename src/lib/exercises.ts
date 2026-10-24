import { midiToName, spanLabel, totalDuration, type TargetNote } from "@/lib/music";
import type { Meter } from "@/lib/notation";

export const PRACTICE_TYPES = [
  { id: "scale", label: "Five-note scale", title: "Five-note scales", copy: "Do–re–mi–fa–sol and back. The daily range builder." },
  { id: "arpeggio", label: "Arpeggio", title: "Arpeggios", copy: "1–3–5–8–5–3–1. Root, third, fifth, octave, then home." },
  { id: "lip-trill", label: "Lip trill", title: "Lip trills", copy: "Same degrees, loose lips. Airflow without gripping." },
  { id: "grand", label: "Grand scale", title: "Grand scales", copy: "A full octave up and back down." },
  { id: "messa", label: "Messa di voce", title: "Messa di voce", copy: "One note. Swell, then fade, without the pitch drifting." },
  { id: "rossini", label: "Rossini scale", title: "Rossini scales", copy: "An octave and a half, up and back. Agility, even tempo." },
  { id: "nine", label: "Nine-note scale", title: "Nine-note scales", copy: "Scale degree 1 up to 9, then back down." },
  { id: "slide", label: "Octave slide", title: "Octave slides", copy: "One portamento up and back down, on a single vowel." },
  { id: "triad", label: "Triad", title: "Triads", copy: "Root, third, fifth, and back. Keep the vowel the same size." },
  { id: "five-down", label: "Descending five-note", title: "Descending five-note", copy: "Sol–fa–mi–re–do. Start at the top and settle." },
  { id: "staccato", label: "Staccato to legato", title: "Staccato to legato", copy: "The octave arpeggio, detached, then the same pitches connected." },
  { id: "triplet", label: "Triplet run", title: "Triplet runs", copy: "Three even notes to a beat. Flexibility, not a rush." },
  { id: "register", label: "Registration", title: "Registration", copy: "Chest voice on the way up. A lighter voice on the way down." },
  { id: "queen", label: "Queen of scales", title: "Queen of scales", copy: "Two octaves on one breath, all on ah." },
  { id: "siren", label: "Siren", title: "Chromatic sirens", copy: "A smooth slide through every semitone, up and down." },
] as const;

export type PracticeType = (typeof PRACTICE_TYPES)[number]["id"];
export type ExerciseType = PracticeType | "dictation";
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

const ROOTS: { midi: number; name: string }[] = Array.from({ length: 22 }, (_, i) => {
  const midi = 48 + i;
  return { midi, name: midiToName(midi) };
});

const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];

function upAndBack(steps: number[]) {
  return [...steps, ...steps.slice(0, -1).reverse()];
}

function degreeLabels(count: number) {
  const up = Array.from({ length: count }, (_, i) => String(i + 1));
  return [...up, ...up.slice(0, -1).reverse()];
}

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

function slug(name: string) {
  return name.toLowerCase().replaceAll("♯", "s");
}

function glide(root: number, ms: number): TargetNote[] {
  return [
    { midi: root, glideToMidi: root + 12, durationMs: ms, label: "Up" },
    { midi: root + 12, glideToMidi: root, durationMs: ms, label: "Down" },
  ];
}

function buildLibrary(): Exercise[] {
  const list: Exercise[] = [];
  for (const root of ROOTS) {
    const level = levelFor(root.midi);
    const ms = noteMs(level);
    const id = slug(root.name);
    const key = root.name.replace(/\d/g, "");
    const glideMs = level === "beginner" ? 2800 : level === "intermediate" ? 2200 : 1600;
    const nine = MAJOR.slice(0, 9);
    const rossini = MAJOR.slice(0, 12);
    const octave = MAJOR.slice(0, 8);
    const queen = MAJOR.slice(0, 15);
    const tripletSteps = [0, 2, 4, 2, 4, 5, 4, 5, 7, 5, 7, 9, 7, 9, 11, 9, 11, 12];
    list.push(
      {
        id: `scale-${id}`,
        name: `Five-note in ${key} · ${root.name}`,
        type: "scale",
        level,
        root: root.midi,
        blurb: "Do–re–mi–fa–sol and back down. Sing on a narrow ah, one vowel the whole way.",
        notes: pitched(root.midi, SCALE_STEPS, SOLFEGE, ms),
      },
      {
        id: `arp-${id}`,
        name: `Octave arpeggio from ${root.name}`,
        type: "arpeggio",
        level,
        root: root.midi,
        blurb: "1–3–5–8–5–3–1. Keep the tone the same size on the top note.",
        notes: pitched(root.midi, ARP_STEPS, ARP_SOLFEGE, ms),
      },
      {
        id: `slide-${id}`,
        name: `Octave slide from ${root.name}`,
        type: "slide",
        level,
        root: root.midi,
        blurb: "One smooth octave up, then one smooth octave down. No scoop, no grab.",
        notes: glide(root.midi, glideMs),
      },
      {
        id: `triad-${id}`,
        name: `Triad from ${root.name}`,
        type: "triad",
        level,
        root: root.midi,
        blurb: "Root, third, fifth, then back down. Stay on one vowel.",
        notes: pitched(root.midi, [0, 4, 7, 4, 0], ["Do", "Mi", "Sol", "Mi", "Do"], ms),
      },
      {
        id: `down-${id}`,
        name: `Descending five-note from ${root.name}`,
        type: "five-down",
        level,
        root: root.midi,
        blurb: "Sol down to do. Let the last note sit.",
        notes: pitched(root.midi, [7, 5, 4, 2, 0], ["Sol", "Fa", "Mi", "Re", "Do"], ms),
      },
      {
        id: `nine-${id}`,
        name: `Nine-note from ${root.name}`,
        type: "nine",
        level,
        root: root.midi,
        blurb: "Degrees 1 through 9, then back. Even steps.",
        notes: pitched(root.midi, upAndBack(nine), degreeLabels(9), ms),
      },
      {
        id: `rossini-${id}`,
        name: `Rossini from ${root.name}`,
        type: "rossini",
        level,
        root: root.midi,
        blurb: "An octave and a half up, then back. Keep the tempo even.",
        notes: pitched(root.midi, upAndBack(rossini), degreeLabels(12), Math.round(ms * 0.72)),
      },
      {
        id: `messa-${id}`,
        name: `Messa di voce on ${root.name}`,
        type: "messa",
        level,
        root: root.midi,
        blurb: "One pitch. Grow, then fade. The center of the note does not move.",
        notes: [{ midi: root.midi, durationMs: 6400, label: root.name, lyric: "ah", shape: "swell" }],
      },
      {
        id: `staccato-${id}`,
        name: `Staccato to legato from ${root.name}`,
        type: "staccato",
        level,
        root: root.midi,
        blurb: "Detached arpeggio, then the same pitches connected.",
        notes: [
          ...pitched(root.midi, ARP_STEPS, ARP_SOLFEGE.map((s) => `${s} · short`), 280).map((n) => ({
            ...n,
            shape: "staccato" as const,
          })),
          ...pitched(root.midi, ARP_STEPS, ARP_SOLFEGE.map((s) => `${s} · long`), Math.round(ms * 1.15)),
        ],
      },
      {
        id: `triplet-${id}`,
        name: `Triplets from ${root.name}`,
        type: "triplet",
        level,
        root: root.midi,
        blurb: "Three even notes to a beat, stepping up the scale.",
        notes: pitched(
          root.midi,
          tripletSteps,
          tripletSteps.map((_, i) => String((i % 3) + 1)),
          Math.round(ms / 2),
        ),
      },
      {
        id: `register-${id}`,
        name: `Registration from ${root.name}`,
        type: "register",
        level,
        root: root.midi,
        blurb: "Chest voice going up. A lighter voice coming down.",
        notes: pitched(
          root.midi,
          upAndBack(octave),
          [...octave.map(() => "Chest"), ...octave.slice(0, -1).reverse().map(() => "Light")],
          ms,
        ),
      },
      {
        id: `grand-${id}`,
        name: `Grand scale from ${root.name}`,
        type: "grand",
        level,
        root: root.midi,
        blurb: "One octave up and one octave down.",
        notes: pitched(root.midi, upAndBack(octave), degreeLabels(8), ms),
      },
      {
        id: `queen-${id}`,
        name: `Queen of scales from ${root.name}`,
        type: "queen",
        level,
        root: root.midi,
        blurb: "Two octaves on one breath, all on ah.",
        notes: pitched(root.midi, upAndBack(queen), degreeLabels(15), Math.round(ms * 0.85)).map((n) => ({
          ...n,
          lyric: "ah",
        })),
      },
      {
        id: `trill-${id}`,
        name: `Lip trill from ${root.name}`,
        type: "lip-trill",
        level,
        root: root.midi,
        blurb: "Loose lips, steady air. The five-note scale should buzz without your jaw helping.",
        notes: pitched(root.midi, SCALE_STEPS, SOLFEGE, Math.round(ms * 1.15)),
      },
      {
        id: `siren-${id}`,
        name: `Siren · octave from ${root.name}`,
        type: "siren",
        level,
        root: root.midi,
        blurb: "One smooth slide through every semitone. No scoop at the bottom, no grab at the top.",
        notes: glide(root.midi, glideMs),
      },
    );
  }
  return list;
}

export const EXERCISES: Exercise[] = buildLibrary();

export const NOTE_LOW = 36;
export const NOTE_HIGH = 88;

export const VOWELS = [
  { id: "ah", label: "ah" },
  { id: "eh", label: "eh" },
  { id: "ee", label: "ee" },
  { id: "oh", label: "oh" },
  { id: "oo", label: "oo" },
] as const;

export type Vowel = (typeof VOWELS)[number]["id"];

export const TEMPOS: { id: Level; label: string; hint: string }[] = [
  { id: "beginner", label: "Slow", hint: "Longer notes" },
  { id: "intermediate", label: "Steady", hint: "A speaking pace" },
  { id: "advanced", label: "Quick", hint: "Shorter notes" },
];

export const HOLDS = [4000, 6000, 8000, 10000] as const;

export type PracticeSetup = {
  type: PracticeType;
  root: number;
  level: Level;
  span: number;
  vowel: Vowel;
  repeats: number;
  holdMs: number;
};

const GLIDE_SPANS = [
  { value: 7, label: "Fifth" },
  { value: 12, label: "Octave" },
  { value: 19, label: "Octave and a fifth" },
];

export function canonicalSpan(type: PracticeType) {
  if (type === "messa") return 0;
  if (type === "scale" || type === "lip-trill" || type === "triad" || type === "five-down") return 7;
  if (type === "nine") return 14;
  if (type === "rossini") return 19;
  if (type === "queen") return 24;
  return 12;
}

export function spanChoices(type: PracticeType) {
  if (type === "slide" || type === "siren") return GLIDE_SPANS;
  if (type === "messa") return [{ value: 0, label: "Single note" }];
  const names: Partial<Record<PracticeType, string>> = {
    scale: "Fifth",
    "lip-trill": "Fifth",
    triad: "Fifth",
    "five-down": "Fifth, downward",
    nine: "Ninth",
    rossini: "Octave and a half",
    queen: "Two octaves",
    arpeggio: "Octave",
    staccato: "Octave",
    triplet: "Octave",
    register: "Octave",
    grand: "Octave",
  };
  return [{ value: canonicalSpan(type), label: names[type] ?? "Octave" }];
}

function fitSpan(type: PracticeType, window: number) {
  const choices = spanChoices(type).map((item) => item.value);
  const canonical = canonicalSpan(type);
  if (window >= canonical && choices.includes(canonical)) return canonical;
  const fitting = choices.filter((value) => value <= window);
  return fitting.length ? fitting[fitting.length - 1] : choices[0];
}

function fitStart(low: number, high: number, span: number) {
  const room = high - low - span;
  if (room >= 0) return low + Math.round(room * 0.35);
  return low;
}

function nearestNatural(midi: number, low: number, high: number) {
  const white = new Set([0, 2, 4, 5, 7, 9, 11]);
  const floor = Math.max(NOTE_LOW, low);
  const ceil = Math.min(NOTE_HIGH, high);
  if (ceil < floor) return Math.min(NOTE_HIGH, Math.max(NOTE_LOW, midi));
  let best = Math.min(ceil, Math.max(floor, midi));
  let bestDist = 99;
  for (let note = floor; note <= ceil; note += 1) {
    if (!white.has(((note % 12) + 12) % 12)) continue;
    const dist = Math.abs(note - midi);
    if (dist < bestDist || (dist === bestDist && note < best)) {
      best = note;
      bestDist = dist;
    }
  }
  return best;
}

export function defaultSetup(type: PracticeType, comfort: { low: number; high: number } | null): PracticeSetup {
  const span = comfort ? fitSpan(type, comfort.high - comfort.low) : canonicalSpan(type);
  let root = 60;
  if (comfort) {
    if (type === "messa") root = nearestNatural(Math.round((comfort.low + comfort.high) / 2), comfort.low, comfort.high);
    else if (type === "five-down") root = nearestNatural(fitStart(comfort.low, comfort.high, 7), comfort.low, comfort.high - 7) + 7;
    else root = nearestNatural(fitStart(comfort.low, comfort.high, span), comfort.low, comfort.high - span);
  } else if (type === "five-down") {
    root = 67;
  }
  root = Math.min(NOTE_HIGH, Math.max(NOTE_LOW, root));
  return { type, root, level: "intermediate", span, vowel: "ah", repeats: 1, holdMs: 6000 };
}

export function patternExtent(setup: Pick<PracticeSetup, "type" | "root" | "span">) {
  if (setup.type === "five-down") return { low: setup.root - 7, high: setup.root };
  if (setup.type === "messa") return { low: setup.root, high: setup.root };
  return { low: setup.root, high: setup.root + setup.span };
}

export function practiceId(setup: PracticeSetup) {
  return ["x", setup.type, setup.root, setup.level, setup.span, setup.vowel, setup.repeats, setup.holdMs].join(".");
}

export function parsePracticeId(id: string): PracticeSetup | null {
  const parts = id.split(".");
  if (parts.length !== 8 || parts[0] !== "x") return null;
  const type = PRACTICE_TYPES.find((item) => item.id === parts[1])?.id;
  const root = Number(parts[2]);
  const level = TEMPOS.find((item) => item.id === parts[3])?.id;
  const span = Number(parts[4]);
  const vowel = VOWELS.find((item) => item.id === parts[5])?.id;
  const repeats = Number(parts[6]);
  const holdMs = Number(parts[7]);
  if (!type || !level || !vowel) return null;
  if (!Number.isInteger(root) || root < NOTE_LOW || root > NOTE_HIGH) return null;
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > 3) return null;
  if (!HOLDS.includes(holdMs as (typeof HOLDS)[number])) return null;
  const allowed = spanChoices(type).map((item) => item.value);
  if (!allowed.includes(span)) return null;
  return { type, root, level, span, vowel, repeats, holdMs };
}

function buildNotes(setup: PracticeSetup): TargetNote[] {
  const ms = noteMs(setup.level);
  const { root, span, type } = setup;
  let notes: TargetNote[];
  if (type === "scale" || type === "lip-trill") {
    notes = pitched(root, SCALE_STEPS, SOLFEGE, type === "lip-trill" ? Math.round(ms * 1.15) : ms);
  } else if (type === "arpeggio") {
    notes = pitched(root, ARP_STEPS, ARP_SOLFEGE, ms);
  } else if (type === "triad") {
    notes = pitched(root, [0, 4, 7, 4, 0], ["Do", "Mi", "Sol", "Mi", "Do"], ms);
  } else if (type === "five-down") {
    notes = pitched(root, [0, -2, -3, -5, -7], ["Sol", "Fa", "Mi", "Re", "Do"], ms);
  } else if (type === "nine") {
    notes = pitched(root, upAndBack(MAJOR.slice(0, 9)), degreeLabels(9), ms);
  } else if (type === "rossini") {
    notes = pitched(root, upAndBack(MAJOR.slice(0, 12)), degreeLabels(12), Math.round(ms * 0.72));
  } else if (type === "grand") {
    notes = pitched(root, upAndBack(MAJOR.slice(0, 8)), degreeLabels(8), ms);
  } else if (type === "queen") {
    notes = pitched(root, upAndBack(MAJOR.slice(0, 15)), degreeLabels(15), Math.round(ms * 0.85));
  } else if (type === "register") {
    const octave = MAJOR.slice(0, 8);
    notes = pitched(
      root,
      upAndBack(octave),
      [...octave.map(() => "Chest"), ...octave.slice(0, -1).reverse().map(() => "Light")],
      ms,
    );
  } else if (type === "triplet") {
    const steps = [0, 2, 4, 2, 4, 5, 4, 5, 7, 5, 7, 9, 7, 9, 11, 9, 11, 12];
    notes = pitched(root, steps, steps.map((_, i) => String((i % 3) + 1)), Math.round(ms / 2));
  } else if (type === "staccato") {
    const short = pitched(root, ARP_STEPS, ARP_SOLFEGE.map((name) => `${name} · short`), 280).map((note) => ({
      ...note,
      shape: "staccato" as const,
    }));
    const long = pitched(root, ARP_STEPS, ARP_SOLFEGE.map((name) => `${name} · long`), Math.round(ms * 1.15));
    notes = [...short, ...long];
  } else if (type === "slide" || type === "siren") {
    const glideMs = Math.round((setup.level === "beginner" ? 2800 : setup.level === "intermediate" ? 2200 : 1600) * Math.max(0.5, span / 12));
    notes = [
      { midi: root, glideToMidi: root + span, durationMs: glideMs, label: "Up" },
      { midi: root + span, glideToMidi: root, durationMs: glideMs, label: "Down" },
    ];
  } else {
    notes = [{ midi: root, durationMs: setup.holdMs, label: midiToName(root), shape: "swell" }];
  }
  if (type !== "lip-trill") notes = notes.map((note) => ({ ...note, lyric: setup.vowel }));
  if (setup.repeats > 1) {
    const once = notes;
    notes = [];
    for (let pass = 0; pass < setup.repeats; pass += 1) notes.push(...once.map((note) => ({ ...note })));
  }
  return notes;
}

export function composeExercise(setup: PracticeSetup): Exercise {
  const meta = PRACTICE_TYPES.find((item) => item.id === setup.type);
  const noteName = midiToName(setup.root);
  const label = meta?.label ?? "Exercise";
  return {
    id: practiceId(setup),
    name: setup.type === "messa" ? `${label} on ${noteName}` : `${label} from ${noteName}`,
    type: setup.type,
    level: setup.level,
    root: setup.type === "five-down" ? setup.root - 7 : setup.root,
    blurb: meta?.copy ?? "",
    notes: buildNotes(setup),
  };
}

export function getExercise(id: string) {
  const setup = parsePracticeId(id);
  if (setup) return composeExercise(setup);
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
  return TEMPOS.find((item) => item.id === level)?.label ?? "Steady";
}

export function typeLabel(type: ExerciseType) {
  return PRACTICE_TYPES.find((item) => item.id === type)?.label ?? "Your line";
}
