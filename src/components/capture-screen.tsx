import { Link, useNavigate } from "@tanstack/react-router";
import { Mic, Play, Square, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { alignTakeToBeat, shiftTimes } from "@/lib/beat-align";
import { closeAudio, getAudioContext, isClickTone, playReference, previewMidi, resumeAudio, startCountIn, startMetronome } from "@/lib/audio";
import { HarmonyPanel } from "@/components/harmony-panel";
import { NoteRoll } from "@/components/note-roll";
import { SheetMusic } from "@/components/sheet-music";
import { pitchBounds, type StageBag } from "@/components/pitch-stage";
import { Button, Chip } from "@/components/ui";
import { dropLeadingRests, eraseWhere, insertEvent, nextNotePitch } from "@/lib/line-edit";
import { applyLyrics, createLyricEar, lyricSupport, splitNotesAtWords, type HeardWord, type LyricEar } from "@/lib/lyrics";
import { LYRIC_LANGS, openWhisperEar, preloadWhisper, whisperIsolated, type LyricLang } from "@/lib/whisper-ear";
import { PitchMonitor, SILENT } from "@/lib/monitor";
import { describeHz, hzToMidi, midiToName, targetAt, todayKey, totalDuration, uid, type TargetNote } from "@/lib/music";
import { barOfNote, lineHarmony, nameChord, type NamedChord } from "@/lib/chords";
import { shiftOctave } from "@/lib/octave";
import { DEFAULT_METER, METER_CHOICES, meterKey, parseMeter, type Meter } from "@/lib/notation";
import { quarterMsForTempo, transcribeLine } from "@/lib/transcribe";
import { useStore } from "@/lib/store";
import { comfortFor, type VoiceType } from "@/lib/voice";

type CaptureSource = "voice" | "guitar" | "piano";

const SOURCES: { id: CaptureSource; label: string }[] = [
  { id: "voice", label: "Voice" },
  { id: "guitar", label: "Guitar" },
  { id: "piano", label: "Piano" },
];

const VOICE_TYPES: VoiceType[] = ["bass", "baritone", "tenor", "alto", "mezzo", "soprano"];

function captureGrid(source: CaptureSource, voiceType: VoiceType, bpm: number, meter: Meter) {
  if (source !== "voice") return { bpm, meter, kind: "instrument" as const };
  const comfort = comfortFor(voiceType);
  return { bpm, meter, kind: "voice" as const, range: { low: comfort.low, high: comfort.high } };
}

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
  const metroRef = useRef<ReturnType<typeof startMetronome> | null>(null);
  const metroOnRef = useRef(false);
  const recordAtRef = useRef(0);
  const meterRef = useRef(DEFAULT_METER);
  const bpmRef = useRef(80);
  const sourceRef = useRef<CaptureSource>("voice");
  const voiceTypeRef = useRef<VoiceType>("tenor");
  const clickWindows = useRef<number[]>([]);
  const started = useRef(0);
  const monitorRef = useRef<PitchMonitor | null>(null);
  const [phase, setPhase] = useState<"idle" | "count" | "rec">("idle");
  const [bpm, setBpm] = useState(80);
  const [tempo, setTempo] = useState(80);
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
  const [picked, setPicked] = useState<number[]>([]);
  const [octaveNote, setOctaveNote] = useState<string | null>(null);
  const [liveChord, setLiveChord] = useState<NamedChord | null>(null);
  const [source, setSource] = useState<CaptureSource>("voice");
  const [voiceType, setVoiceType] = useState<VoiceType>("tenor");
  const [showChords, setShowChords] = useState(true);
  const [showNames, setShowNames] = useState(false);
  const hydrated = useStore((s) => s.hydrated);
  const voiceReady = useRef(false);
  sourceRef.current = source;
  voiceTypeRef.current = voiceType;
  const earRef = useRef<LyricEar | null>(null);
  const lineRef = useRef<TargetNote[]>([]);
  const takeRef = useRef(0);
  const alignShift = useRef(0);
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
    if (!whisperIsolated()) return;
    let live = true;
    setLyricNote("Loading the speech model on this device…");
    void preloadWhisper().then(
      () => {
        if (!live) return;
        setLyricNote((current) => (current === "Loading the speech model on this device…" ? null : current));
      },
      () => {
        if (live) setLyricNote("The speech model didn’t start. You can still type a word under each note.");
      },
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const monitor = new PitchMonitor();
    monitor.chords = sourceRef.current !== "voice";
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
            tones: bleed ? undefined : frame.tones,
          });
        }
      }
    };
    monitorRef.current = monitor;
    const paint = () => {
      if (phaseRef.current !== "rec") return;
      const { a4, confidence } = useStore.getState().settings;
      const aligned = alignTakeToBeat(bag.current.history, bpmRef.current, confidence);
      alignShift.current = aligned.shiftMs;
      const next = placeWords(
        transcribeLine(
          aligned.frames,
          a4,
          confidence,
          captureGrid(sourceRef.current, voiceTypeRef.current, bpmRef.current, meterRef.current),
        ),
        shiftTimes(earRef.current?.words() ?? [], aligned.shiftMs),
      );
      setLiveNotes((prev) => (sameLine(prev, next) ? prev : next));
    };
    paintRef.current = paint;
    const label = window.setInterval(() => {
      const { a4, confidence } = useStore.getState().settings;
      const live = bag.current.live;
      const named = phaseRef.current === "rec" && live.tones?.length ? nameChord(live.tones) : null;
      setLiveChord((prev) => {
        if (!named) return prev ? null : prev;
        return prev?.symbol === named.symbol ? prev : named;
      });
      if (named) {
        setNoteName(named.symbol);
        setFocusMidi(named.tones[0] ?? null);
      } else if (live.freq > 0 && live.confidence >= confidence) {
        setNoteName(describeHz(live.freq, a4).name);
        setFocusMidi(Math.round(hzToMidi(live.freq, a4)));
      } else if (phaseRef.current === "rec") setNoteName("…");
      if (phaseRef.current === "rec") paint();
    }, 90);
    return () => {
      window.clearInterval(label);
      countInRef.current?.();
      metroRef.current?.cancel();
      monitor.stop();
      stopPlay.current?.();
      if (playRaf.current) cancelAnimationFrame(playRaf.current);
      closeAudio();
    };
  }, []);

  useEffect(() => {
    if (monitorRef.current) monitorRef.current.chords = source !== "voice";
  }, [source]);

  useEffect(() => {
    if (!hydrated || voiceReady.current) return;
    voiceReady.current = true;
    const stored = useStore.getState().voice;
    if (stored?.type) setVoiceType(stored.type);
  }, [hydrated]);

  const placeWords = (notes: TargetNote[], words: HeardWord[]) => {
    if (!notes.length) return notes;
    if (sourceRef.current !== "voice") return applyLyrics(notes, words);
    const atom = quarterMsForTempo(bpmRef.current, meterRef.current) / 4;
    return splitNotesAtWords(notes, words, atom);
  };

  const openMetronome = (startAt?: number) => {
    metroRef.current?.cancel();
    metroRef.current = startMetronome({
      startAt,
      getBeats: () => meterRef.current.beats,
      getBpm: () => bpmRef.current,
      getVolume: () => useStore.getState().settings.volume ?? 0.35,
      volumeAt: (time) => {
        const base = useStore.getState().settings.volume ?? 0.35;
        const recording = phaseRef.current === "rec" || (recordAtRef.current > 0 && time >= recordAtRef.current - 0.01);
        return recording ? base * 0.4 : base;
      },
      onBeat: (beat) => {
        if (phaseRef.current !== "count") return;
        const now = getAudioContext().currentTime;
        if (recordAtRef.current && now > recordAtRef.current + 0.08) return;
        setCountBeat(beat);
      },
      onSchedule: (audioTime) => {
        const recording =
          phaseRef.current === "rec" || (recordAtRef.current > 0 && audioTime >= recordAtRef.current - 0.02);
        if (!recording) return;
        const delay = (audioTime - getAudioContext().currentTime) * 1000;
        clickWindows.current.push(performance.now() + delay);
      },
    });
  };

  const closeMetronome = () => {
    metroRef.current?.cancel();
    metroRef.current = null;
  };

  const start = async () => {
    setError(null);
    setSaved(null);
    setDraft(null);
    setPicked([]);
    setOctaveNote(null);
    setLiveChord(null);
    setLiveNotes([]);
    setEditingId(null);
    setHearing("");
    setPlayIndex(-1);
    stopSample();
    setLyricNote(null);
    earRef.current?.stop();
    earRef.current = null;
    if (!whisperIsolated()) {
      const speech = createLyricEar(
        () => {
          const heard = earRef.current?.words() ?? [];
          setHearing(heard.map((word) => word.word).join(" "));
          if (phaseRef.current === "rec") paintRef.current();
        },
        (reason) => setLyricNote(reason),
        speechLang(lyricLang),
      );
      if (speech) {
        earRef.current = speech;
        speech.start();
        setLyricNote("This phone can’t run the on-device model, so it’s using speech recognition.");
      } else if (!lyricSupport()) {
        setLyricNote("This browser can’t write down words. Type them under the notes after you stop.");
      }
    }
    const takeTempo = Math.min(200, Math.max(40, Math.round(bpm) || tempo));
    setBpm(takeTempo);
    setTempo(takeTempo);
    bpmRef.current = takeTempo;
    setTitle(`Line ${useStore.getState().dictations.length + 1}`);
    takeRef.current += 1;
    alignShift.current = 0;
    bag.current.history = [];
    bag.current.playhead = 0;
    try {
      await resumeAudio();
      await monitorRef.current?.start();
    } catch {
      earRef.current?.stop();
      earRef.current = null;
      setError("Microphone stayed closed. Allow it, then try the capture again.");
      return;
    }
    countInRef.current?.();
    countInRef.current = null;
    clickWindows.current = [];
    const take = takeRef.current;
    const beats = meter.beats;
    meterRef.current = meter;
    bpmRef.current = takeTempo;
    metroOnRef.current = metronome;
    phaseRef.current = "count";
    setPhase("count");
    setCountBeat(1);
    const begin = () => {
      if (takeRef.current !== take || phaseRef.current !== "count") return;
      countInRef.current = null;
      recordAtRef.current = 0;
      const onHeard = () => {
        const heard = earRef.current?.words() ?? [];
        setHearing(heard.map((word) => word.word).join(" "));
        if (phaseRef.current === "rec") {
          paintRef.current();
          return;
        }
        if (!heard.length) return;
        if (!lineRef.current.length) return;
        setDraft(placeWords(lineRef.current, shiftTimes(heard, alignShift.current)));
        setLyricNote(null);
      };
      const ear = whisperIsolated()
        ? openWhisperEar(lyricLang, onHeard, (reason) => setLyricNote(reason))
        : earRef.current;
      if (whisperIsolated()) earRef.current = ear;
      if (ear?.push) monitorRef.current?.tap((samples, rate) => ear.push?.(samples, rate));
      started.current = ear?.start() ?? performance.now();
      if (ear) setLyricNote(null);
      bag.current.history = [];
      bag.current.playhead = 0;
      phaseRef.current = "rec";
      setPhase("rec");
      setCountBeat(0);
    };
    if (metroOnRef.current) {
      if (!metroRef.current) openMetronome();
      const ctx = getAudioContext();
      const beatSec = 60 / Math.min(240, Math.max(40, takeTempo));
      let recordAt = metroRef.current?.nextDownbeat() ?? ctx.currentTime + beats * beatSec;
      const minLead = beats * beatSec - 0.05;
      if (recordAt - ctx.currentTime < minLead) recordAt += beats * beatSec;
      recordAtRef.current = recordAt;
      const timer = window.setTimeout(begin, Math.max(0, (recordAt - ctx.currentTime) * 1000));
      countInRef.current = () => {
        window.clearTimeout(timer);
        recordAtRef.current = 0;
      };
      return;
    }
    const countIn = startCountIn({
      beats,
      bpm: takeTempo,
      volume: useStore.getState().settings.volume ?? 0.35,
      onBeat: (beat) => {
        if (takeRef.current !== take || phaseRef.current !== "count") return;
        setCountBeat(beat);
      },
      onRecord: begin,
    });
    recordAtRef.current = countIn.recordAt;
    countInRef.current = () => {
      countIn.cancel();
      recordAtRef.current = 0;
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
      earRef.current?.stop();
      earRef.current = null;
      monitorRef.current?.untap();
      setLyricNote(null);
      setError(null);
      return;
    }
    if (!metroOnRef.current) closeMetronome();
    clickWindows.current = [];
    monitorRef.current?.untap();
    const history = bag.current.history.slice();
    const ear = earRef.current;
    const take = takeRef.current;
    const { a4, confidence } = useStore.getState().settings;
    const aligned = alignTakeToBeat(history, bpmRef.current, confidence);
    alignShift.current = aligned.shiftMs;
    const pitch = transcribeLine(
      aligned.frames,
      a4,
      confidence,
      captureGrid(sourceRef.current, voiceTypeRef.current, bpmRef.current, meterRef.current),
    );
    lineRef.current = pitch.map((note) => ({ ...note }));
    const sung = placeWords(pitch, shiftTimes(ear?.words() ?? [], aligned.shiftMs));
    const frozen = sung.map((note) => ({ ...note }));
    phaseRef.current = "idle";
    setPhase("idle");
    setLiveNotes([]);
    setPicked([]);
    setOctaveNote(null);
    setLiveChord(null);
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
        setDraft(placeWords(lineRef.current, shiftTimes(heard, alignShift.current)));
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
      updateDictation(editingId, { title: title.trim() || "Untitled line", notes: draft, meter, bpm: tempo });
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
      bpm: tempo,
    });
    setSaved(id);
    setEditingId(id);
  };

  const loadLine = (id: string) => {
    const line = useStore.getState().dictations.find((item) => item.id === id);
    if (!line) return;
    stopSample();
    setDraft(line.notes);
    setPicked([]);
    setOctaveNote(null);
    setTitle(line.title);
    const nextTempo = line.bpm && line.bpm >= 40 && line.bpm <= 200 ? Math.round(line.bpm) : 80;
    setBpm(nextTempo);
    setTempo(nextTempo);
    bpmRef.current = nextTempo;
    setMeter(line.meter ?? DEFAULT_METER);
    meterRef.current = line.meter ?? DEFAULT_METER;
    setEditingId(id);
    setSaved(id);
    setError(null);
    setLyricNote(null);
    bag.current.history = [];
    bag.current.playhead = 0;
    bag.current.span = Math.max(4000, totalDuration(line.notes));
  };

  const commitTempo = (raw: number) => {
    const next = Math.min(200, Math.max(40, Math.round(raw) || 80));
    if (phaseRef.current === "idle" && next !== tempo) {
      setDraft((current) =>
        current?.length
          ? scaleDurations(current, quarterMsForTempo(tempo, meterRef.current), quarterMsForTempo(next, meterRef.current))
          : current,
      );
    }
    bpmRef.current = next;
    setTempo(next);
    setBpm(next);
    if (metroOnRef.current && phaseRef.current === "idle") openMetronome();
  };

  const editLine = (next: readonly TargetNote[]) => {
    const notes = next.slice();
    const previous = draft;
    stopSample();
    setPicked((current) => {
      if (!previous || previous.length !== notes.length) return [];
      const orderChanged = previous.some((note, index) => {
        const at = notes.indexOf(note);
        return at !== -1 && at !== index;
      });
      return orderChanged ? [] : current.filter((index) => index < notes.length);
    });
    setOctaveNote(null);
    setDraft(notes);
    bag.current.span = Math.max(1000, totalDuration(notes));
  };

  const applyOctave = (direction: 1 | -1) => {
    if (!draft?.some((note) => note.midi > 0)) return;
    const result = shiftOctave(draft, direction, picked.length ? picked : undefined);
    if (!result.moved) {
      const pitched = picked.some((index) => (draft[index]?.midi ?? 0) > 0);
      setOctaveNote(
        picked.length && !pitched
          ? "Rests stay put. Tap a pitched note, or clear the selection to move the whole line."
          : direction > 0
            ? "That octave would pass C8, so the line stayed put."
            : "That octave would pass C1, so the line stayed put.",
      );
      return;
    }
    stopSample();
    setOctaveNote(null);
    setDraft(result.notes);
    bag.current.span = Math.max(1000, totalDuration(result.notes));
    const sounded = result.notes.find((note, index) => note.midi > 0 && note.midi !== draft[index]?.midi);
    if (!sounded) return;
    const { a4, volume: gain } = useStore.getState().settings;
    void resumeAudio().then(() => previewMidi(sounded.midi, a4, gain ?? 0.35, 420));
  };

  const addEvent = (kind: "note" | "pause") => {
    if (phaseRef.current !== "idle" || playing) return;
    stopSample();
    const notes = draft ?? [];
    const durationMs = Math.max(40, Math.round(quarterMsForTempo(bpmRef.current, meterRef.current)));
    const comfort = comfortFor(voiceTypeRef.current);
    const fallback = sourceRef.current === "voice" ? Math.round((comfort.low + comfort.high) / 2) : 60;
    const midi = kind === "note" ? nextNotePitch(notes, picked, fallback) : 0;
    const event: TargetNote = { midi, durationMs, label: midi > 0 ? midiToName(midi) : "Rest" };
    const result = insertEvent(notes, picked, event);
    setOctaveNote(null);
    setError(null);
    setDraft(result.notes);
    setPicked([result.index]);
    bag.current.span = Math.max(1000, totalDuration(result.notes));
    if (midi > 0) {
      const { a4, volume: gain } = useStore.getState().settings;
      void resumeAudio().then(() => previewMidi(midi, a4, gain ?? 0.35, 280));
    }
  };

  const erase = (kind: "note" | "pause") => {
    if (phaseRef.current !== "idle" || playing || !draft) return;
    const next = eraseWhere(draft, picked, kind);
    if (next === draft) return;
    editLine(next);
  };

  const toBeatOne = () => {
    if (phaseRef.current !== "idle" || playing || !draft) return;
    const next = dropLeadingRests(draft);
    if (next === draft) return;
    editLine(next);
  };

  const shown = phase === "rec" ? liveNotes : (draft ?? []);
  const quarter = quarterMsForTempo(tempo, meter);
  const harmony = useMemo(() => lineHarmony(shown, quarter, meter), [shown, quarter, meter]);
  const bounds = pitchBounds(shown, phase === "rec" && focusMidi ? [focusMidi] : []);
  const canPlay = phase === "idle" && !!draft?.some((note) => note.midi > 0);
  const canShift = phase === "idle" && !playing && !!draft?.some((note) => note.midi > 0);
  const canEditLine = phase === "idle" && !playing;
  const notePicked = picked.some((index) => (draft?.[index]?.midi ?? 0) > 0);
  const pausePicked = picked.some((index) => draft?.[index] != null && draft[index].midi <= 0);
  const canBeatOne = canEditLine && !!draft?.some((note) => note.midi > 0) && (draft?.[0]?.midi ?? 1) <= 0;
  const canSave = canPlay && !playing;
  const activeIndex = phase === "rec" ? (liveNotes.length ? liveNotes.length - 1 : -1) : playing ? playIndex : -1;
  const activeBar = activeIndex < 0 ? -1 : barOfNote(harmony, activeIndex);
  const volume = settings.volume ?? 0.35;
  const fieldClass = "h-8 rounded-full border border-line bg-surface px-2 text-xs text-fg disabled:opacity-50";
  const hasNotes = shown.some((note) => note.midi > 0);
  const comfort = comfortFor(voiceType);
  let statusText = "Record waits one bar. The whole line snaps back so the first note is on beat one.";
  let statusTone: "muted" | "clay" = "muted";
  if (phase === "count") {
    statusText = `${meterKey(meter)} at ${Math.round(bpm)}. One bar, then beat one.${metronome ? " The metronome keeps going and is not saved." : ""}`;
  } else if (error) {
    statusText = error;
    statusTone = "clay";
  } else if (phase === "rec" && hearing) {
    statusText = `Hearing “${hearing}”.`;
  } else if (phase === "rec") {
    statusText = lyricSupport() ? "Listening for words." : "Listening.";
  } else if (lyricNote) {
    statusText = lyricNote;
  } else if (octaveNote) {
    statusText = octaveNote;
  } else if (canShift && picked.length) {
    statusText = `${picked.length} selected. Erase note or Erase pause removes that kind. Octave moves the pitched notes.`;
  } else if (canShift && draft) {
    statusText = `About ${(totalDuration(draft) / 1000).toFixed(1)}s. Add note or Add pause puts a quarter after the selection, or at the end.`;
  } else if (metronome) {
    statusText = "Metronome stays on until you turn it off. It is not written into the line.";
  }

  const lyricBanner = lyricBannerFor(phase, hearing, lyricNote);

  return (
    <div className="px-4 pt-4 md:px-10 md:pt-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl leading-none">Capture</h1>
        <label className="min-w-0 flex-1" htmlFor="line-title">
          <span className="sr-only">Title</span>
          <input
            id="line-title"
            value={title}
            placeholder="Line title"
            onChange={(event) => setTitle(event.target.value)}
            className="h-8 w-full rounded-full border border-line bg-surface px-3 text-xs text-fg"
          />
        </label>
      </div>
      <p className="mt-2 text-sm text-muted">Sing or play. A late start moves the whole line back to beat one.</p>

      {lyricBanner ? (
        <div
          className={`mt-3 rounded-2xl border px-4 py-3 ${lyricBanner.bad ? "border-clay bg-surface" : "border-primary bg-surface"}`}
          role="status"
          aria-live="polite"
        >
          <p className={`flex items-center gap-2 text-sm font-medium ${lyricBanner.bad ? "text-clay" : "text-primary"}`}>
            {lyricBanner.live ? <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-primary" aria-hidden /> : null}
            {lyricBanner.title}
          </p>
          <p className="mt-1 text-base leading-snug">{lyricBanner.body}</p>
        </div>
      ) : null}

      <div className="capture-bar -mx-4 mt-3 border-b border-line bg-bg px-4 pb-2 md:-mx-10 md:px-10">
        <div className="grid grid-cols-3 gap-1.5">
          {phase === "idle" ? (
            <Button size="sm" className="w-full" onClick={() => void start()}>
              <Mic className="h-3.5 w-3.5" aria-hidden />
              Record
            </Button>
          ) : (
            <Button size="sm" className="w-full" variant="clay" onClick={stop}>
              <Square className="h-3.5 w-3.5" aria-hidden />
              Stop
            </Button>
          )}
          <Button size="sm" className="w-full" variant="quiet" onClick={() => void playSample()} disabled={!canPlay && !playing}>
            {playing ? <Square className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
            {playing ? "Stop" : "Play"}
          </Button>
          <Button size="sm" className="w-full" variant="quiet" onClick={save} disabled={!canSave}>
            Save
          </Button>
        </div>
        {saved || phase === "count" || phase === "rec" ? (
          <div className="mt-1.5 flex items-center gap-2">
            {saved ? (
              <Button size="sm" variant="quiet" onClick={() => void navigate({ to: "/practice/$id", params: { id: saved } })}>
                Practice
              </Button>
            ) : null}
            {phase === "count" ? (
              <p className="font-display text-sm leading-none tabular-nums" aria-live="assertive">
                {countBeat}
              </p>
            ) : null}
            {phase === "rec" ? <p className="font-display text-sm leading-none">{noteName}</p> : null}
          </div>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-sm text-muted">Source</span>
          {SOURCES.map((item) => (
            <Chip
              key={item.id}
              className="min-h-8 px-2 text-xs"
              active={source === item.id}
              aria-pressed={source === item.id}
              disabled={phase !== "idle"}
              onClick={() => {
                if (phaseRef.current !== "idle") return;
                setSource(item.id);
              }}
            >
              {item.label}
            </Chip>
          ))}
          <Button
            size="sm"
            variant={showChords ? "primary" : "ghost"}
            aria-pressed={showChords}
            onClick={() => setShowChords((open) => !open)}
          >
            Chords
          </Button>
        </div>
        {source === "voice" ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <label className="flex h-8 items-center gap-1.5 text-xs" htmlFor="voice-type">
              <span className="shrink-0">Voice</span>
              <select
                id="voice-type"
                aria-label="Voice type"
                value={voiceType}
                disabled={phase !== "idle"}
                onChange={(event) => setVoiceType(event.target.value as VoiceType)}
                className={fieldClass}
              >
                {VOICE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {comfortFor(type).label}
                  </option>
                ))}
              </select>
            </label>
            <p className="shrink-0 text-xs text-muted">{comfort.names}</p>
          </div>
        ) : (
          <p className="shrink-0 text-xs text-muted">Played notes stay where you played them.</p>
        )}

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <label className="flex h-8 items-center gap-1.5 text-xs">
            <span className="shrink-0">Time</span>
            <select
              aria-label="Time signature"
              value={meterKey(meter)}
              disabled={phase !== "idle"}
              onChange={(event) => {
                const next = parseMeter(event.target.value);
                if (phaseRef.current === "idle") {
                  setDraft((current) =>
                    current?.length
                      ? scaleDurations(current, quarterMsForTempo(tempo, meter), quarterMsForTempo(tempo, next))
                      : current,
                  );
                }
                meterRef.current = next;
                setMeter(next);
                if (metroOnRef.current && phaseRef.current === "idle") openMetronome();
              }}
              className={`${fieldClass} min-w-0 flex-1 md:flex-none`}
            >
              {METER_CHOICES.map((choice) => (
                <option key={meterKey(choice)} value={meterKey(choice)}>
                  {meterKey(choice)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex h-8 items-center gap-1.5 text-xs">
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
                if (!Number.isFinite(next)) return;
                setBpm(next);
                if (next >= 40 && next <= 200) commitTempo(next);
              }}
              onBlur={() => commitTempo(bpm)}
              className={`${fieldClass} w-20 min-w-0 flex-1 tabular-nums md:flex-none`}
            />
          </label>
          <Button
            size="sm"
            variant={metronome ? "primary" : "ghost"}
            aria-pressed={metronome}
            onClick={() => {
              const next = !metroOnRef.current;
              metroOnRef.current = next;
              setMetronome(next);
              if (!next) {
                closeMetronome();
                return;
              }
              void resumeAudio().then(() => {
                if (!metroOnRef.current) return;
                if (phaseRef.current === "count" && recordAtRef.current > 0 && !metroRef.current) {
                  openMetronome(recordAtRef.current);
                  return;
                }
                if (!metroRef.current) openMetronome();
              });
            }}
          >
            Metronome
          </Button>
          <label className="flex h-8 items-center gap-1.5 text-xs">
            <span className="shrink-0">Language</span>
            <select
              aria-label="Lyric language"
              value={lyricLang}
              disabled={phase !== "idle"}
              onChange={(event) => setLyricLang(event.target.value as LyricLang)}
              className={`${fieldClass} min-w-0 flex-1 md:flex-none`}
            >
              {LYRIC_LANGS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex h-8 min-w-36 flex-1 items-center gap-2 text-xs">
            <span className="shrink-0">Volume</span>
            <input
              className="min-w-0 flex-1"
              type="range"
              min={0}
              max={1}
              step={0.02}
              aria-label="Volume"
              value={volume}
              onChange={(event) => setSettings({ volume: Number(event.target.value) })}
            />
            <span className="w-10 shrink-0 tabular-nums text-muted">{Math.round(volume * 100)}</span>
          </label>
        </div>
        <p className={`mt-2 text-sm ${statusTone === "clay" ? "text-clay" : "text-muted"}`} aria-live={phase === "count" ? "off" : "polite"}>
          {statusText}
        </p>
      </div>

      <div className="mt-4 lg:flex lg:items-start">
        <div className="min-w-0 flex-1">
        <div className="mb-2 grid grid-cols-4 gap-1">
          <Button size="sm" className="w-full px-1" variant="quiet" onClick={() => applyOctave(-1)} disabled={!canShift} aria-label="Octave down">
            8↓
          </Button>
          <Button size="sm" className="w-full px-1" variant="quiet" onClick={() => applyOctave(1)} disabled={!canShift} aria-label="Octave up">
            8↑
          </Button>
          <Button size="sm" className="w-full px-1" variant="quiet" disabled={!canBeatOne} onClick={toBeatOne} aria-label="Move the first sound to beat one">
            Beat 1
          </Button>
          <Button
            size="sm"
            className="w-full px-1"
            variant={showNames ? "primary" : "quiet"}
            aria-pressed={showNames}
            disabled={!hasNotes}
            onClick={() => setShowNames((open) => !open)}
          >
            Names
          </Button>
          <Button size="sm" className="w-full px-1" variant="quiet" disabled={!canEditLine || !notePicked} onClick={() => erase("note")} aria-label="Erase note">
            − note
          </Button>
          <Button size="sm" className="w-full px-1" variant="quiet" disabled={!canEditLine} onClick={() => addEvent("note")} aria-label="Add note">
            + note
          </Button>
          <Button size="sm" className="w-full px-1" variant="quiet" disabled={!canEditLine || !pausePicked} onClick={() => erase("pause")} aria-label="Erase pause">
            − rest
          </Button>
          <Button size="sm" className="w-full px-1" variant="quiet" disabled={!canEditLine} onClick={() => addEvent("pause")} aria-label="Add pause">
            + rest
          </Button>
          {picked.length ? (
            <Button
              size="sm"
              className="col-span-4 w-full"
              variant="ghost"
              onClick={() => {
                setPicked([]);
                setOctaveNote(null);
              }}
            >
              Clear selection
            </Button>
          ) : null}
        </div>
        <SheetMusic
          manuscript
          noteNames={showNames && hasNotes}
          title={title || "Untitled line"}
          minSystems={1}
          notes={shown}
          meter={meter}
          quarterMs={quarter}
          chords={showChords ? harmony.map((bar) => bar.symbol) : undefined}
          activeBar={activeBar}
          activeIndex={activeIndex}
          editable={phase !== "rec" && !playing && !!draft?.length}
          selected={picked}
          onToggleSelect={(index) => {
            setOctaveNote(null);
            setPicked((current) =>
              current.includes(index) ? current.filter((item) => item !== index) : [...current, index].sort((a, b) => a - b),
            );
          }}
          onChange={editLine}
        />
        </div>
        {showChords ? (
          <HarmonyPanel bars={harmony} activeBar={activeBar} live={liveChord} listening={phase === "rec"} />
        ) : null}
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

      <div className="mt-6">
        <NoteRoll
          notes={shown}
          a4={settings.a4}
          bag={bag}
          showPlayhead={phase === "rec" || playing}
          confidenceMin={settings.confidence}
          bounds={bounds}
          editable={phase !== "rec" && !playing && !!draft?.length}
          selected={picked}
          onToggleSelect={(index) => {
            setOctaveNote(null);
            setPicked((current) =>
              current.includes(index) ? current.filter((item) => item !== index) : [...current, index].sort((a, b) => a - b),
            );
          }}
          onChange={editLine}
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

function scaleDurations(notes: TargetNote[], fromQuarter: number, toQuarter: number) {
  if (!notes.length || !(fromQuarter > 0) || !(toQuarter > 0) || fromQuarter === toQuarter) return notes;
  const scale = toQuarter / fromQuarter;
  return notes.map((note) => ({ ...note, durationMs: Math.max(40, Math.round(note.durationMs * scale)) }));
}

function speechLang(lang: LyricLang) {
  if (lang === "ar") return "ar-SA";
  if (lang === "es") return "es-ES";
  return "en-US";
}

function lyricBannerFor(phase: string, hearing: string, lyricNote: string | null) {
  if (phase === "count") {
    return { title: "Get ready", body: "Words start on beat one.", live: false, bad: false };
  }
  if (phase === "rec") {
    if (lyricNote && !lyricNote.startsWith("Writing") && !lyricNote.startsWith("Loading")) {
      return { title: "Words", body: lyricNote, live: true, bad: true };
    }
    return {
      title: hearing ? "Words coming in" : "Listening for words",
      body: hearing || "Sing the line. Recognized words show here, then land on the notes.",
      live: true,
      bad: false,
    };
  }
  if (!lyricNote) return null;
  const writing = lyricNote.startsWith("Writing") || lyricNote.startsWith("Loading");
  return {
    title: writing ? lyricNote : "Words",
    body: writing ? (hearing || "This stays on the phone.") : lyricNote,
    live: writing,
    bad: !writing,
  };
}

function sameLine(a: TargetNote[], b: TargetNote[]) {
  if (a.length !== b.length) return false;
  return a.every(
    (note, index) =>
      note.midi === b[index].midi &&
      note.durationMs === b[index].durationMs &&
      (note.lyric ?? "") === (b[index].lyric ?? "") &&
      (note.glideToMidi ?? 0) === (b[index].glideToMidi ?? 0) &&
      (note.chord ?? "") === (b[index].chord ?? ""),
  );
}
