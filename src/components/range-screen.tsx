import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { closeAudio, resumeAudio } from "@/lib/audio";
import { Button } from "@/components/ui";
import { suggestScale } from "@/lib/exercises";
import { PitchMonitor, SILENT } from "@/lib/monitor";
import { describeHz, midiToName, todayKey, uid } from "@/lib/music";
import { useStore } from "@/lib/store";

const SWEEP_MS = 12000;

export function RangeScreen() {
  const settings = useStore((s) => s.settings);
  const addRange = useStore((s) => s.addRange);
  const monitorRef = useRef<PitchMonitor | null>(null);
  const liveRef = useRef(SILENT);
  const samples = useRef<number[]>([]);
  const phaseRef = useRef<"ready" | "run">("ready");
  const started = useRef(0);
  const [phase, setPhase] = useState<"ready" | "run" | "done">("ready");
  const [left, setLeft] = useState(SWEEP_MS);
  const [name, setName] = useState("—");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ low: number; high: number; mid: number } | null>(null);

  useEffect(() => {
    const monitor = new PitchMonitor();
    monitor.onFrame = (frame) => {
      liveRef.current = frame;
      if (phaseRef.current === "run" && frame.freq > 0 && frame.confidence >= useStore.getState().settings.confidence) {
        samples.current.push(frame.freq);
      }
    };
    monitorRef.current = monitor;
    const timer = window.setInterval(() => {
      const { a4, confidence } = useStore.getState().settings;
      const live = liveRef.current;
      if (live.freq > 0 && live.confidence >= confidence) setName(describeHz(live.freq, a4).name);
      if (phaseRef.current === "run") {
        const remain = SWEEP_MS - (performance.now() - started.current);
        setLeft(Math.max(0, remain));
        if (remain <= 0) finish();
      }
    }, 100);
    return () => {
      window.clearInterval(timer);
      monitor.stop();
      closeAudio();
    };
  }, []);

  const finish = () => {
    if (phaseRef.current !== "run") return;
    phaseRef.current = "ready";
    setPhase("done");
    const sung = [...samples.current].sort((a, b) => a - b);
    if (sung.length < 8) {
      setError("Not enough steady pitch. Try the sweep again, a little louder.");
      setResult(null);
      return;
    }
    const at = (p: number) => sung[Math.min(sung.length - 1, Math.max(0, Math.round((sung.length - 1) * p)))];
    const low = at(0.05);
    const high = at(0.95);
    const mid = at(0.5);
    if (high <= low * 1.02) {
      setError("That stayed on one note. Slide from the bottom of the voice to the top.");
      setResult(null);
      return;
    }
    const now = new Date();
    addRange({
      id: uid("range"),
      date: now.toISOString(),
      day: todayKey(now),
      lowestHz: low,
      highestHz: high,
      tessituraHz: mid,
    });
    setResult({ low, high, mid });
    setError(null);
  };

  const begin = async () => {
    setError(null);
    setResult(null);
    samples.current = [];
    try {
      await resumeAudio();
      await monitorRef.current?.start();
    } catch {
      setError("Microphone stayed closed. Allow it and try the sweep again.");
      return;
    }
    started.current = performance.now();
    phaseRef.current = "run";
    setPhase("run");
    setLeft(SWEEP_MS);
  };

  const a4 = settings.a4;
  const suggestion = result ? suggestScale(result.low, result.high, a4) : null;

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <h1 className="font-display text-4xl leading-tight md:text-5xl">Range sweep</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Twelve seconds. Start at the bottom of an easy voice, slide to the top, then come back down. Don’t push a shout or a whisper.
      </p>
      <p className="mt-8 font-display text-7xl leading-none">{phase === "ready" && !result ? "—" : name}</p>
      <p className="mt-3 text-sm tabular-nums text-muted">
        {phase === "run" ? `${(left / 1000).toFixed(1)}s left` : "Ready when you are"}
      </p>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full origin-left bg-primary"
          style={{ transform: `scaleX(${phase === "run" ? 1 - left / SWEEP_MS : result ? 1 : 0})` }}
        />
      </div>
      {error ? <p className="mt-4 text-sm text-clay">{error}</p> : null}
      {result ? (
        <section className="mt-6 rounded-3xl border border-line bg-surface p-5">
          <p className="text-sm text-muted">Saved for today</p>
          <p className="mt-2 font-display text-4xl">
            {midiToName(69 + 12 * Math.log2(result.low / a4))}
            <span className="text-muted"> – </span>
            {midiToName(69 + 12 * Math.log2(result.high / a4))}
          </p>
          <p className="mt-2 text-sm text-muted">
            Tessitura near {midiToName(69 + 12 * Math.log2(result.mid / a4))}. Outer flickers are ignored.
          </p>
          {suggestion ? (
            <Link to="/practice/$id" params={{ id: suggestion.id }} className="mt-4 inline-block text-primary">
              Practice {suggestion.name}
            </Link>
          ) : null}
        </section>
      ) : null}
      <div className="mt-6">
        {phase === "run" ? (
          <Button variant="clay" onClick={finish}>
            Stop early
          </Button>
        ) : (
          <Button onClick={() => void begin()}>{result ? "Sweep again" : "Start sweep"}</Button>
        )}
      </div>
    </div>
  );
}
