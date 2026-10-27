import { countInSchedule } from "@/lib/count-in";
import { midiToHz, type TargetNote } from "@/lib/music";

let shared: AudioContext | null = null;
let outputTrim: GainNode | null = null;

/**
 * Linear makeup on every tone and click. 3× is +9.5 dB.
 * Streaming playback (Spotify, YouTube) targets about −14 LUFS for a full mix,
 * which is too quiet for one practice tone. A full-scale sine is already about
 * −3 LUFS, so the ceiling here is just under 0 dBFS: the 3× bus feeds a tanh
 * soft clip. At the 35% slider default that is about 2.6× the old level after
 * the clip; at 100% clicks land near −3 dBFS instead of −11 dBFS.
 */
export const OUTPUT_GAIN = 3;

function softClipCurve() {
  const samples = 2048;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x);
  }
  return curve;
}

function outputNode() {
  const ctx = getAudioContext();
  if (outputTrim && outputTrim.context === ctx) return outputTrim;
  const trim = ctx.createGain();
  trim.gain.value = OUTPUT_GAIN;
  const clip = ctx.createWaveShaper();
  clip.curve = softClipCurve();
  clip.oversample = "2x";
  trim.connect(clip);
  clip.connect(ctx.destination);
  outputTrim = trim;
  return trim;
}

export function getAudioContext() {
  if (typeof window === "undefined") {
    throw new Error("Audio is only available in the browser.");
  }
  if (!shared || shared.state === "closed") {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    shared = new Ctor();
  }
  return shared;
}

export async function resumeAudio() {
  const ctx = getAudioContext();
  if (ctx.state !== "running") await ctx.resume();
  return ctx;
}

export function closeAudio() {
  stopPitchPreview();
  if (shared && shared.state !== "closed") void shared.close();
  shared = null;
  outputTrim = null;
}

/** Short sung-tone reference: a few harmonics, scheduled on the shared context. */
export function playReference(notes: TargetNote[], a4: number, when: number, gain = 0.35) {
  const ctx = getAudioContext();
  const master = ctx.createGain();
  const level = Number.isFinite(gain) ? gain : 0.35;
  master.gain.value = level;
  master.connect(outputNode());
  const oscs: OscillatorNode[] = [];
  let t = when;

  for (const note of notes) {
    const dur = note.durationMs / 1000;
    if (note.midi > 0) {
      const hz = midiToHz(note.midi, a4);
      const endHz = note.glideToMidi ? midiToHz(note.glideToMidi, a4) : hz;
      const amps = [0.62, 0.24, 0.12, 0.05];
      amps.forEach((amp, i) => {
        const partial = i + 1;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        const startF = Math.max(40, hz * partial);
        const endF = Math.max(40, endHz * partial);
        osc.frequency.setValueAtTime(startF, t);
        if (Math.abs(endF - startF) > 1) {
          osc.frequency.exponentialRampToValueAtTime(endF, t + Math.max(0.05, dur));
        }
        g.gain.setValueAtTime(0.0001, t);
        if (note.shape === "swell") {
          const mid = t + dur * 0.5;
          g.gain.exponentialRampToValueAtTime(amp, Math.max(t + 0.08, mid));
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        } else if (note.shape === "staccato") {
          g.gain.exponentialRampToValueAtTime(amp, t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.14, Math.max(0.06, dur * 0.4)));
        } else {
          g.gain.exponentialRampToValueAtTime(amp, t + 0.028);
          const releaseAt = t + Math.max(0.06, dur - 0.04);
          g.gain.setValueAtTime(amp, releaseAt);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        }
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.03);
        oscs.push(osc);
      });
    }
    t += dur;
  }

  return () => {
    const now = ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0001, now, 0.02);
    } catch {
      /* context already closed */
    }
    for (const osc of oscs) {
      try {
        osc.stop(now + 0.04);
      } catch {
        /* already stopped */
      }
    }
  };
}

export { countInSchedule } from "@/lib/count-in";

const CLICK_ACCENT = 1568;
const CLICK_BEAT = 1046.5;

/** True when a mic frame is the metronome click rather than a sung or played note. */
export function isClickTone(hz: number) {
  if (!(hz > 0)) return false;
  const near = (tone: number) => Math.abs(1200 * Math.log2(hz / tone)) < 45;
  return near(CLICK_ACCENT) || near(CLICK_BEAT);
}

function scheduleClick(at: number, accent: boolean, volume: number) {
  if (!(volume > 0)) return () => {};
  const ctx = getAudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(accent ? CLICK_ACCENT : CLICK_BEAT, at);
  const peak = Math.max(0.0002, (accent ? 0.28 : 0.16) * volume);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
  osc.connect(gain);
  gain.connect(outputNode());
  osc.start(at);
  osc.stop(at + 0.06);
  return () => {
    try {
      osc.stop();
    } catch {
      /* already stopped */
    }
  };
}

/** One bar of clicks, then `onRecord` at the following beat one. */
export function startCountIn(options: {
  beats: number;
  bpm: number;
  volume?: number;
  onBeat: (beat: number) => void;
  onRecord: () => void;
}) {
  const ctx = getAudioContext();
  const volume = Number.isFinite(options.volume) ? (options.volume ?? 0.35) : 0.35;
  const start = ctx.currentTime + 0.08;
  const { clicks, recordAt } = countInSchedule(options.beats, options.bpm, start);
  const stops: Array<() => void> = [];
  const timers: number[] = [];
  let cancelled = false;
  clicks.forEach((time, index) => {
    stops.push(scheduleClick(time, index === 0, volume));
    const delay = Math.max(0, (time - ctx.currentTime) * 1000);
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) options.onBeat(index + 1);
      }, delay),
    );
  });
  const recordDelay = Math.max(0, (recordAt - ctx.currentTime) * 1000);
  timers.push(
    window.setTimeout(() => {
      if (!cancelled) options.onRecord();
    }, recordDelay),
  );
  return {
    recordAt,
    cancel() {
      if (cancelled) return;
      cancelled = true;
      for (const timer of timers) window.clearTimeout(timer);
      for (const stop of stops) stop();
    },
  };
}

/** Looping practice click. Each bar uses the count-in grid; beat one is the accent. */
export function startMetronome(options: {
  getBeats: () => number;
  getBpm: () => number;
  getVolume: () => number;
  /** Per-click level. When set, it replaces getVolume for that click. */
  volumeAt?: (audioTime: number) => number;
  onBeat: (beat: number) => void;
  /** Audio-clock time of the first beat one. Defaults to a short moment from now. */
  startAt?: number;
  onSchedule?: (audioTime: number) => void;
}) {
  const ctx = getAudioContext();
  let cancelled = false;
  const timers: number[] = [];
  const stops: Array<() => void> = [];
  let downbeat = 0;
  let followingDownbeat = 0;

  const armBar = (startSec: number) => {
    if (cancelled) return;
    const { clicks, recordAt } = countInSchedule(options.getBeats(), options.getBpm(), startSec);
    downbeat = startSec;
    followingDownbeat = recordAt;
    clicks.forEach((time, index) => {
      options.onSchedule?.(time);
      const volume = options.volumeAt ? options.volumeAt(time) : options.getVolume();
      stops.push(scheduleClick(time, index === 0, volume));
      const delay = Math.max(0, (time - ctx.currentTime) * 1000);
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) options.onBeat(index + 1);
        }, delay),
      );
    });
    const nextDelay = Math.max(0, (recordAt - ctx.currentTime) * 1000);
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) armBar(recordAt);
      }, nextDelay),
    );
  };

  armBar(options.startAt ?? ctx.currentTime + 0.08);
  return {
    /** The next beat one that has not already passed. */
    nextDownbeat() {
      const now = ctx.currentTime;
      if (now <= downbeat + 0.03) return downbeat;
      return followingDownbeat;
    },
    cancel() {
      if (cancelled) return;
      cancelled = true;
      for (const timer of timers) window.clearTimeout(timer);
      for (const stop of stops) stop();
    },
  };
}

let pitchPreviewStop: (() => void) | null = null;
let pitchPreviewHz = 0;
let pitchPreviewGen = 0;

/**
 * Hold the sung tone at hz while a note is dragged. A later call retunes it.
 * Pass holdMs for a tap (arrow keys) that releases itself. stopPitchPreview ends a drag.
 */
export function previewPitch(hz: number, gain = 0.35, holdMs?: number) {
  if (!Number.isFinite(hz) || hz < 20) return;
  const same = pitchPreviewStop != null && Math.abs(pitchPreviewHz - hz) < 0.4;
  if (same && holdMs == null) return;
  const gen = ++pitchPreviewGen;
  pitchPreviewStop?.();
  pitchPreviewHz = hz;
  pitchPreviewStop = startTone(hz, gain);
  if (holdMs != null && holdMs > 0) {
    window.setTimeout(() => {
      if (gen === pitchPreviewGen) stopPitchPreview();
    }, holdMs);
  }
}

export function stopPitchPreview() {
  pitchPreviewGen += 1;
  pitchPreviewStop?.();
  pitchPreviewStop = null;
  pitchPreviewHz = 0;
}

/** Hear one written pitch. Resumes audio if the browser has not unlocked it yet. */
export function previewMidi(midi: number, a4: number, gain = 0.35, holdMs?: number) {
  if (!Number.isFinite(midi) || midi <= 0) return;
  const hz = midiToHz(midi, a4);
  const play = () => previewPitch(hz, gain, holdMs);
  const ctx = getAudioContext();
  if (ctx.state === "running") {
    play();
    return;
  }
  void ctx.resume().then(play);
}

export function startTone(hz: number, gain = 0.35) {
  const ctx = getAudioContext();
  const master = ctx.createGain();
  const level = Number.isFinite(gain) ? gain : 0.35;
  master.gain.value = level * 0.75;
  master.connect(outputNode());
  const oscs: OscillatorNode[] = [];
  [1, 2, 3].forEach((partial, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = hz * partial;
    g.gain.value = [0.7, 0.22, 0.1][i] ?? 0.05;
    osc.connect(g);
    g.connect(master);
    osc.start();
    oscs.push(osc);
  });
  return () => {
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(0.0001, now, 0.02);
    for (const osc of oscs) {
      try {
        osc.stop(now + 0.05);
      } catch {
        /* already stopped */
      }
    }
  };
}
