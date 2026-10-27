import { getAudioContext, resumeAudio } from "@/lib/audio";
import { hearChord } from "@/lib/chord-ear";
import { yinPitch, type PitchEstimate } from "@/lib/yin";

export type LivePitch = PitchEstimate & { rms: number; tones?: number[] };

export const SILENT: LivePitch = { freq: 0, confidence: 0, rms: 0 };

export class PitchMonitor {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Float32Array<ArrayBuffer> | null = null;
  private timer = 0;
  private stopped = false;
  private tapNode: ScriptProcessorNode | null = null;
  private tapMute: GainNode | null = null;
  onFrame: (frame: LivePitch) => void = () => {};
  /** Capture turns this on so a guitar or piano chord can be named while recording. */
  chords = false;

  /** Copy the mic into a callback. The copy is not played back. */
  tap(onChunk: (samples: Float32Array, sampleRate: number) => void) {
    this.untap();
    const ctx = getAudioContext();
    if (!this.source) return;
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    proc.onaudioprocess = (event) => {
      const data = event.inputBuffer.getChannelData(0);
      onChunk(new Float32Array(data), event.inputBuffer.sampleRate);
    };
    this.source.connect(proc);
    proc.connect(mute);
    mute.connect(ctx.destination);
    this.tapNode = proc;
    this.tapMute = mute;
  }

  untap() {
    this.tapNode?.disconnect();
    this.tapMute?.disconnect();
    this.tapNode = null;
    this.tapMute = null;
  }

  async start() {
    this.stopped = false;
    if (this.analyser) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    if (this.stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const ctx = await resumeAudio();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);
    this.stream = stream;
    this.source = source;
    this.analyser = analyser;
    this.buf = new Float32Array(analyser.fftSize);
    const tick = () => {
      if (this.stopped || !this.analyser || !this.buf) return;
      this.analyser.getFloatTimeDomainData(this.buf);
      let energy = 0;
      for (let i = 0; i < this.buf.length; i += 4) energy += this.buf[i] * this.buf[i];
      const rms = Math.sqrt(energy / (this.buf.length / 4));
      const ctxNow = getAudioContext();
      const estimate = rms < 0.004 ? { freq: 0, confidence: 0 } : yinPitch(this.buf, ctxNow.sampleRate);
      const tones =
        this.chords && rms >= 0.008 && estimate.freq > 0 ? hearChord(this.buf, ctxNow.sampleRate) : undefined;
      this.onFrame({ ...estimate, rms, tones });
      this.timer = window.setTimeout(tick, 46);
    };
    tick();
  }

  stop() {
    this.stopped = true;
    this.untap();
    window.clearTimeout(this.timer);
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.source = null;
    this.analyser = null;
    this.buf = null;
  }
}
