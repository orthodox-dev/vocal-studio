import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { closeAudio, getAudioContext, playReference, resumeAudio, startTone } from "@/lib/audio";
import {
  exerciseSpan,
  levelLabel,
  resolveExercise,
  typeLabel,
  type Exercise,
} from "@/lib/exercises";
import { PitchMonitor, SILENT } from "@/lib/monitor";
import {
  centsBetween,
  coachPhrase,
  describeHz,
  formatCents,
  formatClock,
  midiToHz,
  midiToName,
  noteBounds,
  targetAt,
  todayKey,
  totalDuration,
  uid,
} from "@/lib/music";
import { sampleFrames, scoreTake } from "@/lib/score";
import { useStore, type Session } from "@/lib/store";
import { PitchStage, pitchBounds, stageHeight, type StageBag } from "@/components/pitch-stage";
import { SheetMusic } from "@/components/sheet-music";
import { Button } from "@/components/ui";

type Phase = "ready" | "count" | "run" | "preview";

export function PracticeScreen({ id }: { id: string }) {
  const navigate = useNavigate();
  const hydrated = useStore((s) => s.hydrated);
  const dictations = useStore((s) => s.dictations);
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const exercise = useMemo(() => resolveExercise(id, dictations), [id, dictations]);

  if (!hydrated && !exercise) {
    return <p className="px-4 pt-10 text-sm text-muted">Opening the exercise…</p>;
  }
  if (!exercise) {
    return (
      <div className="px-4 pt-10">
        <p className="font-display text-3xl">That exercise isn’t here.</p>
        <Link to="/library" search={{ type: "all", level: "all" }} className="mt-4 inline-block text-primary">
          Back to the library
        </Link>
      </div>
    );
  }

  return (
    <PracticeSession
      key={exercise.id}
      exercise={exercise}
      reference={settings.reference}
      onToggleReference={() => setSettings({ reference: !settings.reference })}
      onDone={(session) => {
        useStore.getState().addSession(session);
        void navigate({ to: "/results/$id", params: { id: session.id } });
      }}
    />
  );
}

function PracticeSession({
  exercise,
  reference,
  onToggleReference,
  onDone,
}: {
  exercise: Exercise;
  reference: boolean;
  onToggleReference: () => void;
  onDone: (session: Session) => void;
}) {
  const settings = useStore((s) => s.settings);
  const span = totalDuration(exercise.notes);
  const bag = useRef<StageBag>({ live: SILENT, history: [], playhead: 0, span });
  const notesRef = useRef(exercise.notes);
  notesRef.current = exercise.notes;
  const phaseRef = useRef<Phase>("ready");
  const audioStart = useRef(0);
  const finished = useRef(false);
  const piano = useRef(0);
  const stopSong = useRef<(() => void) | null>(null);
  const stopTone = useRef<(() => void) | null>(null);
  const monitorRef = useRef<PitchMonitor | null>(null);
  const ring = useRef<number[]>([]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [phase, setPhase] = useState<Phase>("ready");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [count, setCount] = useState(3);
  const [micError, setMicError] = useState<string | null>(null);
  const [readout, setReadout] = useState({
    name: "—",
    centsText: "—",
    coach: "Listening",
    level: 0,
    off: false,
    goal: exercise.notes.find((n) => n.midi > 0)?.label ?? "",
  });

  const setPhaseBoth = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const stopSongNow = () => {
    stopSong.current?.();
    stopSong.current = null;
  };

  const buildSession = (frames: StageBag["history"], sample: boolean): Session => {
    const { settings } = useStore.getState();
    const result = scoreTake(frames, notesRef.current, {
      confidenceMin: settings.confidence,
      a4: settings.a4,
    });
    const now = new Date();
    return {
      id: uid("take"),
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      exerciseType: exercise.type,
      level: exercise.level,
      date: now.toISOString(),
      day: todayKey(now),
      score: result.score,
      maeCents: result.maeCents,
      passRate: result.passRate,
      notesAttempted: result.notesAttempted,
      noteCount: result.noteCount,
      perNote: result.perNote,
      series: result.series,
      lowestHz: result.lowestHz,
      highestHz: result.highestHz,
      empty: result.empty,
      sample,
    };
  };

  useEffect(() => {
    const monitor = new PitchMonitor();
    monitor.onFrame = (frame) => {
      const hz = piano.current > 0 ? piano.current : frame.freq;
      const confidence = piano.current > 0 ? 0.98 : frame.confidence;
      bag.current.live = {
        freq: hz,
        confidence,
        rms: piano.current > 0 ? 0.22 : frame.rms,
      };
      if (phaseRef.current === "run" && bag.current.playhead >= 0) {
        const history = bag.current.history;
        const last = history[history.length - 1];
        if (!last || bag.current.playhead - last.tMs >= 40) {
          history.push({ tMs: bag.current.playhead, hz, confidence });
        }
      }
    };
    monitorRef.current = monitor;
    return () => {
      monitor.stop();
      stopSongNow();
      stopTone.current?.();
      closeAudio();
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const nowPhase = phaseRef.current;
      if ((nowPhase === "run" || nowPhase === "preview") && audioStart.current) {
        const ms = (getAudioContext().currentTime - audioStart.current) * 1000;
        bag.current.playhead = ms;
        if (ms >= bag.current.span) {
          if (nowPhase === "run" && !finished.current) {
            finished.current = true;
            phaseRef.current = "ready";
            setPhase("ready");
            stopSongNow();
            onDoneRef.current(buildSession(bag.current.history, false));
          } else if (nowPhase === "preview") {
            phaseRef.current = "ready";
            setPhase("ready");
            stopSongNow();
            bag.current.playhead = 0;
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [exercise.id]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const live = bag.current.live;
      const { a4, confidence } = useStore.getState().settings;
      const voiced = live.freq > 0 && live.confidence >= Math.min(0.45, confidence);
      if (voiced) {
        ring.current.push(live.freq);
        if (ring.current.length > 5) ring.current.shift();
      } else if (ring.current.length) ring.current.shift();
      const sorted = [...ring.current].sort((a, b) => a - b);
      const hz = sorted.length ? sorted[sorted.length >> 1] : 0;
      let cents: number | null = null;
      let name = "—";
      let goal = "";
      let againstTarget = false;
      if (hz > 0) {
        const described = describeHz(hz, a4);
        name = described.name;
        if (phaseRef.current === "run") {
          const target = targetAt(notesRef.current, bag.current.playhead, a4);
          if (target && target.hz > 0) {
            cents = centsBetween(hz, target.hz);
            goal = target.label;
            againstTarget = true;
          } else {
            cents = described.cents;
            goal = target?.label ?? "";
          }
        } else {
          cents = described.cents;
        }
      }
      let nextIndex = -1;
      if (phaseRef.current === "run" || phaseRef.current === "preview") {
        nextIndex = targetAt(notesRef.current, bag.current.playhead, a4)?.index ?? -1;
      }
      setActiveIndex((prev) => (prev === nextIndex ? prev : nextIndex));
      setReadout({
        name,
        centsText: cents == null ? "—" : formatCents(cents),
        coach: coachPhrase(cents, voiced && hz > 0),
        level: Math.min(1, live.rms * 7),
        off: againstTarget && cents != null && Math.abs(cents) > 50,
        goal,
      });
    }, 80);
    return () => window.clearInterval(timer);
  }, []);

  const armClock = (mode: "run" | "preview") => {
    const { a4, reference: playRef, volume } = useStore.getState().settings;
    const ctx = getAudioContext();
    const when = ctx.currentTime + 0.08;
    audioStart.current = when;
    bag.current.playhead = 0;
    bag.current.span = totalDuration(notesRef.current);
    stopSongNow();
    if (playRef || mode === "preview") stopSong.current = playReference(notesRef.current, a4, when, volume ?? 0.35);
    if (mode === "run") {
      finished.current = false;
      bag.current.history = [];
    }
    setPhaseBoth(mode);
  };

  const begin = async () => {
    setMicError(null);
    try {
      await resumeAudio();
      await monitorRef.current?.start();
    } catch {
      setMicError("Microphone stayed closed. You can still play the notes below, or run a sample take.");
    }
    setPhaseBoth("count");
    setCount(3);
    let n = 3;
    const timer = window.setInterval(() => {
      n -= 1;
      if (n <= 0) {
        window.clearInterval(timer);
        armClock("run");
      } else setCount(n);
    }, 680);
  };

  const preview = async () => {
    try {
      await resumeAudio();
    } catch {
      setMicError("Audio couldn’t start in this browser.");
      return;
    }
    armClock("preview");
  };

  const endEarly = () => {
    if (bag.current.playhead < 800) {
      stopSongNow();
      bag.current.history = [];
      bag.current.playhead = 0;
      setPhaseBoth("ready");
      return;
    }
    if (finished.current) return;
    finished.current = true;
    stopSongNow();
    setPhaseBoth("ready");
    onDoneRef.current(buildSession(bag.current.history, false));
  };

  const runSample = () => {
    const { a4 } = useStore.getState().settings;
    const frames = sampleFrames(notesRef.current, a4);
    onDoneRef.current(buildSession(frames, true));
  };

  const bounds = noteBounds(exercise.notes);
  const keyMin = (bounds?.low ?? 60) - 2;
  const keyMax = (bounds?.high ?? 72) + 2;
  const keys: number[] = [];
  for (let m = keyMin; m <= keyMax; m++) keys.push(m);

  const press = (midi: number) => {
    const { a4, volume } = useStore.getState().settings;
    piano.current = midiToHz(midi, a4);
    stopTone.current?.();
    void resumeAudio().then(() => {
      if (piano.current > 0) stopTone.current = startTone(piano.current, volume ?? 0.35);
    });
  };
  const release = () => {
    piano.current = 0;
    stopTone.current?.();
    stopTone.current = null;
  };

  const busy = phase === "run" || phase === "count" || phase === "preview";

  return (
    <div className="px-4 pt-4 md:px-10 md:pt-8">
      <Link
        to="/library"
        search={{ type: "all", level: "all" }}
        className="inline-flex min-h-11 items-center gap-1 text-sm text-muted"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        Library
      </Link>
      <p className="mt-2 text-sm text-muted">
        {typeLabel(exercise.type)} · {levelLabel(exercise.level)} · {exerciseSpan(exercise)}
      </p>
      <h1 className="mt-1 font-display text-3xl leading-tight md:text-4xl">{exercise.name}</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">{exercise.blurb}</p>

      <div className="mt-5">
        <SheetMusic
          notes={exercise.notes}
          meter={exercise.meter}
          activeIndex={phase === "run" || phase === "preview" ? activeIndex : -1}
        />
      </div>

      <div className="mt-6 grid grid-cols-[1fr_auto] items-end gap-4">
        <div>
          <p className="text-sm text-muted">{phase === "run" && readout.goal ? `Target · ${readout.goal}` : "Your pitch"}</p>
          <p className="font-display text-6xl leading-none md:text-7xl">{readout.name}</p>
          {phase === "run" && exercise.notes[activeIndex]?.lyric ? (
            <p className="mt-2 font-display text-3xl leading-none">{exercise.notes[activeIndex].lyric}</p>
          ) : null}
          <p className={`mt-2 text-lg tabular-nums ${readout.off ? "text-clay" : "text-primary"}`}>{readout.centsText}</p>
          <p className="text-sm text-muted">{readout.coach}</p>
        </div>
        <div className="w-28">
          <p className="text-sm text-muted">Level</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full origin-left bg-primary" style={{ transform: `scaleX(${readout.level})` }} />
          </div>
          <p className="mt-3 text-sm tabular-nums text-muted">
            {phase === "run" || phase === "preview" ? formatClock(Math.max(0, bag.current.playhead)) : formatClock(span)}
          </p>
        </div>
      </div>

      <div
        className="relative mt-5 overflow-hidden rounded-3xl border border-line"
        style={{ height: stageHeight(pitchBounds(exercise.notes)) }}
      >
        <PitchStage
          notes={exercise.notes}
          a4={settings.a4}
          bag={bag}
          showPlayhead={phase === "run" || phase === "preview"}
          confidenceMin={settings.confidence}
          bounds={pitchBounds(exercise.notes)}
        />
        {phase === "count" ? (
          <div className="absolute inset-0 flex items-center justify-center bg-bg">
            <p className="font-display text-7xl">{count}</p>
          </div>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-muted">Brass marks the target. The line is you. Clay means more than 50 cents off.</p>

      {micError ? <p className="mt-3 text-sm text-clay">{micError}</p> : null}

      <div className="mt-5 flex flex-wrap gap-2">
        {phase === "run" ? (
          <Button variant="clay" size="lg" onClick={endEarly}>
            End take
          </Button>
        ) : (
          <Button size="lg" onClick={() => void begin()} disabled={busy}>
            Begin
          </Button>
        )}
        <Button variant="quiet" onClick={() => void preview()} disabled={busy}>
          Hear phrase
        </Button>
        <Button variant="ghost" onClick={runSample} disabled={busy}>
          Sample take
        </Button>
      </div>

      <button
        type="button"
        onClick={onToggleReference}
        className="mt-4 min-h-11 text-left text-sm text-muted"
      >
        Reference tone is {reference ? "on" : "off"} while you sing. {reference ? "Headphones keep it out of the mic." : "Tap to turn it on."}
      </button>

      <div className="mt-4">
        <p className="text-sm text-muted">Or play it</p>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-2">
          {keys.map((midi) => {
            const sharp = midiToName(midi).includes("♯");
            return (
              <button
                key={midi}
                type="button"
                className={`min-h-11 min-w-12 shrink-0 rounded-xl px-2 text-sm ${sharp ? "bg-surface-2 text-muted" : "bg-fg text-ink"}`}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  press(midi);
                }}
                onPointerUp={release}
                onPointerCancel={release}
              >
                {midiToName(midi)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
