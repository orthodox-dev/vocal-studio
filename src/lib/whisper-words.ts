export type TimedToken = { text: string; fromMs: number };

export function tidyLyric(raw: string) {
  return raw.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "").replace(/\s+/g, " ").trim();
}

/** Prefer token times. If those are empty, split each segment’s text across its span. */
export function wordsFromSegments(
  segments: { text: string; fromMs: number; toMs: number; tokens: TimedToken[] }[],
) {
  const timed = tokensToWords(segments.flatMap((segment) => segment.tokens));
  if (timed.length) return timed;
  const pieces: TimedToken[] = [];
  for (const segment of segments) {
    const parts = segment.text.split(/\s+/).map(tidyLyric).filter(Boolean);
    const span = Math.max(1, segment.toMs - segment.fromMs);
    parts.forEach((text, index) => {
      pieces.push({ text, fromMs: segment.fromMs + (span * index) / Math.max(1, parts.length) });
    });
  }
  return tokensToWords(pieces);
}

export function tokensToWords(tokens: TimedToken[]) {
  const words: { word: string; tMs: number }[] = [];
  for (const token of tokens) {
    const text = token.text.trim();
    if (!text || text.startsWith("<|") || text.startsWith("[") || text.startsWith("(")) continue;
    const word = tidyLyric(text);
    if (!word) continue;
    words.push({ word, tMs: Math.max(0, token.fromMs) });
  }
  return words;
}

export function resampleTo16k(input: Float32Array, sampleRate: number) {
  if (sampleRate === 16000) return input.slice();
  const outLen = Math.max(1, Math.round((input.length * 16000) / sampleRate));
  const out = new Float32Array(outLen);
  const step = sampleRate / 16000;
  for (let i = 0; i < outLen; i++) {
    const pos = i * step;
    const left = Math.floor(pos);
    const right = Math.min(input.length - 1, left + 1);
    const mix = pos - left;
    out[i] = input[left] * (1 - mix) + input[right] * mix;
  }
  return out;
}

export function concatPcm(chunks: Float32Array[]) {
  let length = 0;
  for (const chunk of chunks) length += chunk.length;
  const out = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** 16 kHz mono WAV kept in memory. Nothing here is uploaded. */
export function encodeWav(pcm: Float32Array) {
  const bytes = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(bytes);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    const sample = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return new Blob([bytes], { type: "audio/wav" });
}
