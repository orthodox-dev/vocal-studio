import { getAudioContext, resumeAudio } from "@/lib/audio";
import { yinPitch, type PitchEstimate } from "@/lib/yin";

export type LivePitch = PitchEstimate & { rms: number };

export const SILENT: LivePitch = { freq: 0, confidence: 0, rms: 0 };

export class PitchMonitor {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Float32Array<ArrayBuffer> | null = null;
  private timer = 0;
  private stopped = false;
  onFrame: (frame: LivePitch) => void = () => {};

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
    analyser.fftSize = 2048;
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
      const estimate = rms < 0.008 ? { freq: 0, confidence: 0 } : yinPitch(this.buf, ctxNow.sampleRate);
      this.onFrame({ ...estimate, rms });
      this.timer = window.setTimeout(tick, 46);
    };
    tick();
  }

  stop() {
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.source = null;
    this.analyser = null;
    this.buf = null;
  }
}
