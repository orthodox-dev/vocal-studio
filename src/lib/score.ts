import {
  centsBetween,
  targetAt,
  totalDuration,
  type TargetNote,
} from "@/lib/music";

export type PitchFrame = {
  tMs: number;
  hz: number;
  confidence: number;
  /** Other pitches sounding with this frame, when a chord was heard. */
  tones?: number[];
};

export type NoteScore = {
  label: string;
  midi: number;
  mae: number | null;
  meanCents: number | null;
  passRate: number;
  pass: boolean;
  attempted: boolean;
};

export type ScoreResult = {
  score: number;
  maeCents: number;
  passRate: number;
  notesAttempted: number;
  noteCount: number;
  perNote: NoteScore[];
  series: { t: number; cents: number }[];
  lowestHz: number | null;
  highestHz: number | null;
  empty: boolean;
};

const PASS_CENTS = 50;

/**
 * Confidence-weighted cents scoring.
 * Drop frames under the confidence gate.
 * Composite = 60% × (100 − MAE × 1.2) + 40% × pass rate.
 */
export function scoreTake(
  frames: PitchFrame[],
  notes: TargetNote[],
  opts: { confidenceMin: number; a4: number },
): ScoreResult {
  const gate = opts.confidenceMin;
  const buckets = notes.map(() => [] as { cents: number }[]);

  let lowest = Infinity;
  let highest = 0;
  const series: { t: number; cents: number }[] = [];

  for (const frame of frames) {
    if (frame.hz > 70 && frame.hz < 1400 && frame.confidence >= gate) {
      if (frame.hz < lowest) lowest = frame.hz;
      if (frame.hz > highest) highest = frame.hz;
    }
    const target = targetAt(notes, frame.tMs, opts.a4);
    if (!target || target.hz <= 0) continue;
    if (frame.confidence < gate || frame.hz <= 0) continue;
    const cents = centsBetween(frame.hz, target.hz);
    if (!Number.isFinite(cents)) continue;
    buckets[target.index].push({ cents });
    if (series.length === 0 || frame.tMs - series[series.length - 1].t >= 40) {
      series.push({ t: Math.round(frame.tMs), cents: Math.round(cents * 10) / 10 });
    }
  }

  const perNote: NoteScore[] = notes.map((note, i) => {
    const samples = buckets[i];
    if (note.midi <= 0) {
      return {
        label: note.label,
        midi: 0,
        mae: null,
        meanCents: null,
        passRate: 0,
        pass: false,
        attempted: false,
      };
    }
    if (!samples.length) {
      return {
        label: note.label,
        midi: note.midi,
        mae: null,
        meanCents: null,
        passRate: 0,
        pass: false,
        attempted: false,
      };
    }
    let abs = 0;
    let signed = 0;
    let passed = 0;
    for (const s of samples) {
      abs += Math.abs(s.cents);
      signed += s.cents;
      if (Math.abs(s.cents) <= PASS_CENTS) passed++;
    }
    const mae = abs / samples.length;
    const passRate = passed / samples.length;
    return {
      label: note.label,
      midi: note.midi,
      mae,
      meanCents: signed / samples.length,
      passRate,
      pass: mae <= PASS_CENTS && passRate >= 0.55,
      attempted: true,
    };
  });

  const used = perNote.filter((n) => n.attempted && n.mae != null);
  const noteCount = notes.filter((n) => n.midi > 0).length;
  const notesAttempted = used.length;

  if (!used.length) {
    return {
      score: 0,
      maeCents: 0,
      passRate: 0,
      notesAttempted: 0,
      noteCount,
      perNote,
      series,
      lowestHz: Number.isFinite(lowest) ? lowest : null,
      highestHz: highest > 0 ? highest : null,
      empty: true,
    };
  }

  let absSum = 0;
  let count = 0;
  let passCount = 0;
  for (const bucket of buckets) {
    for (const s of bucket) {
      absSum += Math.abs(s.cents);
      count++;
      if (Math.abs(s.cents) <= PASS_CENTS) passCount++;
    }
  }
  const mae = count ? absSum / count : 0;
  const passRate = count ? passCount / count : 0;
  const errorScore = Math.max(0, Math.min(100, 100 - mae * 1.2));
  const score = Math.max(0, Math.min(100, 0.6 * errorScore + 0.4 * (passRate * 100)));

  return {
    score,
    maeCents: mae,
    passRate,
    notesAttempted,
    noteCount,
    perNote,
    series: series.slice(0, 500),
    lowestHz: Number.isFinite(lowest) ? lowest : null,
    highestHz: highest > 0 ? highest : null,
    empty: false,
  };
}

export function sampleFrames(notes: TargetNote[], a4: number): PitchFrame[] {
  const frames: PitchFrame[] = [];
  const total = totalDuration(notes);
  for (let t = 0; t < total; t += 40) {
    const hit = targetAt(notes, t, a4);
    if (!hit || hit.hz <= 0) continue;
    const wobble = Math.sin(t / 220) * 14 + Math.sin(t / 73) * 8;
    const slip = Math.abs(Math.sin(t / 860)) > 0.985 ? 28 : 0;
    frames.push({
      tMs: t,
      hz: hit.hz * 2 ** ((wobble + slip) / 1200),
      confidence: 0.92,
    });
  }
  return frames;
}

/** Turn a free sung line into timed notes. Short blips are dropped. */
export function segmentMelody(
  frames: PitchFrame[],
  a4: number,
  confidenceMin: number,
): TargetNote[] {
  const hits: { t: number; midi: number }[] = [];
  for (const frame of frames) {
    if (frame.confidence < confidenceMin || frame.hz < 75 || frame.hz > 1100) continue;
    const midiFloat = 69 + 12 * Math.log2(frame.hz / a4);
    const midi = Math.round(midiFloat);
    hits.push({ t: frame.tMs, midi });
  }
  if (hits.length < 4) return [];

  const groups: { t: number; midi: number }[][] = [];
  let cur: { t: number; midi: number }[] = [hits[0]];
  for (let i = 1; i < hits.length; i++) {
    const gap = hits[i].t - hits[i - 1].t;
    if (hits[i].midi === cur[cur.length - 1].midi && gap < 180) cur.push(hits[i]);
    else {
      groups.push(cur);
      cur = [hits[i]];
    }
  }
  groups.push(cur);

  const notes: TargetNote[] = [];
  let cursor = groups[0][0].t;
  for (const group of groups) {
    const start = group[0].t;
    const end = group[group.length - 1].t + 70;
    const dur = end - start;
    if (dur < 200 || group.length < 3) continue;
    if (start - cursor > 240) {
      notes.push({
        midi: 0,
        durationMs: Math.round(start - cursor),
        label: "Rest",
      });
    }
    const midi = group[0].midi;
    const name = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][
      ((midi % 12) + 12) % 12
    ];
    const oct = Math.floor(midi / 12) - 1;
    notes.push({
      midi,
      durationMs: Math.round(Math.max(220, dur)),
      label: `${name}${oct}`,
    });
    cursor = start + Math.max(220, dur);
  }
  return notes;
}

export function scoreLabel(score: number) {
  if (score >= 92) return "In the pocket";
  if (score >= 80) return "Solid";
  if (score >= 65) return "Finding the center";
  if (score >= 45) return "The shape is there";
  return "Keep the breath moving";
}

export function rhythmName(ms: number) {
  if (ms < 280) return "short";
  if (ms < 520) return "medium";
  if (ms < 900) return "long";
  return "held";
}
