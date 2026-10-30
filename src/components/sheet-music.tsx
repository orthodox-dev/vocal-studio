import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { previewMidi, resumeAudio, stopPitchPreview } from "@/lib/audio";
import { dragDurationMs, stepDurationMs } from "@/lib/duration-grid";
import { lyricWords, slideLyricWord } from "@/lib/lyrics";
import { midiToName, type TargetNote } from "@/lib/music";
import { useStore } from "@/lib/store";
import {
  beatsOf,
  clefFor,
  DEFAULT_METER,
  engrave,
  midiAtStep,
  pitchPlacement,
  quarterMsFor,
  spellBeats,
  valueName,
  type Glyph,
  type Meter,
  type NoteValue,
} from "@/lib/notation";

const TOP_BOOTH = 44;
const BOTTOM_BOOTH = 28;
const TREBLE_G_FRACTION = 0.6236606736114273;
const BASS_F_FRACTION = 0.306639886349775;
const TREBLE_ASPECT = 5637.895815 / 15643.702072;
const BASS_ASPECT = 7730.99695 / 8884.599373;

type Look = "booth" | "paper";

type Props = {
  notes: TargetNote[];
  activeIndex?: number;
  manuscript?: boolean;
  title?: string;
  minSystems?: number;
  meter?: Meter;
  /** Quarter-note length in milliseconds. Capture passes the tempo; other pages estimate it. */
  quarterMs?: number;
  pitchGuide?: boolean;
  editable?: boolean;
  onChange?: (notes: TargetNote[]) => void;
  /** Note indexes chosen for an octave shift. Tap toggles one without clearing the others. */
  selected?: readonly number[];
  onToggleSelect?: (index: number) => void;
  /** Chord symbol for each bar, in staff order. */
  chords?: readonly (string | null)[];
  activeBar?: number;
  /** Draw each written note's name on the notehead. Off until the singer asks. */
  noteNames?: boolean;
};

type Placed = { glyph: Glyph; x: number };
type Hit = { sourceIndex: number; x: number; y: number; rest: boolean };
type WordHit = { sourceIndex: number; wordIndex: number; word: string; x: number; y: number };

export function SheetMusic({
  notes,
  activeIndex = -1,
  manuscript = false,
  title,
  minSystems = 1,
  meter = DEFAULT_METER,
  quarterMs,
  pitchGuide = false,
  editable = false,
  onChange,
  selected = [],
  onToggleSelect,
  chords = [],
  activeBar = -1,
  noteNames = false,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const titleId = useId();
  const notesRef = useRef(notes);
  const onChangeRef = useRef(onChange);
  const onToggleSelectRef = useRef(onToggleSelect);
  const stopDrag = useRef<(() => void) | null>(null);
  const [wordDrag, setWordDrag] = useState<{ word: string; x: number; y: number; over: number | null } | null>(null);
  notesRef.current = notes;
  onChangeRef.current = onChange;
  onToggleSelectRef.current = onToggleSelect;
  const selectedSet = new Set(selected);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(280, Math.floor(el.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => stopDrag.current?.(), []);

  const grand = manuscript;
  const gap = grand ? (width < 720 ? 11 : 13) : pitchGuide ? 14 : 12;
  const step = gap / 2;
  const nameW = pitchGuide ? (width < 720 ? 34 : 40) : 0;
  const trebleHeight = grand ? gap * 6.956 : 0;
  const bassHeight = grand ? gap * 3.289 : 0;
  const trebleWidth = trebleHeight * TREBLE_ASPECT;
  const bassWidth = bassHeight * BASS_ASPECT;
  const clefWidth = grand ? Math.max(trebleWidth, bassWidth) : 0;
  const top = grand ? Math.ceil(gap * 3.6) : pitchGuide ? 56 : TOP_BOOTH;
  const between = grand ? gap * 2 : 0;
  const clefX = nameW + (grand ? 18 : pitchGuide ? 0 : 8);
  const timeX = grand ? clefX + clefWidth + 10 : pitchGuide ? clefX + 42 : 52;
  const firstStart = grand ? timeX + 22 : pitchGuide ? timeX + 20 : 74;
  const laterStart = grand ? clefX + clefWidth + 8 : pitchGuide ? clefX + 36 : 50;
  const quarter = quarterMs && quarterMs > 0 ? quarterMs : quarterMsFor(notes);
  const measures = engrave(notes, quarter, meter);
  const clef = clefFor(notes);
  const lyricLine = notes.some((note) => note.lyric);
  const look: Look = manuscript ? "paper" : "booth";
  let rows = packRows(measures, width, firstStart);
  if (manuscript) {
    if (!notes.length) rows = [];
    while (rows.length < Math.max(1, minSystems)) rows.push([[], [], [], []]);
  }
  const widest = Math.max(280, ...rows.map((row, index) => contentEnd(row, index === 0 ? firstStart : laterStart)));
  const lyricDrop = lyricLine ? (grand ? lyricOffsetGrand(notes, step) : lyricOffset(notes, clef, step)) : 0;
  const bottom = grand
    ? lyricLine
      ? Math.max(40, lyricDrop - gap * 8 + 20)
      : 24
    : lyricLine
      ? Math.max(pitchGuide ? 72 : 52, lyricDrop - 6)
      : pitchGuide
        ? 56
        : BOTTOM_BOOTH;
  const staff = gap * 4;
  const system = top + staff + between + (grand ? staff : 0) + bottom;
  const contentWidth = Math.max(width, widest);
  const heading = (title ?? "").trim();
  const shownTitle = heading.length > 48 ? `${heading.slice(0, 47)}…` : heading;
  const titleBand = manuscript && shownTitle ? (width < 720 ? 24 : 36) : 0;
  const height = titleBand + Math.max(system, rows.length * system);
  const canEdit = editable && !!onChange;
  const refStep = grand || clef === "treble" ? pitchPlacement(71).step : pitchPlacement(50).step;
  const sungSteps = new Set(notes.filter((note) => note.midi > 0).map((note) => pitchPlacement(note.midi).step));
  const spoken = notes
    .filter((n) => n.midi > 0)
    .map((n) => {
      const name = `${n.label} ${spellBeats(n.durationMs / quarter).map(valueName).join(" tied to ")}`;
      return n.lyric ? `${name} ${n.lyric}` : name;
    })
    .join(", ");
  const chordSpoken = chords.filter((symbol) => symbol).join(", ");
  const staffStroke = look === "paper" ? "var(--paper-line)" : "var(--muted)";
  const barStroke = look === "paper" ? "var(--paper-ink)" : "var(--fg)";
  const hits: Hit[] = [];
  const wordHits: WordHit[] = [];
  let measureNo = 0;

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>, sourceIndex: number) => {
    if (!canEdit) return;
    const origin = notesRef.current[sourceIndex];
    if (!origin) return;
    event.preventDefault();
    event.stopPropagation();
    stopDrag.current?.();
    const startX = event.clientX;
    const startY = event.clientY;
    const stepPx = step;
    const quarterMs = Math.max(80, quarter);
    const a4 = useStore.getState().settings.a4;
    let mode: "pitch" | "len" | null = null;
    let sounded: number | null = null;
    void resumeAudio();
    const hear = (midi: number, holdMs?: number) => {
      previewMidi(midi, a4, useStore.getState().settings.volume ?? 0.35, holdMs);
    };
    const move = (e: PointerEvent) => {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!mode) {
        if (Math.hypot(dx, dy) < 8) return;
        mode = Math.abs(dy) >= Math.abs(dx) ? "pitch" : "len";
      }
      const current = notesRef.current;
      if (!current[sourceIndex]) return;
      if (mode === "pitch") {
        if (origin.midi <= 0) return;
        const moved = Math.round(-dy / stepPx);
        const midi =
          moved === 0
            ? origin.midi
            : Math.max(36, Math.min(84, midiAtStep(pitchPlacement(origin.midi).step + moved)));
        const delta = midi - origin.midi;
        const glide = origin.glideToMidi ? Math.max(36, Math.min(96, origin.glideToMidi + delta)) : undefined;
        if (sounded !== midi) {
          sounded = midi;
          hear(midi);
        }
        if (current[sourceIndex].midi === midi && (current[sourceIndex].glideToMidi ?? 0) === (glide ?? 0)) return;
        onChangeRef.current?.(
          current.map((note, index) =>
            index === sourceIndex
              ? {
                  ...origin,
                  midi,
                  label: midiToName(midi),
                  glideToMidi: glide,
                  chord: midi === origin.midi ? origin.chord : undefined,
                  chordTones: midi === origin.midi ? origin.chordTones : undefined,
                }
              : note,
          ),
        );
        return;
      }
      const durationMs = dragDurationMs(origin.durationMs, dx, quarterMs);
      if (current[sourceIndex].durationMs === durationMs) return;
      onChangeRef.current?.(current.map((note, index) => (index === sourceIndex ? { ...origin, durationMs } : note)));
    };
    const end = (toggle: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      if (mode === "pitch") stopPitchPreview();
      if (toggle && !mode) onToggleSelectRef.current?.(sourceIndex);
      stopDrag.current = null;
    };
    const up = () => end(true);
    const cancel = () => end(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    stopDrag.current = cancel;
  };

  const nudge = (sourceIndex: number, dir: "pitch" | "len", sign: number) => {
    const origin = notesRef.current[sourceIndex];
    if (!origin || !onChangeRef.current) return;
    if (dir === "pitch") {
      if (origin.midi <= 0) return;
      const midi = Math.max(36, Math.min(84, midiAtStep(pitchPlacement(origin.midi).step + sign)));
      const delta = midi - origin.midi;
      const glide = origin.glideToMidi ? Math.max(36, Math.min(96, origin.glideToMidi + delta)) : undefined;
      onChangeRef.current(
        notesRef.current.map((note, index) =>
          index === sourceIndex
            ? {
                ...origin,
                midi,
                label: midiToName(midi),
                glideToMidi: glide,
                chord: midi === origin.midi ? origin.chord : undefined,
                chordTones: midi === origin.midi ? origin.chordTones : undefined,
              }
            : note,
        ),
      );
      previewMidi(midi, useStore.getState().settings.a4, useStore.getState().settings.volume ?? 0.35, 420);
      return;
    }
    const durationMs = stepDurationMs(origin.durationMs, sign > 0 ? 1 : -1, Math.max(80, quarter));
    onChangeRef.current(notesRef.current.map((note, index) => (index === sourceIndex ? { ...origin, durationMs } : note)));
  };

  const noteIndexAt = (clientX: number, clientY: number) => {
    const nodes = document.elementsFromPoint(clientX, clientY);
    for (const node of nodes) {
      if (!(node instanceof Element)) continue;
      const hostNode = node.closest("[data-note-index]");
      if (!hostNode) continue;
      const index = Number(hostNode.getAttribute("data-note-index"));
      if (Number.isInteger(index)) return index;
    }
    const root = host.current;
    if (!root) return null;
    let bestIndex: number | null = null;
    let bestDist = 52;
    for (const el of root.querySelectorAll("[data-note-index]")) {
      const rect = el.getBoundingClientRect();
      const dist = Math.hypot(clientX - (rect.left + rect.width / 2), clientY - (rect.top + rect.height / 2));
      const index = Number(el.getAttribute("data-note-index"));
      if (!Number.isInteger(index) || dist > bestDist) continue;
      bestDist = dist;
      bestIndex = index;
    }
    return bestIndex;
  };

  const beginWordDrag = (event: ReactPointerEvent<HTMLButtonElement>, sourceIndex: number, wordIndex: number) => {
    if (!canEdit) return;
    const origin = notesRef.current[sourceIndex];
    const word = lyricWords(origin?.lyric)[wordIndex];
    if (!word) return;
    event.preventDefault();
    event.stopPropagation();
    stopDrag.current?.();
    const move = (e: PointerEvent) => {
      const over = noteIndexAt(e.clientX, e.clientY);
      const note = over == null ? null : notesRef.current[over];
      const target = over != null && over !== sourceIndex && note && note.midi > 0 ? over : null;
      setWordDrag({ word, x: e.clientX, y: e.clientY, over: target });
    };
    let done = false;
    const finish = (e: PointerEvent | null) => {
      if (done) return;
      done = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      if (e) {
        const over = noteIndexAt(e.clientX, e.clientY);
        const note = over == null ? null : notesRef.current[over];
        if (over != null && over !== sourceIndex && note && note.midi > 0) {
          onChangeRef.current?.(slideLyricWord(notesRef.current, sourceIndex, wordIndex, over));
        }
      }
      setWordDrag(null);
      if (stopDrag.current === cancel) stopDrag.current = null;
    };
    const up = (e: PointerEvent) => finish(e);
    const cancel = () => finish(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    stopDrag.current = cancel;
  };

  return (
    <div
      ref={host}
      className={`relative w-full min-w-0 overflow-x-auto rounded-3xl border ${
        look === "paper" ? "border-paper-line bg-paper text-paper-ink" : "border-line bg-surface text-fg"
      }`}
    >
      <svg
        role="img"
        aria-labelledby={titleId}
        width={contentWidth}
        height={height}
        viewBox={`0 0 ${contentWidth} ${height}`}
        className="pointer-events-none block max-w-none"
      >
        <title id={titleId}>
          {shownTitle ? `${shownTitle}. ` : ""}
          {meter.beats}/{meter.unit}. {spoken ? `Sheet music: ${spoken}` : "Empty staff"}
          {chordSpoken ? ` Chords: ${chordSpoken}.` : ""}
        </title>
        {titleBand ? (
          <text
            x={contentWidth / 2}
            y={28}
            textAnchor="middle"
            fontFamily="Fraunces, Georgia, serif"
            fontStyle="italic"
            fontSize={width < 720 ? 16 : 20}
            fill="var(--paper-ink)"
          >
            {shownTitle}
          </text>
        ) : null}
        {rows.map((row, rowIndex) => {
          const y0 = titleBand + rowIndex * system;
          const middle = y0 + top + gap * 2;
          const bassMiddle = middle + gap * 6;
          const lineX = grand ? clefX - 6 : pitchGuide ? nameW + 4 : 8;
          const barBottom = grand ? y0 + top + staff + between + staff : y0 + top + staff;
          const startX = rowIndex === 0 ? firstStart : laterStart;
          const placed = placeRow(row, startX, contentWidth - 12, manuscript);
          const lyricY = middle + lyricDrop;
          return (
            <g key={rowIndex}>
              <StaffLines x1={lineX} x2={contentWidth - 8} y={y0 + top} gap={gap} stroke={staffStroke} />
              {grand ? (
                <StaffLines x1={lineX} x2={contentWidth - 8} y={bassMiddle - gap * 2} gap={gap} stroke={staffStroke} />
              ) : null}
              {pitchGuide ? (
                <PitchNames
                  x={nameW - 4}
                  middle={middle}
                  clef={grand ? "treble" : clef}
                  step={step}
                  look={look}
                  sung={sungSteps}
                  minPos={-6}
                  maxPos={6}
                />
              ) : null}
              {grand && pitchGuide ? (
                <PitchNames
                  x={nameW - 4}
                  middle={bassMiddle}
                  clef="bass"
                  step={step}
                  look={look}
                  sung={sungSteps}
                  minPos={-6}
                  maxPos={5}
                />
              ) : null}
              {grand ? (
                <>
                  <Brace x={clefX - 16} y1={y0 + top} y2={barBottom} />
                  <line x1={lineX} x2={lineX} y1={y0 + top} y2={barBottom} stroke={barStroke} strokeWidth={1.2} />
                  <ClefImage kind="treble" x={clefX} anchorY={middle + gap} gap={gap} />
                  <ClefImage kind="bass" x={clefX} anchorY={bassMiddle - gap} gap={gap} />
                </>
              ) : (
                <Clef clef={clef} x={clefX} middle={middle} scale={pitchGuide ? 1.35 : 1} />
              )}
              {rowIndex === 0 ? <Time x={timeX} middle={middle} meter={meter} /> : null}
              {grand && rowIndex === 0 ? <Time x={timeX} middle={bassMiddle} meter={meter} /> : null}
              {placed.map((measure, measureIndex) => {
                const last = rowIndex === rows.length - 1 && measureIndex === placed.length - 1;
                const chordIndex = measureNo;
                measureNo += 1;
                const symbol = chords[chordIndex] || null;
                return (
                  <g key={measureIndex}>
                    {symbol ? (
                      <text
                        x={measure.glyphs[0]?.x ?? lineX + 12}
                        y={y0 + top - 8}
                        fontFamily="Fraunces, Georgia, serif"
                        fontSize="16"
                        fontWeight={chordIndex === activeBar ? 650 : 500}
                        fill={chordIndex === activeBar ? "var(--primary)" : barStroke}
                      >
                        {symbol}
                      </text>
                    ) : null}
                    {measure.glyphs.map((item) => {
                      const restY = grand ? restMiddle(notes, item.glyph.sourceIndex, middle, bassMiddle) : middle;
                      const glyphY = item.glyph.rest
                        ? restY
                        : middle - (pitchPlacement(item.glyph.midi).step - refStep) * step;
                      if (canEdit && item.glyph.sourceIndex >= 0) {
                        hits.push({
                          sourceIndex: item.glyph.sourceIndex,
                          x: item.x,
                          y: glyphY,
                          rest: item.glyph.rest,
                        });
                        if (!item.glyph.tieFrom && !item.glyph.rest) {
                          const words = lyricWords(notes[item.glyph.sourceIndex]?.lyric);
                          const headX = item.x + (item.glyph.sharp ? 7 : 0);
                          wordHits.push(...placeWords(words, headX, lyricY, item.glyph.sourceIndex));
                        }
                      }
                      const written = notes[item.glyph.sourceIndex];
                      const nameLabel = written?.label || midiToName(item.glyph.midi);
                      return (
                        <g key={`${item.glyph.sourceIndex}-${item.x}`}>
                          <NoteGlyph
                            glyph={item.glyph}
                            x={item.x}
                            middle={item.glyph.rest ? restY : middle}
                            clef={clef}
                            step={step}
                            refStep={item.glyph.rest ? undefined : refStep}
                            grand={grand && !item.glyph.rest}
                            active={item.glyph.sourceIndex === activeIndex}
                            selected={selectedSet.has(item.glyph.sourceIndex)}
                            lyric={canEdit || item.glyph.tieFrom ? "" : written?.lyric ?? ""}
                            lyricDrop={item.glyph.rest ? lyricY - restY : lyricDrop}
                            look={look}
                          />
                          {noteNames && !item.glyph.rest && !item.glyph.tieFrom ? (
                            <text
                              x={item.x + (item.glyph.sharp ? 10 : 3)}
                              y={glyphY - 7}
                              textAnchor="middle"
                              fontFamily="Outfit, sans-serif"
                              fontSize="8"
                              fontWeight={600}
                              fill={barStroke}
                              stroke={look === "paper" ? "var(--paper)" : "var(--bg)"}
                              strokeWidth="2.5"
                              paintOrder="stroke"
                            >
                              {nameLabel}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                    {last ? (
                      <line x1={measure.barX - 5} x2={measure.barX - 5} y1={y0 + top} y2={barBottom} stroke={barStroke} strokeWidth={1} />
                    ) : null}
                    <line
                      x1={measure.barX}
                      x2={measure.barX}
                      y1={y0 + top}
                      y2={barBottom}
                      stroke={barStroke}
                      strokeWidth={last ? 3 : 1.2}
                    />
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      {hits.map((hit, index) => {
        const note = notes[hit.sourceIndex];
        const name = note?.midi ? note.label : "rest";
        return (
          <button
            key={`${hit.sourceIndex}-${index}`}
            type="button"
            data-note-index={hit.sourceIndex}
            aria-pressed={selectedSet.has(hit.sourceIndex)}
            aria-label={
              hit.rest
                ? "Rest. Tap to select it. Drag sideways and the length snaps to a whole, half, quarter, eighth, or sixteenth."
                : `${name}. Tap to select it for an octave shift. Drag up or down to change the pitch. Each new pitch plays. Sideways snaps the length to a whole, half, quarter, eighth, or sixteenth.`
            }
            className={`absolute z-10 touch-none rounded-full bg-transparent ${
              selectedSet.has(hit.sourceIndex) || wordDrag?.over === hit.sourceIndex ? "outline outline-2 outline-primary" : ""
            }`}
            style={{ left: hit.x - 16, top: hit.y - 14, width: 32, height: 28 }}
            onPointerDown={(event) => beginDrag(event, hit.sourceIndex)}
            onKeyDown={(event) => {
              if (event.key === "ArrowUp") {
                event.preventDefault();
                nudge(hit.sourceIndex, "pitch", 1);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                nudge(hit.sourceIndex, "pitch", -1);
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                nudge(hit.sourceIndex, "len", 1);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                nudge(hit.sourceIndex, "len", -1);
              }
            }}
          />
        );
      })}
      {wordHits.map((hit) => (
        <button
          key={`${hit.sourceIndex}-${hit.wordIndex}-${hit.word}`}
          type="button"
          data-note-index={hit.sourceIndex}
          aria-label={`Drag ${hit.word} onto another note`}
          className="absolute z-20 -translate-x-1/2 touch-none rounded-md px-1 py-1 text-[13px] leading-none"
          style={{ left: hit.x, top: hit.y - 18 }}
          onPointerDown={(event) => beginWordDrag(event, hit.sourceIndex, hit.wordIndex)}
        >
          {hit.word}
        </button>
      ))}
      {wordDrag ? (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-md bg-surface px-2 py-1 text-sm text-fg shadow"
          style={{ left: wordDrag.x, top: wordDrag.y }}
        >
          {wordDrag.word}
        </div>
      ) : null}
      <p className={`px-4 pb-3 text-sm ${look === "paper" ? "opacity-80" : "text-muted"}`}>
        {manuscript
          ? canEdit
            ? "The page fills in on the beat while you sing or play. Drag a note up or down and it sounds. Drag sideways and the length snaps to a whole, half, quarter, eighth, or sixteenth. Tap a note or a pause, then erase it. Add note and Add pause put a quarter after what you tapped, or at the end. Drag a word onto another note."
            : lyricLine
              ? "Words land under the note you were singing. Play the line, then fix anything that missed."
              : "Treble and bass clefs share the page. Set the time, then sing or play. Notes land on the beat, and words write themselves underneath."
          : lyricLine
            ? "Words under the notes are what was sung. Sing them with the pitches."
            : "Open head, no stem: whole. Open with a stem: half. Filled: quarter. One flag: eighth. Two flags: sixteenth. A dot adds half again."}
      </p>
    </div>
  );
}

function PitchNames({
  x,
  middle,
  clef,
  step,
  look,
  sung,
  minPos = -6,
  maxPos = 6,
}: {
  x: number;
  middle: number;
  clef: "treble" | "bass";
  step: number;
  look: Look;
  sung: Set<number>;
  minPos?: number;
  maxPos?: number;
}) {
  const ref = clef === "treble" ? pitchPlacement(71).step : pitchPlacement(50).step;
  const ink = look === "paper" ? "var(--paper-ink)" : "var(--fg)";
  const accent = look === "paper" ? "var(--mark)" : "var(--primary)";
  const line = look === "paper" ? "var(--paper-line)" : "var(--muted)";
  const positions = Array.from({ length: maxPos - minPos + 1 }, (_, index) => minPos + index);
  return (
    <g>
      {positions.map((pos) => {
        const staffStep = ref + pos;
        const y = middle - pos * step;
        const hot = sung.has(staffStep);
        return (
          <g key={pos}>
            {pos % 2 === 0 ? (
              <line x1={x + 3} x2={x + 12} y1={y} y2={y} stroke={line} strokeWidth={1} />
            ) : null}
            <text
              x={x}
              y={y + 4}
              textAnchor="end"
              fontSize="12"
              fontFamily="Outfit, sans-serif"
              fontWeight={hot ? 650 : 500}
              fill={hot ? accent : ink}
              stroke="none"
            >
              {midiToName(midiAtStep(staffStep))}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function placeWords(words: string[], centerX: number, y: number, sourceIndex: number): WordHit[] {
  if (!words.length) return [];
  const widths = words.map((word) => Math.max(28, word.length * 8 + 8));
  const total = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, words.length - 1) * 4;
  let cursor = centerX - total / 2;
  return words.map((word, wordIndex) => {
    const width = widths[wordIndex];
    const hit = { sourceIndex, wordIndex, word, x: cursor + width / 2, y };
    cursor += width + 4;
    return hit;
  });
}

function StaffLines({ x1, x2, y, gap, stroke }: { x1: number; x2: number; y: number; gap: number; stroke: string }) {
  return (
    <g>
      {Array.from({ length: 5 }, (_, line) => (
        <line key={line} x1={x1} x2={x2} y1={y + line * gap} y2={y + line * gap} stroke={stroke} strokeWidth={1.15} />
      ))}
    </g>
  );
}

function Brace({ x, y1, y2 }: { x: number; y1: number; y2: number }) {
  const mid = (y1 + y2) / 2;
  const span = Math.max(1, y2 - y1);
  return (
    <path
      d={`M ${x + 8} ${y1}
          C ${x - span * 0.06} ${y1 + span * 0.16}, ${x - span * 0.1} ${mid - span * 0.08}, ${x + 1} ${mid}
          C ${x - span * 0.1} ${mid + span * 0.08}, ${x - span * 0.06} ${y2 - span * 0.16}, ${x + 8} ${y2}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
    />
  );
}

function ClefImage({ kind, x, anchorY, gap }: { kind: "treble" | "bass"; x: number; anchorY: number; gap: number }) {
  const treble = kind === "treble";
  const height = (treble ? 6.956 : 3.289) * gap;
  const width = height * (treble ? TREBLE_ASPECT : BASS_ASPECT);
  const y = anchorY - (treble ? TREBLE_G_FRACTION : BASS_F_FRACTION) * height;
  return (
    <image href={treble ? "/clefs/treble.svg" : "/clefs/bass.svg"} x={x} y={y} width={width} height={height} />
  );
}

function restMiddle(notes: TargetNote[], sourceIndex: number, trebleMiddle: number, bassMiddle: number) {
  for (let index = sourceIndex; index >= 0; index--) {
    const midi = notes[index]?.midi ?? 0;
    if (midi > 0) return midi >= 60 ? trebleMiddle : bassMiddle;
  }
  for (let index = sourceIndex + 1; index < notes.length; index++) {
    const midi = notes[index]?.midi ?? 0;
    if (midi > 0) return midi >= 60 ? trebleMiddle : bassMiddle;
  }
  return trebleMiddle;
}

function lyricOffsetGrand(notes: TargetNote[], step: number) {
  const ref = pitchPlacement(71).step;
  let below = step * 16 + 28;
  for (const note of notes) {
    if (!note.lyric || note.midi <= 0) continue;
    const head = -(pitchPlacement(note.midi).step - ref) * step;
    below = Math.max(below, head + 22);
  }
  return below;
}

function grandLedgerSlots(absStep: number) {
  const trebleRef = pitchPlacement(71).step;
  const bassRef = pitchPlacement(50).step;
  const treblePos = absStep - trebleRef;
  const bassPos = absStep - bassRef;
  const spots: number[] = [];
  if (treblePos >= 6) {
    for (let slot = 6; slot <= treblePos; slot += 2) spots.push(slot);
  } else if (bassPos <= -6) {
    for (let slot = -6; slot >= bassPos; slot -= 2) spots.push(slot + (bassRef - trebleRef));
  } else if (treblePos === -6) spots.push(-6);
  return spots;
}

function lyricOffset(notes: TargetNote[], clef: "treble" | "bass", step: number) {
  const ref = clef === "treble" ? pitchPlacement(71).step : pitchPlacement(50).step;
  let below = Math.max(42, step * 4);
  for (const note of notes) {
    if (!note.lyric || note.midi <= 0) continue;
    const pos = pitchPlacement(note.midi).step - ref;
    const head = -pos * step;
    below = Math.max(below, head + 22);
  }
  return below;
}

function glyphWidth(glyph: Glyph) {
  return Math.max(30, beatsOf(glyph.value) * 36) + (glyph.sharp ? 12 : 0);
}

function contentEnd(measures: Glyph[][], startX: number) {
  let x = startX;
  for (const measure of measures) {
    for (const glyph of measure) x += glyphWidth(glyph);
    x += 18;
  }
  return x + 12;
}

function placeRow(measures: Glyph[][], startX: number, innerRight: number, justify = false) {
  const natural = contentEnd(measures, startX);
  const extra = Math.max(0, innerRight - natural);
  const glyphCount = measures.reduce((sum, measure) => sum + measure.length, 0);
  const glyphPad = glyphCount ? (justify ? extra / glyphCount : Math.min(36, extra / glyphCount)) : 0;
  const measurePad = !glyphCount && justify && measures.length ? extra / measures.length : 0;
  const placed: { glyphs: Placed[]; barX: number }[] = [];
  let x = startX;
  for (const measure of measures) {
    const glyphs: Placed[] = [];
    for (const glyph of measure) {
      const w = glyphWidth(glyph) + glyphPad;
      glyphs.push({ glyph, x: x + w / 2 });
      x += w;
    }
    const barX = x + 6 + measurePad;
    placed.push({ glyphs, barX });
    x = barX + 12;
  }
  return placed;
}

function packRows(measures: Glyph[][], maxWidth: number, lead = 72) {
  const rows: Glyph[][][] = [];
  let row: Glyph[][] = [];
  let used = lead;
  const nextLead = Math.max(48, lead - 28);
  for (const measure of measures) {
    const w = measure.reduce((sum, glyph) => sum + glyphWidth(glyph), 18);
    if (row.length && used + w > maxWidth - 8) {
      rows.push(row);
      row = [];
      used = nextLead;
    }
    row.push(measure);
    used += w;
  }
  if (row.length || !rows.length) rows.push(row.length ? row : [[]]);
  return rows;
}

function Clef({ clef, x, middle, scale = 1 }: { clef: "treble" | "bass"; x: number; middle: number; scale?: number }) {
  if (clef === "bass") {
    return (
      <g transform={`translate(${x + 4} ${middle}) scale(${scale})`} fill="currentColor" stroke="currentColor" strokeLinecap="round">
        <path d="M1 -4 C 14 -20 24 -6 16 4 C 10 12 2 10 4 2" fill="none" strokeWidth="2.4" />
        <path d="M6 0 C 12 -6 16 -2 12 2" fill="none" strokeWidth="2" />
        <circle cx="26" cy="-18" r="2.3" stroke="none" />
        <circle cx="26" cy="-6" r="2.3" stroke="none" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${middle}) scale(${scale})`} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 20 C 14 30 20 36 15 42 C 10 48 2 44 5 38" />
      <path d="M14 22 C 14 8 22 4 20 -6 C 18 -18 8 -22 8 -12 C 8 -4 16 -2 16 8" />
      <path d="M16 6 C 22 2 24 -8 16 -14 C 8 -20 4 -10 8 -4 C 12 2 14 8 12 14 C 10 20 8 18 10 12 C 12 6 18 8 16 14" />
    </g>
  );
}

function Time({ x, middle, meter }: { x: number; middle: number; meter: Meter }) {
  const size = meter.beats >= 10 ? 13 : 16;
  return (
    <g fill="currentColor" fontFamily="Fraunces, Georgia, serif" fontSize={size} fontWeight="600" textAnchor="middle">
      <text x={x} y={middle - 1}>
        {meter.beats}
      </text>
      <text x={x} y={middle + 15}>
        {meter.unit}
      </text>
    </g>
  );
}

function inkFor(active: boolean, look: Look) {
  if (!active) return "currentColor";
  return look === "paper" ? "var(--mark)" : "var(--primary)";
}

function NoteGlyph({
  glyph,
  x,
  middle,
  clef,
  step,
  active,
  selected = false,
  lyric,
  lyricDrop,
  look,
  refStep,
  grand = false,
}: {
  glyph: Glyph;
  x: number;
  middle: number;
  clef: "treble" | "bass";
  step: number;
  active: boolean;
  selected?: boolean;
  lyric: string;
  lyricDrop: number;
  look: Look;
  refStep?: number;
  grand?: boolean;
}) {
  if (glyph.rest) return <Rest value={glyph.value} x={x} middle={middle} step={step} active={active} selected={selected} look={look} />;
  const ref = refStep ?? (clef === "treble" ? pitchPlacement(71).step : pitchPlacement(50).step);
  const pos = pitchPlacement(glyph.midi).step - ref;
  const y = middle - pos * step;
  const filled = beatsOf(glyph.value) < 2;
  const stem = glyph.value !== "whole";
  const color = inkFor(active, look);
  const headX = x + (glyph.sharp ? 7 : 0);
  const up = pos < 1;
  const stemX = up ? headX + 6.2 : headX - 6.2;
  const stemEnd = up ? y - 32 : y + 32;
  const glideY =
    glyph.glideToMidi && glyph.glideToMidi > 0
      ? middle - (pitchPlacement(glyph.glideToMidi).step - ref) * step
      : null;
  const ledger = look === "paper" ? "var(--paper-ink)" : "var(--fg)";
  const openFill = look === "paper" ? "var(--paper)" : "var(--surface)";
  const wordFill = look === "paper" ? "var(--paper-ink)" : "var(--fg)";

  return (
    <g stroke={color} fill={color}>
      {(grand ? grandLedgerSlots(pitchPlacement(glyph.midi).step) : ledgerPositions(pos)).map((slot) => (
        <line
          key={slot}
          x1={headX - 12}
          x2={headX + 12}
          y1={middle - slot * step}
          y2={middle - slot * step}
          stroke={ledger}
          strokeWidth={1}
        />
      ))}
      {glyph.sharp ? <Sharp x={headX - 16} y={y} /> : null}
      {selected ? (
        <ellipse cx={headX} cy={y} rx={12} ry={9} fill="none" stroke="var(--primary)" strokeWidth={1.6} />
      ) : null}
      <ellipse
        cx={headX}
        cy={y}
        rx={7.2}
        ry={5}
        transform={`rotate(-20 ${headX} ${y})`}
        fill={filled ? color : openFill}
        stroke={color}
        strokeWidth={1.6}
      />
      {stem ? <line x1={stemX} x2={stemX} y1={y} y2={stemEnd} strokeWidth={1.4} /> : null}
      {glyph.value === "eighth" || glyph.value === "dotted-eighth" || glyph.value === "16th" ? (
        <Flag x={stemX} y={stemEnd} up={up} count={glyph.value === "16th" ? 2 : 1} />
      ) : null}
      {glyph.value === "dotted-eighth" || glyph.value === "dotted-quarter" || glyph.value === "dotted-half" ? (
        <circle cx={headX + 14} cy={pos % 2 === 0 ? y - 4 : y} r={2.1} stroke="none" />
      ) : null}
      {glideY != null && !glyph.tieFrom ? (
        <path
          d={`M ${headX + 10} ${y} C ${headX + 28} ${y} ${headX + 24} ${glideY} ${headX + glyphWidth(glyph) * 0.7} ${glideY}`}
          fill="none"
          stroke={look === "paper" ? "var(--mark)" : "var(--primary)"}
          strokeWidth={1.4}
          strokeDasharray="2 3"
        />
      ) : null}
      {glyph.tieTo ? (
        <path
          d={`M ${headX + 8} ${y + (up ? 8 : -8)} Q ${headX + 22} ${y + (up ? 16 : -16)} ${headX + 34} ${y + (up ? 8 : -8)}`}
          fill="none"
          stroke={color}
          strokeWidth={1.2}
        />
      ) : null}
      {lyric ? (
        <text
          x={headX}
          y={middle + lyricDrop}
          textAnchor="middle"
          fontSize="13"
          fontFamily="Outfit, sans-serif"
          fill={wordFill}
          stroke="none"
        >
          {lyric.length > 14 ? `${lyric.slice(0, 13)}…` : lyric}
        </text>
      ) : null}
    </g>
  );
}

function ledgerPositions(pos: number) {
  const spots: number[] = [];
  if (pos >= 6) {
    for (let slot = 6; slot <= pos; slot += 2) spots.push(slot);
  }
  if (pos <= -6) {
    for (let slot = -6; slot >= pos; slot -= 2) spots.push(slot);
  }
  return spots;
}

function Sharp({ x, y }: { x: number; y: number }) {
  return (
    <g stroke="currentColor" strokeWidth={1.2} fill="none">
      <line x1={x - 3} y1={y - 9} x2={x - 3} y2={y + 8} />
      <line x1={x + 3} y1={y - 8} x2={x + 3} y2={y + 9} />
      <line x1={x - 6} y1={y - 2} x2={x + 6} y2={y - 5} />
      <line x1={x - 6} y1={y + 4} x2={x + 6} y2={y + 1} />
    </g>
  );
}

function Flag({ x, y, up, count }: { x: number; y: number; up: boolean; count: number }) {
  return (
    <g fill="currentColor" stroke="none">
      {Array.from({ length: count }, (_, index) => {
        const tip = up ? y + index * 7 : y - index * 7;
        const sweep = up ? 16 : -16;
        return <path key={index} d={`M ${x} ${tip} C ${x + 12} ${tip + sweep * 0.2} ${x + 14} ${tip + sweep} ${x + 1} ${tip + sweep}`} />;
      })}
    </g>
  );
}

function Rest({
  value,
  x,
  middle,
  step,
  active,
  selected = false,
  look,
}: {
  value: NoteValue;
  x: number;
  middle: number;
  step: number;
  active: boolean;
  selected?: boolean;
  look: Look;
}) {
  const fill = inkFor(active, look);
  const ring = selected ? <circle cx={x} cy={middle} r={16} fill="none" stroke="var(--primary)" strokeWidth={1.6} /> : null;
  const dot = value === "dotted-eighth" || value === "dotted-quarter" || value === "dotted-half";
  const mark = <circle cx={x + 16} cy={middle - 2} r={2.1} fill={fill} />;
  if (value === "whole" || value === "half" || value === "dotted-half") {
    const y = value === "whole" ? middle - step - 3 : middle + 2;
    return (
      <g>
        {ring}
        <rect x={x - 7} y={y} width={14} height={4} fill={fill} />
        {dot ? mark : null}
      </g>
    );
  }
  if (value === "eighth" || value === "dotted-eighth" || value === "16th") {
    return (
      <g fill={fill} stroke={fill}>
        {ring}
        <circle cx={x + 3} cy={middle - 10} r={2.5} />
        <path d={`M ${x + 3} ${middle - 8} C ${x - 4} ${middle - 1} ${x + 4} ${middle + 6} ${x - 1} ${middle + 14}`} fill="none" strokeWidth={1.5} />
        {value === "16th" ? <circle cx={x + 1} cy={middle - 2} r={2.2} /> : null}
        {dot ? mark : null}
      </g>
    );
  }
  return (
    <g>
      {ring}
      <path
        d={`M ${x} ${middle - 14}
            c 7 2 4 7 -1 8
            c 8 1 6 7 0 8
            c 4 4 -2 8 0 11
            c -6 -1 -3 -7 1 -8
            c -7 -1 -8 -7 -1 -8
            c 3 -5 -4 -7 1 -11 z`}
        fill={fill}
      />
      {dot ? mark : null}
    </g>
  );
}

