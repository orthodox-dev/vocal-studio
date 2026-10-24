import { Link, useNavigate } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { closeAudio, getAudioContext, isClickTone, playReference, resumeAudio, startCountIn, startMetronome } from "@/lib/audio";
import { NoteRoll } from "@/components/note-roll";
import { SheetMusic } from "@/components/sheet-music";
import { pitchBounds, type StageBag } from "@/components/pitch-stage";
import { Button } from "@/components/ui";
import { applyLyrics, lyricSupport, type LyricEar } from "@/lib/lyrics";
import { LYRIC_LANGS, openWhisperEar, preloadWhisper, whisperIsolated, type LyricLang } from "@/lib/whisper-ear";
import { PitchMonitor, SILENT } from "@/lib/monitor";
import { describeHz, hzToMidi, midiToName, targetAt, todayKey, totalDuration, uid, type TargetNote } from "@/lib/music";
import { DEFAULT_METER, METER_CHOICES, meterKey, parseMeter, type Meter } from "@/lib/notation";
import { segmentMelody } from "@/lib/score";
import { useStore } from "@/lib/store";

export function CaptureScreen() {
  const navigate = useNavigate();
  const settings = useStore((s) => s.settings);
  const dictations = useStore((s) => s.dictations);
  const addDictation = useStore((s) => s.addDictation);
  const updateDictation = useStore((s) => s.updateDictation);
  const removeDictation = useStore((s) => s.removeDictation);
  const setSettings = useStore((s) => s.setSettings);

  const bag = useRef<StageBag>({ live: SILENT, history: [], playhead: 0, span: 8000 });
  const phaseRef = useRef<"idle" | "count" | "rec">("idle");
  const countInRef = useRef<(() => void) | null>(null);
  const metroRef = useRef<(() => void) | null>(null);
  const metroOnRef = useRef(false);
  const meterRef = useRef(DEFAULT_METER);
  const bpmRef = useRef(80);
  const clickWindows = useRef<number[]>([]);
  const started = useRef(0);
  const monitorRef = useRef<PitchMonitor | null>(null);
  const [phase, setPhase] = useState<"idle" | "count" | "rec">("idle");
  const [bpm, setBpm] = useState(80);
  const [countBeat, setCountBeat] = useState(0);
  const [metronome, setMetronome] = useState(false);
  const [noteName, setNoteName] = useState("—");
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TargetNote[] | null>(null);
  const [liveNotes, setLiveNotes] = useState<TargetNote[]>([]);
  const [title, setTitle] = useState("Line 1");
  const [saved, setSaved] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hearing, setHearing] = useState("");
  const [lyricNote, setLyricNote] = useState<string | null>(null);
  const [focusMidi, setFocusMidi] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playIndex, setPlayIndex] = useState(-1);
  const [meter, setMeter] = useState<Meter>(DEFAULT_METER);
  const [lyricLang, setLyricLang] = useState<LyricLang>("en");
  const earRef = useRef<LyricEar | null>(null);
  const lineRef = useRef<TargetNote[]>([]);
  const takeRef = useRef(0);
  const paintRef = useRef<() => void>(() => {});
  const stopPlay = useRef<(() => void) | null>(null);
  const playRaf = useRef(0);

  const stopSample = () => {
    stopPlay.current?.();
    stopPlay.current = null;
    if (playRaf.current) cancelAnimationFrame(playRaf.current);
    playRaf.current = 0;
    setPlaying(false);
    setPlayIndex(-1);
  };

  useEffect(() => {
    preloadWhisper();
    const monitor = new PitchMonitor();
    monitor.onFrame = (frame) => {
      bag.current.live = frame;
      if (phaseRef.current === "rec") {
        const t = performance.now() - started.current;
        bag.current.playhead = t;
        bag.current.span = Math.max(6000, t + 400);
        const now = performance.now();
        clickWindows.current = clickWindows.current.filter((at) => now - at < 120);
        const nearClick = clickWindows.current.some((at) => now > at - 25 && now < at + 70);
        const bleed = nearClick && isClickTone(frame.freq);
        const last = bag.current.history[bag.current.history.length - 1];
        if (!last || t - last.tMs >= 40) {
          bag.current.history.push({
            tMs: t,
            hz: bleed ? 0 : frame.freq,
            confidence: bleed ? 0 : frame.confidence,
          });
        }
      }
    };
    monitorRef.current = monitor;
    const paint = () => {
      if (phaseRef.current !== "rec") return;
      const { a4, confidence } = useStore.getState().settings;
      const next = applyLyrics(segmentMelody(bag.current.history, a4, confidence), earRef.current?.words() ?? []);
      setLiveNotes((prev) => (sameLine(prev, next) ? prev : next));
    };
    paintRef.current = paint;
    const label = window.setInterval(() => {
      const { a4, confidence } = useStore.getState().settings;
      const live = bag.current.live;
      if (live.freq > 0 && live.confidence >= confidence) {
        setNoteName(describeHz(live.freq, a4).name);
        setFocusMidi(Math.round(hzToMidi(live.freq, a4)));
      } else if (phaseRef.current === "rec") setNoteName("…");
      if (phaseRef.current === "rec") paint();
    }, 90);
    return () => {
      window.clearInterval(label);
      countInRef.current?.();
      metroRef.current?.();
      monitor.stop();
      stopPlay.current?.();
      if (playRaf.current) cancelAnimationFrame(playRaf.current);
      closeAudio();
    };
  }, []);

  const start = async () => {
    setError(null);
    setSaved(null);
    setDraft(null);
    setLiveNotes([]);
    setEditingId(null);
    setHearing("");
    setPlayIndex(-1);
    stopSample();
    setLyricNote(lyricSupport() ? null : "This browser can’t write down words. Type them under the notes after you stop.");
    setTitle(`Line ${useStore.getState().dictations.length + 1}`);
    takeRef.current += 1;
    bag.current.history = [];
    bag.current.playhead = 0;
    try {
      await resumeAudio();
      await monitorRef.current?.start();
    } catch {
      setError("Microphone stayed closed. Allow it, then try the capture again.");
      return;
    }
    earRef.current?.stop();
    earRef.current = null;
    countInRef.current?.();
    metroRef.current?.();
    metroRef.current = null;
    clickWindows.current = [];
    const take = takeRef.current;
    const beats = meter.beats;
    const tempo = bpm;
    meterRef.current = meter;
    bpmRef.current = tempo;
    metroOnRef.current = metronome;
    phaseRef.current = "count";
    setPhase("count");
    setCountBeat(1);
    const countIn = startCountIn({
      beats,
      bpm: tempo,
      volume: useStore.getState().settings.volume ?? 0.35,
      onBeat: (beat) => {
        if (takeRef.current !== take || phaseRef.current !== "count") return;
        setCountBeat(beat);
      },
      onRecord: () => {
        if (takeRef.current !== take || phaseRef.current !== "count") return;
        countInRef.current = null;
        const onHeard = () => {
          const heard = earRef.current?.words() ?? [];
          setHearing(heard.map((word) => word.word).join(" "));
          if (phaseRef.current === "rec") {
            paintRef.current();
            return;
          }
          if (!heard.length) return;
          setDraft((current) => {
            const base = current?.some((note) => note.midi > 0) ? current : lineRef.current;
            return base.length ? applyLyrics(base, heard) : current;
          });
          setLyricNote(null);
        };
        const ear = openWhisperEar(lyricLang, onHeard, (reason) => setLyricNote(reason));
        earRef.current = ear;
        if (ear?.push) monitorRef.current?.tap((samples, rate) => ear.push?.(samples, rate));
        started.current = ear?.start() ?? performance.now();
        if (whisperIsolated()) setLyricNote(null);
        bag.current.history = [];
        bag.current.playhead = 0;
        phaseRef.current = "rec";
        setPhase("rec");
        setCountBeat(0);
      },
    });
    if (metronome) {
      const metro = startMetronome({
        startAt: countIn.recordAt,
        getBeats: () => meterRef.current.beats,
        getBpm: () => bpmRef.current,
        getVolume: () => (useStore.getState().settings.volume ?? 0.35) * 0.4,
        onBeat: () => {},
        onSchedule: (audioTime) => {
          const delay = (audioTime - getAudioContext().currentTime) * 1000;
          clickWindows.current.push(performance.now() + delay);
        },
      });
      metroRef.current = () => metro.cancel();
    }
    countInRef.current = () => {
      countIn.cancel();
      metroRef.current?.();
      metroRef.current = null;
    };
  };

  const stop = () => {
    if (phaseRef.current === "count") {
      countInRef.current?.();
      countInRef.current = null;
      clickWindows.current = [];
      phaseRef.current = "idle";
      setPhase("idle");
      setCountBeat(0);
      setLyricNote(null);
      setError(null);
      return;
    }
    metroRef.current?.();
    metroRef.current = null;
    clickWindows.current = [];
    monitorRef.current?.untap();
    const history = bag.current.history.slice();
    const ear = earRef.current;
    const take = takeRef.current;
    const { a4, confidence } = useStore.getState().settings;
    const sung = liveNotes.some((note) => note.midi > 0) ? liveNotes : segmentMelody(history, a4, confidence);
    const frozen = sung.map((note) => ({ ...note }));
    lineRef.current = frozen;
    phaseRef.current = "idle";
    setPhase("idle");
    setLiveNotes([]);
    setDraft(frozen);
    bag.current.span = Math.max(4000, totalDuration(frozen));
    ear?.stop();
    if (!frozen.some((note) => note.midi > 0)) {
      setError("No stable notes yet. Hold each pitch a little longer, then stop.");
      setLyricNote(null);
      return;
    }
    setLyricNote("Writing the words on this device…");
    window.setTimeout(() => {
      void ear?.finish?.().then(() => {
        if (takeRef.current !== take) return;
        const heard = ear?.words() ?? [];
        if (!heard.length) {
          setLyricNote("No words came through. Type a syllable under each note, then save.");
          return;
        }
        setDraft((current) => {
          const base = current?.some((note) => note.midi > 0) ? current : frozen;
          return applyLyrics(base, heard);
        });
        setLyricNote(null);
        setHearing("");
      });
    }, 200);
  };

  const playSample = async () => {
    if (phaseRef.current !== "idle" || !draft?.some((note) => note.midi > 0)) return;
    if (playing) {
      stopSample();
      bag.current.playhead = 0;
      return;
    }
    const notes = draft;
    try {
      await resumeAudio();
    } catch {
      setError("Playback couldn’t start in this browser.");
      return;
    }
    const { a4, volume } = useStore.getState().settings;
    const ctx = getAudioContext();
    const when = ctx.currentTime + 0.05;
    const span = Math.max(400, totalDuration(notes));
    bag.current.history = [];
    bag.current.span = span;
    bag.current.playhead = 0;
    stopPlay.current = playReference(notes, a4, when, volume ?? 0.35);
    setPlaying(true);
    const tick = () => {
      const tMs = (ctx.currentTime - when) * 1000;
      if (tMs >= span) {
        bag.current.playhead = span;
        setPlayIndex(-1);
        setPlaying(false);
        stopPlay.current = null;
        playRaf.current = 0;
        return;
      }
      bag.current.playhead = Math.max(0, tMs);
      const index = targetAt(notes, Math.max(0, tMs), a4)?.index ?? -1;
      setPlayIndex((prev) => (prev === index ? prev : index));
      playRaf.current = requestAnimationFrame(tick);
    };
    playRaf.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    if (!draft?.length) return;
    bag.current.span = Math.max(1000, totalDuration(draft));
    bag.current.history = [];
  }, [draft]);

  const save = () => {
    if (!draft?.some((n) => n.midi > 0)) return;
    if (editingId) {
      updateDictation(editingId, { title: title.trim() || "Untitled line", notes: draft, meter });
      setSaved(editingId);
      return;
    }
    const id = uid("line");
    addDictation({
      id,
      title: title.trim() || "Untitled line",
      created: todayKey(),
      notes: draft,
      meter,
    });
    setSaved(id);
    setEditingId(id);
  };

  const loadLine = (id: string) => {
    const line = useStore.getState().dictations.find((item) => item.id === id);
    if (!line) return;
    stopSample();
    setDraft(line.notes);
    setTitle(line.title);
    setMeter(line.meter ?? DEFAULT_METER);
    setEditingId(id);
    setSaved(id);
    setError(null);
    setLyricNote(null);
    bag.current.history = [];
    bag.current.playhead = 0;
    bag.current.span = Math.max(4000, totalDuration(line.notes));
  };

  const shown = phase === "rec" ? liveNotes : (draft ?? []);
  const bounds = pitchBounds(shown, phase === "rec" && focusMidi ? [focusMidi] : []);
  const canPlay = phase === "idle" && !!draft?.some((note) => note.midi > 0);
  const activeIndex = phase === "rec" ? (liveNotes.length ? liveNotes.length - 1 : -1) : playing ? playIndex : -1;
  const volume = settings.volume ?? 0.35;

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <h1 className="font-display text-4xl leading-tight md:text-5xl">Capture a line</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Sing or play onto the page. Record waits through one bar of the metronome, then the first note lands on beat one. Names sit beside the clef, words land under the notes as you sing, and you can drag a note onto the right pitch after you stop.
      </p>

      <label className="mt-5 block max-w-md" htmlFor="line-title">
        <span className="text-sm text-muted">Title</span>
        <input
          id="line-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-fg"
        />
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {phase === "idle" ? (
          <Button onClick={() => void start()}>Record</Button>
        ) : (
          <Button variant="clay" onClick={stop}>
            Stop
          </Button>
        )}
        <Button variant="quiet" onClick={() => void playSample()} disabled={!canPlay && !playing}>
          {playing ? "Stop play" : "Play"}
        </Button>
        {phase === "rec" ? <p className="font-display text-3xl leading-none">{noteName}</p> : null}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <span className="shrink-0">Time</span>
          <select
            aria-label="Time signature"
            value={meterKey(meter)}
            disabled={phase !== "idle"}
            onChange={(event) => setMeter(parseMeter(event.target.value))}
            className="h-11 rounded-full border border-line bg-surface px-3 text-fg disabled:opacity-50"
          >
            {METER_CHOICES.map((choice) => (
              <option key={meterKey(choice)} value={meterKey(choice)}>
                {meterKey(choice)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <span className="shrink-0">Tempo</span>
          <input
            aria-label="Tempo in beats per minute"
            type="number"
            min={40}
            max={200}
            value={bpm}
            disabled={phase !== "idle"}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next)) setBpm(next);
            }}
            onBlur={() => setBpm((value) => Math.min(200, Math.max(40, Math.round(value) || 80)))}
            className="h-11 w-20 rounded-full border border-line bg-surface px-3 text-fg tabular-nums disabled:opacity-50"
          />
        </label>
        <label className="flex min-h-11 min-w-48 flex-1 items-center gap-3 text-sm">
          <span className="shrink-0">Volume</span>
          <input
            className="w-full"
            type="range"
            min={0}
            max={1}
            step={0.02}
            aria-label="Volume"
            value={volume}
            onChange={(event) => setSettings({ volume: Number(event.target.value) })}
          />
          <span className="w-10 tabular-nums text-muted">{Math.round(volume * 100)}</span>
        </label>
        <div className="flex min-h-11 items-center gap-3 text-sm">
          <span>
            <span className="block">Metronome on the take</span>
            <span className="block text-muted">Quiet clicks while you record. They are not saved.</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={metronome}
            disabled={phase !== "idle"}
            onClick={() => setMetronome((on) => !on)}
            className={`min-h-11 min-w-16 rounded-full px-4 font-medium disabled:opacity-50 ${metronome ? "bg-primary text-ink" : "bg-surface-2 text-muted"}`}
          >
            {metronome ? "On" : "Off"}
          </button>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <span className="shrink-0">Words</span>
          <select
            aria-label="Lyric language"
            value={lyricLang}
            disabled={phase !== "idle"}
            onChange={(event) => setLyricLang(event.target.value as LyricLang)}
            className="h-11 rounded-full border border-line bg-surface px-3 text-fg disabled:opacity-50"
          >
            {LYRIC_LANGS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-2 max-w-prose text-sm text-muted">
        {whisperIsolated()
          ? "Words are recognized on this device with Whisper. The recording is not uploaded."
          : "This page can’t start the on-device recognizer, so the browser’s speech engine is the fallback. Singing may miss."}
      </p>

      {phase === "count" ? (
        <div className="mt-4 flex items-end gap-4">
          <p className="font-display text-6xl leading-none tabular-nums" aria-live="assertive">
            {countBeat}
          </p>
          <p className="pb-1 text-sm text-muted">
            {meterKey(meter)} at {Math.round(bpm)} bpm. One bar of clicks, then beat one.
            {metronome ? " A quieter click keeps going, and it is not saved." : ""}
          </p>
        </div>
      ) : null}
      {hearing && phase === "rec" ? (
        <p className="mt-2 text-sm text-muted">Hearing “{hearing}” — writing it under the note you are on.</p>
      ) : phase === "rec" && lyricSupport() ? (
        <p className="mt-2 text-sm text-muted">Listening for words.</p>
      ) : null}
      {lyricNote && phase !== "rec" ? <p className="mt-2 text-sm text-muted">{lyricNote}</p> : null}
      {error ? <p className="mt-3 text-sm text-clay">{error}</p> : null}

      <div className="mt-4">
        <SheetMusic
          manuscript
          pitchGuide
          title={title || "Untitled line"}
          minSystems={3}
          notes={shown}
          meter={meter}
          activeIndex={activeIndex}
          editable={phase !== "rec" && !playing && !!draft?.length}
          onChange={(next) => {
            stopSample();
            setDraft(next);
            bag.current.span = Math.max(1000, totalDuration(next));
          }}
        />
      </div>

      {phase !== "rec" && shown.some((note) => note.midi > 0) ? (
        <div className="mt-3">
          <p className="text-sm text-muted">
            Words under each note. The microphone fills these while you sing. Type any it missed.
          </p>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {shown.map((note, index) =>
              note.midi > 0 ? (
                <label key={`${index}-${note.midi}-${note.durationMs}`} className="w-24 shrink-0">
                  <span className="block text-center text-sm text-primary">{note.label || midiToName(note.midi)}</span>
                  <input
                    aria-label={`Words on ${note.label || midiToName(note.midi)}`}
                    value={note.lyric ?? ""}
                    placeholder="word"
                    onChange={(event) => {
                      const lyric = event.target.value;
                      setDraft((current) =>
                        (current ?? shown).map((item, itemIndex) => (itemIndex === index ? { ...item, lyric } : item)),
                      );
                    }}
                    className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-2 text-center text-sm text-fg outline-none focus:border-primary"
                  />
                </label>
              ) : null,
            )}
          </div>
        </div>
      ) : null}

      {draft && draft.length > 0 ? (
        <section className="mt-4">
          <p className="text-sm text-muted">About {(totalDuration(draft) / 1000).toFixed(1)}s.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={save}>Save line</Button>
            {saved ? (
              <Button variant="quiet" onClick={() => void navigate({ to: "/practice/$id", params: { id: saved } })}>
                Practice it
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="mt-6">
        <NoteRoll
          notes={shown}
          a4={settings.a4}
          bag={bag}
          showPlayhead={phase === "rec" || playing}
          confidenceMin={settings.confidence}
          bounds={bounds}
          editable={phase !== "rec" && !playing && !!draft?.length}
          onChange={(notes) => {
            stopSample();
            setDraft(notes);
            bag.current.span = Math.max(1000, totalDuration(notes));
          }}
        />
      </div>

      <section className="mt-10">
        <h2 className="font-display text-2xl">Saved lines</h2>
        {dictations.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing saved yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {dictations.map((line) => (
              <li key={line.id} className="flex min-h-14 items-center gap-3 py-3">
                <Link to="/practice/$id" params={{ id: line.id }} className="min-w-0 flex-1">
                  <span className="block truncate">{line.title}</span>
                  <span className="block text-sm text-muted">
                    {line.notes.filter((n) => n.midi > 0).length} notes
                    {line.notes.some((n) => n.lyric) ? " · words" : ""}
                    {line.meter ? ` · ${line.meter.beats}/${line.meter.unit}` : ""} · {line.created}
                  </span>
                </Link>
                <button type="button" className="min-h-11 px-3 text-sm text-primary" onClick={() => loadLine(line.id)}>
                  Edit
                </button>
                <button type="button" className="min-h-11 min-w-11 text-muted" onClick={() => removeDictation(line.id)} aria-label={`Delete ${line.title}`}>
                  <Trash2 className="mx-auto h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function sameLine(a: TargetNote[], b: TargetNote[]) {
  if (a.length !== b.length) return false;
  return a.every(
    (note, index) =>
      note.midi === b[index].midi &&
      note.durationMs === b[index].durationMs &&
      (note.lyric ?? "") === (b[index].lyric ?? "") &&
      (note.glideToMidi ?? 0) === (b[index].glideToMidi ?? 0),
  );
}
