import type { TargetNote } from "@/lib/music";

export type HeardWord = { word: string; tMs: number };

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { results: ArrayLike<SpeechResult> & { length: number } };
type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export type LyricEar = {
  start: () => number;
  stop: () => void;
  words: () => HeardWord[];
  /** Mic audio for the on-device recognizer. The browser ear ignores it. */
  push?: (samples: Float32Array, sampleRate: number) => void;
  /** Wait until the latest on-device pass has written its words. */
  finish?: () => Promise<void>;
};

function ctor() {
  if (typeof window === "undefined") return null;
  const host = window as unknown as {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return host.SpeechRecognition || host.webkitSpeechRecognition || null;
}

export function lyricSupport() {
  return ctor() != null;
}

function cleanWord(raw: string) {
  return raw.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "");
}

/** Browser speech-to-text while a take is running. Singing is harder than speech, so the words stay editable. */
export function createLyricEar(
  onHeard: (interim: string) => void,
  onFail: (reason: string) => void,
  lang = "en-US",
): LyricEar | null {
  const Ctor = ctor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = lang;
  const words: HeardWord[] = [];
  let interimWords: HeardWord[] = [];
  let committed = "";
  let lastAt = 0;
  let live = false;
  let origin = 0;

  const takeNew = (finals: string, at: number) => {
    const incoming = finals.replace(/\s+/g, " ").trim();
    if (incoming.length <= committed.length) return;
    const added = incoming.slice(committed.length).trim();
    const parts = added.split(/\s+/).map(cleanWord).filter(Boolean);
    const from = Math.max(0, lastAt);
    parts.forEach((word, index) => {
      const t = parts.length === 1 ? at : from + ((index + 1) / parts.length) * (at - from);
      words.push({ word, tMs: t });
    });
    committed = incoming;
    lastAt = at;
  };

  rec.onresult = (event) => {
    let finals = "";
    let interim = "";
    for (let i = 0; i < event.results.length; i++) {
      const text = event.results[i][0]?.transcript ?? "";
      if (event.results[i].isFinal) finals += text;
      else interim += text;
    }
    const at = performance.now() - origin;
    takeNew(finals, at);
    const pending = interim.replace(/\s+/g, " ").trim();
    const parts = pending.split(/\s+/).map(cleanWord).filter(Boolean);
    interimWords = parts.map((word, index) => ({
      word,
      tMs: Math.max(0, at - (parts.length - 1 - index) * 320),
    }));
    onHeard([committed, pending].filter(Boolean).join(" ").replace(/\s+/g, " ").trim());
  };
  rec.onerror = (event) => {
    if (event.error === "aborted" || event.error === "no-speech") return;
    onFail(event.error);
  };
  rec.onend = () => {
    if (!live) return;
    try {
      rec.start();
    } catch {
      live = false;
    }
  };

  return {
    start() {
      words.length = 0;
      interimWords = [];
      committed = "";
      lastAt = 0;
      origin = performance.now();
      if (live) return origin;
      live = true;
      try {
        rec.start();
      } catch {
        live = false;
        onFail("The phone’s speech recognition didn’t start.");
      }
      return origin;
    },
    stop() {
      live = false;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    },
    words: () => (interimWords.length ? words.concat(interimWords) : words.slice()),
  };
}

export function lyricWords(lyric: string | undefined) {
  return (lyric ?? "").split(/\s+/).filter(Boolean);
}

/** Move one sung word from one note onto another. Rests are not targets. */
export function slideLyricWord(notes: TargetNote[], from: number, wordIndex: number, to: number): TargetNote[] {
  if (from === to || from < 0 || to < 0 || from >= notes.length || to >= notes.length) return notes;
  if (notes[to].midi <= 0) return notes;
  const source = lyricWords(notes[from].lyric);
  if (wordIndex < 0 || wordIndex >= source.length) return notes;
  const word = source[wordIndex];
  const remaining = source.filter((_, index) => index !== wordIndex);
  const target = lyricWords(notes[to].lyric);
  target.push(word);
  return notes.map((note, index) => {
    if (index === from) return { ...note, lyric: remaining.join(" ") };
    if (index === to) return { ...note, lyric: target.join(" ") };
    return note;
  });
}

function snapBoundary(t: number, atom: number) {
  if (atom <= 0) return t;
  const down = Math.floor(t / atom) * atom;
  const up = down + atom;
  return t - down <= up - t ? down : up;
}

/**
 * One sung word is one note, even when the pitch stays put.
 * Each note lasts from that word's onset until the next word, or until the tone is released.
 * Words whose times arrive in a heap keep the existing placement.
 */
export function splitNotesAtWords(notes: TargetNote[], words: HeardWord[], atom: number): TargetNote[] {
  if (!words.length || !notes.some((note) => note.midi > 0)) return notes;
  const sorted = [...words].sort((a, b) => a.tMs - b.tMs);
  const spread = sorted[sorted.length - 1].tMs - sorted[0].tMs;
  const timed = sorted.length === 1 ? sorted[0].tMs > 120 : spread > 180;
  if (!timed) return applyLyrics(notes, words);

  let cursor = 0;
  const ranges = notes.map((note) => {
    const start = cursor;
    cursor += note.durationMs;
    return { start, end: cursor };
  });
  const used = new Set<number>();
  const out: TargetNote[] = [];
  const minSlice = Math.max(40, atom * 0.9);

  for (let index = 0; index < notes.length; index++) {
    const note = notes[index];
    const range = ranges[index];
    if (note.midi <= 0) {
      out.push(note);
      continue;
    }
    const mine = sorted
      .map((word, wordIndex) => ({ word, wordIndex }))
      .filter(({ word, wordIndex }) => !used.has(wordIndex) && word.tMs >= range.start - 80 && word.tMs < range.end + 40);
    if (mine.length === 0) {
      out.push({ ...note, lyric: undefined });
      continue;
    }
    if (mine.length === 1) {
      used.add(mine[0].wordIndex);
      out.push({ ...note, lyric: mine[0].word.word });
      continue;
    }

    const bounds = [range.start];
    for (let word = 1; word < mine.length; word++) {
      const prev = bounds[bounds.length - 1];
      const roomEnd = range.end - minSlice;
      if (roomEnd - prev < minSlice) break;
      let cut = snapBoundary(mine[word].word.tMs, atom);
      if (cut - prev < minSlice || range.end - cut < minSlice) {
        const raw = mine[word].word.tMs;
        if (raw - prev >= minSlice && range.end - raw >= minSlice) cut = raw;
        else break;
      }
      cut = Math.min(roomEnd, Math.max(prev + minSlice, cut));
      if (range.end - cut < minSlice) break;
      bounds.push(cut);
    }
    bounds.push(range.end);
    const points = bounds.map((value, point) => (point === bounds.length - 1 ? range.end : Math.round(value)));
    points[0] = range.start;
    for (let point = 1; point < points.length; point++) {
      if (points[point] <= points[point - 1]) points[point] = Math.min(range.end, points[point - 1] + Math.round(minSlice));
    }
    points[points.length - 1] = range.end;

    const slices = points.length - 1;
    const groups: string[][] = Array.from({ length: slices }, () => []);
    mine.forEach((item, itemIndex) => {
      used.add(item.wordIndex);
      groups[Math.min(itemIndex, slices - 1)].push(item.word.word);
    });
    for (let slice = 0; slice < slices; slice++) {
      const durationMs = points[slice + 1] - points[slice];
      if (durationMs <= 0) continue;
      out.push({
        ...note,
        durationMs,
        lyric: groups[slice].join(" ") || undefined,
      });
    }
  }

  const missed = sorted.filter((_, index) => !used.has(index));
  if (!missed.length) return out;
  return applyLyrics(out, missed);
}

export function applyLyrics(notes: TargetNote[], words: HeardWord[]): TargetNote[] {
  if (!words.length) return notes;
  const pitched = notes.map((note, index) => ({ note, index })).filter((item) => item.note.midi > 0);
  if (!pitched.length) return notes;
  const buckets = notes.map(() => [] as string[]);
  const t0 = Math.min(...words.map((word) => word.tMs));
  const t1 = Math.max(...words.map((word) => word.tMs));
  const spread = t1 - t0;
  const timed = words.length === 1 ? words[0].tMs > 120 : spread > 180;

  const placeInOrder = () => {
    for (const bucket of buckets) bucket.length = 0;
    words.forEach((word, i) => {
      const slot =
        words.length <= pitched.length
          ? pitched[i].index
          : pitched[Math.min(pitched.length - 1, Math.floor((i * pitched.length) / words.length))].index;
      buckets[slot].push(word.word);
    });
  };

  if (timed) {
    let cursor = 0;
    const ranges = notes.map((note) => {
      const start = cursor;
      cursor += note.durationMs;
      return { start, end: cursor };
    });
    for (const word of words) {
      let index = ranges.findIndex(
        (range, i) => notes[i].midi > 0 && word.tMs >= range.start - 80 && word.tMs < range.end + 80,
      );
      if (index < 0) {
        let best = pitched[0].index;
        let dist = Infinity;
        for (const item of pitched) {
          const mid = (ranges[item.index].start + ranges[item.index].end) / 2;
          const delta = Math.abs(word.tMs - mid);
          if (delta < dist) {
            dist = delta;
            best = item.index;
          }
        }
        index = best;
      }
      buckets[index].push(word.word);
    }
    const used = buckets.filter((bucket) => bucket.length > 0).length;
    if (pitched.length > 1 && used < 2) placeInOrder();
  } else {
    placeInOrder();
  }

  return notes.map((note, index) =>
    buckets[index].length ? { ...note, lyric: buckets[index].join(" ") } : note,
  );
}
