import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { PitchStage, rollMap, stageHeight, type PitchBounds, type StageBag } from "@/components/pitch-stage";
import { previewMidi, resumeAudio, stopPitchPreview } from "@/lib/audio";
import { dragDurationMs, stepDurationMs } from "@/lib/duration-grid";
import { midiToName, totalDuration, type TargetNote } from "@/lib/music";
import { quarterMsFor } from "@/lib/notation";
import { useStore } from "@/lib/store";

type Props = {
  notes: TargetNote[];
  a4: number;
  bag: RefObject<StageBag>;
  showPlayhead: boolean;
  confidenceMin: number;
  bounds: PitchBounds;
  editable: boolean;
  onChange: (notes: TargetNote[]) => void;
  selected?: readonly number[];
  onToggleSelect?: (index: number) => void;
};

function indexAtTime(notes: TargetNote[], t: number) {
  let cursor = 0;
  for (let index = 0; index < notes.length; index++) {
    const end = cursor + notes[index].durationMs;
    if (t < end) return index;
    cursor = end;
  }
  return Math.max(0, notes.length - 1);
}

function reorder(notes: TargetNote[], from: number, to: number) {
  if (from === to || to < 0 || to >= notes.length) return notes;
  const next = notes.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function NoteRoll({
  notes,
  a4,
  bag,
  showPlayhead,
  confidenceMin,
  bounds,
  editable,
  onChange,
  selected = [],
  onToggleSelect,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  const [drop, setDrop] = useState<number | null>(null);
  const onToggleSelectRef = useRef(onToggleSelect);
  onToggleSelectRef.current = onToggleSelect;
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const dropRef = useRef<number | null>(null);
  const drag = useRef<{
    index: number;
    mode: "move" | "len";
    axis: "x" | "y" | null;
    startX: number;
    startY: number;
    origin: TargetNote;
    snapshot: TargetNote[];
    span: number;
    sounded: number | null;
    quarterMs: number;
    end: () => void;
  } | null>(null);

  useEffect(() => () => drag.current?.end(), []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const height = stageHeight(bounds);
  const span = Math.max(1000, bag.current?.span || totalDuration(notes) || 4000);
  const frame = rollMap(width, height, bounds, span);
  const lane = Math.max(32, ((height - frame.padY * 2) / Math.max(1, bounds.max - bounds.min)) * 0.9);

  const commit = (next: TargetNote[]) => onChange(next);

  const hear = (midi: number, holdMs?: number) => {
    previewMidi(midi, a4, useStore.getState().settings.volume ?? 0.35, holdMs);
  };

  const nudge = (index: number, midi: number, durationMs: number) => {
    const current = notesRef.current[index];
    if (!current) return;
    const clamped = current.midi > 0 ? Math.max(bounds.min + 1, Math.min(bounds.max - 1, midi)) : 0;
    const delta = clamped - current.midi;
    commit(
      notesRef.current.map((note, i) => {
        if (i !== index) return note;
        if (note.midi <= 0) return { ...note, durationMs };
        return {
          ...note,
          midi: clamped,
          durationMs,
          glideToMidi: note.glideToMidi ? note.glideToMidi + delta : undefined,
          label: midiToName(clamped),
          chord: clamped === note.midi ? note.chord : undefined,
          chordTones: clamped === note.midi ? note.chordTones : undefined,
        };
      }),
    );
    if (current.midi > 0 && clamped !== current.midi) hear(clamped, 420);
  };

  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>, index: number, mode: "move" | "len") => {
    if (!editable) return;
    event.preventDefault();
    event.stopPropagation();
    const snapshot = notesRef.current.slice();
    void resumeAudio();
    const move = (ev: PointerEvent) => {
      const gesture = drag.current;
      const rect = host.current?.getBoundingClientRect();
      if (!gesture || !rect) return;
      const dx = ev.clientX - gesture.startX;
      const dy = ev.clientY - gesture.startY;
      const map = rollMap(rect.width, rect.height, bounds, gesture.span);
      if (gesture.mode === "len") {
        const durationMs = dragDurationMs(gesture.origin.durationMs, dx, gesture.quarterMs);
        if (notesRef.current[gesture.index]?.durationMs === durationMs) return;
        commit(gesture.snapshot.map((note, i) => (i === gesture.index ? { ...note, durationMs } : note)));
        return;
      }
      if (!gesture.axis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        gesture.axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
      }
      if (gesture.axis === "y" && gesture.origin.midi > 0) {
        const midi = Math.round(map.midiAt(ev.clientY - rect.top));
        const clamped = Math.max(bounds.min + 1, Math.min(bounds.max - 1, midi));
        const delta = clamped - gesture.origin.midi;
        commit(
          gesture.snapshot.map((note, i) =>
            i === gesture.index
              ? {
                  ...note,
                  midi: clamped,
                  glideToMidi: gesture.origin.glideToMidi ? gesture.origin.glideToMidi + delta : undefined,
                  label: midiToName(clamped),
                  chord: clamped === gesture.origin.midi ? gesture.origin.chord : undefined,
                  chordTones: clamped === gesture.origin.midi ? gesture.origin.chordTones : undefined,
                }
              : note,
          ),
        );
        if (gesture.sounded !== clamped) {
          gesture.sounded = clamped;
          hear(clamped);
        }
      }
      if (gesture.axis === "x") {
        const next = indexAtTime(gesture.snapshot, map.tAt(ev.clientX - rect.left));
        dropRef.current = next;
        setDrop(next);
      }
    };
    const up = (event?: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const gesture = drag.current;
      if (gesture?.axis === "y") stopPitchPreview();
      if (gesture?.axis === "x" && dropRef.current != null) {
        commit(reorder(gesture.snapshot, gesture.index, dropRef.current));
      }
      if (event?.type === "pointerup" && gesture && gesture.mode === "move" && !gesture.axis) {
        onToggleSelectRef.current?.(gesture.index);
      }
      if (drag.current === gesture) drag.current = null;
      dropRef.current = null;
      setDrop(null);
    };
    drag.current = {
      index,
      mode,
      axis: mode === "len" ? "x" : null,
      startX: event.clientX,
      startY: event.clientY,
      origin: snapshot[index],
      snapshot,
      span,
      sounded: null,
      quarterMs: quarterMsFor(snapshot),
      end: up,
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  let cursor = 0;
  const placed = notes.map((note, index) => {
    const start = cursor;
    cursor += note.durationMs;
    const x = frame.xOf(start);
    const w = Math.max(16, frame.xOf(cursor) - x);
    const y = note.midi > 0 ? frame.yOf(note.midi) : height / 2;
    return { note, index, x, w, y };
  });

  return (
    <div className="min-w-0">
      <div ref={host} className="relative overflow-hidden rounded-3xl border border-line" style={{ height }}>
        <PitchStage
          notes={notes}
          a4={a4}
          bag={bag}
          showPlayhead={showPlayhead}
          confidenceMin={confidenceMin}
          bounds={bounds}
        />
        {editable
          ? placed.map((item) => (
              <div
                key={`${item.note.label}-${item.index}`}
                role="slider"
                tabIndex={0}
                aria-label={`${item.note.midi ? item.note.label : "Rest"}. Tap to select it for an octave shift. Drag up or down for pitch and you will hear it, sideways to reorder.`}
                aria-pressed={selected.includes(item.index)}
                aria-valuemin={bounds.min}
                aria-valuemax={bounds.max}
                aria-valuenow={item.note.midi}
                className={`absolute touch-none ${selected.includes(item.index) ? "outline outline-2 outline-primary" : ""}`}
                style={{
                  left: item.x,
                  top: item.y - Math.max(lane, 36) / 2,
                  width: Math.max(22, item.w - 2),
                  height: Math.max(lane, 36),
                }}
                onPointerDown={(event) => pointerDown(event, item.index, "move")}
                onKeyDown={(event) => {
                  const note = notesRef.current[item.index];
                  if (!note) return;
                  if (event.key === "ArrowUp") nudge(item.index, note.midi + 1, note.durationMs);
                  if (event.key === "ArrowDown") nudge(item.index, note.midi - 1, note.durationMs);
                  if (event.key === "ArrowRight") {
                    nudge(item.index, note.midi, stepDurationMs(note.durationMs, 1, quarterMsFor(notesRef.current)));
                  }
                  if (event.key === "ArrowLeft") {
                    nudge(item.index, note.midi, stepDurationMs(note.durationMs, -1, quarterMsFor(notesRef.current)));
                  }
                  if (event.key === "Delete" || event.key === "Backspace") {
                    event.preventDefault();
                    commit(notesRef.current.filter((_, i) => i !== item.index));
                  }
                }}
              >
                <div
                  className="absolute inset-y-0 right-0 w-4 cursor-ew-resize"
                  aria-hidden
                  onPointerDown={(event) => pointerDown(event, item.index, "len")}
                />
              </div>
            ))
          : null}
        {drop != null && placed[drop] ? (
          <div className="pointer-events-none absolute bottom-2 top-2 w-0.5 bg-primary" style={{ left: placed[drop].x }} />
        ) : null}
      </div>
      {editable ? (
        <p className="mt-3 text-sm text-muted">
          Length and order live here too. Drag the right edge and the length snaps to a whole, half, quarter, eighth, or sixteenth. Drag sideways to reorder.
        </p>
      ) : null}
    </div>
  );
}
