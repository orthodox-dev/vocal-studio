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
  if (typeof window === "undefined") return;
  void loadEngine().catch(() => {});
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

  const speak = () => onHeard(words.map((word) => word.word).join(" "));

  const transcribe = async (snapshot: Float32Array, id: number) => {
    if (snapshot.length < 16000) return;
    const engine = await loadEngine();
    const file = new File([encodeWav(snapshot)], "take.wav", { type: "audio/wav" });
    const result = await engine.transcribe(file, {
      lang,
      translate: false,
      token_timestamps: true,
      split_on_word: true,
      max_len: 0,
      suppress_non_speech: false,
    });
    if (id !== job) return;
    words = wordsFromResult(result);
    speak();
  };

  const enqueue = (snapshot: Float32Array) => {
    const id = ++job;
    chain = chain
      .then(() => transcribe(snapshot, id))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "The on-device recognizer stopped.";
        onFail(message);
      });
    return chain;
  };

  const timer = window.setInterval(() => {
    if (!accepting || samples < 16000 * 2) return;
    void enqueue(concatPcm(chunks));
  }, 8000);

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
      await enqueue(concatPcm(chunks));
      await chain;
    },
    words: () => words.slice(),
  };
}
