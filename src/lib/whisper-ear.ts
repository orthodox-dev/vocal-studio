import type { FileTranscriber, TranscribeResult } from "@transcribe/transcriber";
import type { HeardWord, LyricEar } from "@/lib/lyrics";
import { concatPcm, encodeWav, resampleTo16k, wordsFromSegments } from "@/lib/whisper-words";

export const WHISPER_MODEL_URL = "/models/ggml-tiny-q5_1.bin";

export const LYRIC_LANGS = [
  { id: "en", label: "English" },
  { id: "ar", label: "Arabic" },
  { id: "es", label: "Spanish" },
] as const;

export type LyricLang = (typeof LYRIC_LANGS)[number]["id"];

export function whisperIsolated() {
  return typeof crossOriginIsolated === "boolean" && crossOriginIsolated;
}

let enginePromise: Promise<FileTranscriber> | null = null;

export function preloadWhisper() {
  if (typeof window === "undefined" || !whisperIsolated()) return Promise.resolve();
  return loadEngine().then(() => undefined);
}

function loadEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const [{ default: createModule }, { FileTranscriber }] = await Promise.all([
        import("@transcribe/shout"),
        import("@transcribe/transcriber"),
      ]);
      const engine = new FileTranscriber({
        createModule,
        model: WHISPER_MODEL_URL,
        dtwType: "tiny",
      });
      await engine.init();
      return engine;
    })().catch((error: unknown) => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

function wordsFromResult(result: TranscribeResult): HeardWord[] {
  return wordsFromSegments(
    result.transcription.map((segment) => ({
      text: segment.text,
      fromMs: segment.offsets.from,
      toMs: segment.offsets.to,
      tokens: (segment.tokens ?? []).map((token) => ({
        text: token.text,
        fromMs: token.offsets?.from ?? token.dtw?.offset ?? segment.offsets.from,
      })),
    })),
  );
}

const LIVE_SAMPLES = 16000 * 10;

function tailPcm(pcm: Float32Array, maxSamples: number) {
  if (pcm.length <= maxSamples) return pcm;
  return pcm.subarray(pcm.length - maxSamples);
}

/** Local whisper.cpp ear. The model file is loaded from this app, and the audio stays in memory. */
export function openWhisperEar(
  lang: LyricLang,
  onHeard: (text: string) => void,
  onFail: (reason: string) => void,
): LyricEar {
  const chunks: Float32Array[] = [];
  let words: HeardWord[] = [];
  let chain: Promise<void> = Promise.resolve();
  let accepting = true;
  let samples = 0;
  let job = 0;
  let busy = false;
  let again = false;

  const speak = () => onHeard(words.map((word) => word.word).join(" "));

  const transcribe = async (snapshot: Float32Array, id: number, timed: boolean) => {
    const slice = timed ? snapshot : tailPcm(snapshot, LIVE_SAMPLES);
    if (slice.length < 8000) return;
    const engine = await loadEngine();
    const file = new File([encodeWav(slice)], "take.wav", { type: "audio/wav" });
    const result = await engine.transcribe(file, {
      lang,
      translate: false,
      token_timestamps: timed,
      split_on_word: timed,
      max_len: 0,
      suppress_non_speech: false,
    });
    if (id !== job) return;
    const offsetMs = ((snapshot.length - slice.length) / 16000) * 1000;
    const heard = wordsFromResult(result).map((word) => ({ ...word, tMs: word.tMs + offsetMs }));
    if (timed) words = heard;
    else words = words.filter((word) => word.tMs < offsetMs - 400).concat(heard);
    speak();
  };

  const enqueue = (snapshot: Float32Array, timed: boolean) => {
    const id = ++job;
    busy = true;
    const run = chain
      .then(() => transcribe(snapshot, id, timed))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "The on-device recognizer stopped.";
        onFail(message);
      });
    chain = run.finally(() => {
      if (id !== job) return;
      busy = false;
      if (again && accepting) {
        again = false;
        enqueue(concatPcm(chunks), false);
      }
    });
    return chain;
  };

  const timer = window.setInterval(() => {
    if (!accepting || samples < 16000) return;
    if (busy) {
      again = true;
      return;
    }
    void enqueue(concatPcm(chunks), false);
  }, 3000);

  return {
    start() {
      return performance.now();
    },
    push(samplesIn, sampleRate) {
      if (!accepting || samplesIn.length === 0) return;
      const down = resampleTo16k(samplesIn, sampleRate);
      chunks.push(down);
      samples += down.length;
    },
    stop() {
      accepting = false;
      window.clearInterval(timer);
    },
    async finish() {
      accepting = false;
      window.clearInterval(timer);
      if (samples < 4000) {
        onFail(samples === 0 ? "The recognizer never received the microphone." : "That take was too short to read the words.");
        return;
      }
      await enqueue(concatPcm(chunks), true);
      await chain;
    },
    words: () => words.slice(),
  };
}
