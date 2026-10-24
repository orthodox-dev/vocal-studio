import { midiToHz, type TargetNote } from "@/lib/music";

let shared: AudioContext | null = null;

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
  if (shared && shared.state !== "closed") void shared.close();
  shared = null;
}

/** Short sung-tone reference: a few harmonics, scheduled on the shared context. */
export function playReference(notes: TargetNote[], a4: number, when: number, gain = 0.35) {
  const ctx = getAudioContext();
  const master = ctx.createGain();
  const level = Number.isFinite(gain) ? gain : 0.35;
  master.gain.value = level;
  master.connect(ctx.destination);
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
        g.gain.exponentialRampToValueAtTime(amp, t + 0.028);
        const releaseAt = t + Math.max(0.06, dur - 0.04);
        g.gain.setValueAtTime(amp, releaseAt);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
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

export function startTone(hz: number, gain = 0.35) {
  const ctx = getAudioContext();
  const master = ctx.createGain();
  const level = Number.isFinite(gain) ? gain : 0.35;
  master.gain.value = level * 0.75;
  master.connect(ctx.destination);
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
