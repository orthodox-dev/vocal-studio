import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { SheetMusic } from "@/components/sheet-music";
import { Button } from "@/components/ui";
import { closeAudio, getAudioContext, playReference, resumeAudio } from "@/lib/audio";
import { PitchMonitor, SILENT } from "@/lib/monitor";
import { describeHz, todayKey, type TargetNote } from "@/lib/music";
import { segmentMelody, type PitchFrame } from "@/lib/score";
import { useStore } from "@/lib/store";
import { profileFromNotes, voiceExercise, voiceRangeLabel, type VoiceProfile } from "@/lib/voice";

const TAKE_MS = 8000;
const STEPS = [0, 2, 4, 5, 7];
const NAMES = ["Do", "Re", "Mi", "Fa", "Sol"];

function fiveNote(root: number): TargetNote[] {
  return STEPS.map((step, index) => ({
    midi: root + step,
    durationMs: 700,
    label: NAMES[index],
  }));
}

export function VoiceScreen() {
  const a4 = useStore((s) => s.settings.a4);
  const saved = useStore((s) => s.voice);
  const setVoice = useStore((s) => s.setVoice);
  const monitorRef = useRef<PitchMonitor | null>(null);
  const liveRef = useRef(SILENT);
  const history = useRef<PitchFrame[]>([]);
  const phaseRef = useRef<"ready" | "run">("ready");
  const started = useRef(0);
  const stopSong = useRef<(() => void) | null>(null);
  const [phase, setPhase] = useState<"ready" | "run">("ready");
  const [left, setLeft] = useState(TAKE_MS);
  const [name, setName] = useState("—");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [sung, setSung] = useState<TargetNote[] | null>(null);
  const [result, setResult] = useState<VoiceProfile | null>(saved);

  const commit = (notes: TargetNote[], sample: boolean) => {
    const pitch = useStore.getState().settings.a4;
    const { profile, warning: note } = profileFromNotes(notes, pitch, todayKey(), sample);
    setSung(notes);
    setWarning(note);
    if (!profile) {
      setError(note);
      setResult(useStore.getState().voice);
      return;
    }
    setError(null);
    setVoice(profile);
    setResult(profile);
  };

  const finish = () => {
    if (phaseRef.current !== "run") return;
    phaseRef.current = "ready";
    setPhase("ready");
    const { a4: pitch, confidence } = useStore.getState().settings;
    const notes = segmentMelody(history.current, pitch, confidence);
    if (notes.filter((n) => n.midi > 0).length < 4) {
      setSung(notes.length ? notes : null);
      setWarning(null);
      setError("Not enough held notes. Sing do–re–mi–fa–sol, each one steady.");
      return;
    }
    commit(notes, false);
  };

  useEffect(() => {
    const monitor = new PitchMonitor();
    monitor.onFrame = (frame) => {
      liveRef.current = frame;
      if (phaseRef.current !== "run") return;
      const t = performance.now() - started.current;
      const last = history.current[history.current.length - 1];
      if (!last || t - last.tMs >= 40) {
        history.current.push({ tMs: t, hz: frame.freq, confidence: frame.confidence });
      }
    };
    monitorRef.current = monitor;
    const timer = window.setInterval(() => {
      const { a4: pitch, confidence } = useStore.getState().settings;
      const live = liveRef.current;
      if (live.freq > 0 && live.confidence >= confidence) setName(describeHz(live.freq, pitch).name);
      if (phaseRef.current === "run") {
        const remain = TAKE_MS - (performance.now() - started.current);
        setLeft(Math.max(0, remain));
        if (remain <= 0) finish();
      }
    }, 100);
    return () => {
      window.clearInterval(timer);
      monitor.stop();
      stopSong.current?.();
      closeAudio();
    };
  }, []);

  const begin = async () => {
    setError(null);
    setWarning(null);
    history.current = [];
    setSung(null);
    try {
      await resumeAudio();
      await monitorRef.current?.start();
    } catch {
      setError("Microphone stayed closed. Allow it, or try an alto or baritone sample.");
      return;
    }
    started.current = performance.now();
    phaseRef.current = "run";
    setPhase("run");
    setLeft(TAKE_MS);
    setName("—");
  };

  const runSample = async (root: number) => {
    if (phaseRef.current === "run") return;
    stopSong.current?.();
    const notes = fiveNote(root);
    try {
      await resumeAudio();
      const { a4, volume } = useStore.getState().settings;
      stopSong.current = playReference(notes, a4, getAudioContext().currentTime + 0.05, volume ?? 0.35);
    } catch {
      /* the label still lands without sound */
    }
    commit(notes, true);
  };

  const shown = result ?? saved;
  const suggestion = shown ? voiceExercise(shown, a4) : null;

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <h1 className="font-display text-4xl leading-tight md:text-5xl">Find your voice</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Sing do–re–mi–fa–sol anywhere that feels easy. About eight seconds. Cantara names the voice from the center of those notes — bass through soprano — and points at a matching five-note exercise.
      </p>
      <p className="mt-8 font-display text-7xl leading-none">{phase === "run" ? name : "—"}</p>
      <p className="mt-3 text-sm tabular-nums text-muted">
        {phase === "run" ? `${(left / 1000).toFixed(1)}s left` : "Comfortable, not loud"}
      </p>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full origin-left bg-primary"
          style={{ transform: `scaleX(${phase === "run" ? 1 - left / TAKE_MS : shown ? 1 : 0})` }}
        />
      </div>
      {error ? <p className="mt-4 text-sm text-clay">{error}</p> : null}
      {warning && !error ? <p className="mt-4 text-sm text-muted">{warning}</p> : null}

      {sung && sung.length > 0 ? (
        <div className="mt-6">
          <SheetMusic notes={sung} />
        </div>
      ) : null}

      {shown ? (
        <section className="mt-6 rounded-3xl border border-line bg-surface p-5">
          <p className="text-sm text-muted">{shown.sample ? "Sample label" : "From your five notes"}</p>
          <p className="mt-2 font-display text-4xl">{shown.label}</p>
          <p className="mt-2 text-sm text-muted">{shown.blurb}</p>
          <p className="mt-2 text-sm text-muted">Five-note span {voiceRangeLabel(shown, a4)}.</p>
          {suggestion ? (
            <Link to="/practice/$id" params={{ id: suggestion.id }} className="mt-4 inline-flex min-h-11 items-center text-primary">
              Practice {suggestion.name}
            </Link>
          ) : null}
        </section>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-2">
        {phase === "run" ? (
          <Button variant="clay" onClick={finish}>
            Stop
          </Button>
        ) : (
          <Button onClick={() => void begin()}>{shown ? "Sing again" : "Start the scale"}</Button>
        )}
        <Button variant="quiet" onClick={() => void runSample(43)} disabled={phase === "run"}>
          Baritone sample
        </Button>
        <Button variant="quiet" onClick={() => void runSample(57)} disabled={phase === "run"}>
          Alto sample
        </Button>
      </div>
    </div>
  );
}
