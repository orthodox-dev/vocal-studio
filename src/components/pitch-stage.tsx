import { useEffect, useRef, type RefObject } from "react";
import { centsBetween, midiToName, targetAt, type TargetNote } from "@/lib/music";
import type { PitchFrame } from "@/lib/score";
import type { LivePitch } from "@/lib/monitor";

export type StageBag = {
  live: LivePitch;
  history: PitchFrame[];
  playhead: number;
  span: number;
};

export type PitchBounds = { min: number; max: number };

export const ROLL_GUTTER = 58;

export function pitchBounds(notes: TargetNote[], extra: number[] = []): PitchBounds {
  const midis = [...notes.flatMap((note) => [note.midi, note.glideToMidi ?? 0]), ...extra].filter(
    (midi) => midi > 30 && midi < 96,
  );
  let min = 57;
  let max = 72;
  if (midis.length) {
    min = Math.min(...midis) - 3;
    max = Math.max(...midis) + 3;
  }
  if (max - min < 12) {
    const mid = (min + max) / 2;
    min = Math.floor(mid - 6);
    max = Math.ceil(mid + 6);
  }
  return { min, max };
}

export function stageHeight(bounds: PitchBounds) {
  return Math.min(520, Math.max(268, Math.round((bounds.max - bounds.min) * 16 + 32)));
}

export function rollMap(width: number, height: number, bounds: PitchBounds, span: number) {
  const padY = 16;
  const right = 12;
  const yOf = (midi: number) =>
    padY + (1 - (midi - bounds.min) / (bounds.max - bounds.min)) * (height - padY * 2);
  const xOf = (tMs: number) => ROLL_GUTTER + (Math.max(0, tMs) / span) * Math.max(1, width - ROLL_GUTTER - right);
  const midiAt = (y: number) =>
    bounds.min + (1 - (y - padY) / Math.max(1, height - padY * 2)) * (bounds.max - bounds.min);
  const tAt = (x: number) => ((x - ROLL_GUTTER) / Math.max(1, width - ROLL_GUTTER - right)) * span;
  return { yOf, xOf, midiAt, tAt, padY };
}

type Props = {
  notes: TargetNote[];
  a4: number;
  bag: RefObject<StageBag>;
  showPlayhead: boolean;
  confidenceMin: number;
  bounds: PitchBounds;
};

function cssVar(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

const NATURALS = new Set([0, 2, 4, 5, 7, 9, 11]);

export function PitchStage({ notes, a4, bag, showPlayhead, confidenceMin, bounds }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const notesRef = useRef(notes);
  const boundsRef = useRef(bounds);
  notesRef.current = notes;
  boundsRef.current = bounds;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    let raf = 0;

    const paint = () => {
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      if (width < 8 || height < 8) {
        raf = requestAnimationFrame(paint);
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const primary = cssVar("--primary", "#ffb703");
      const clay = cssVar("--clay", "#ff6b4a");
      const fg = cssVar("--fg", "#16324a");
      const ink = cssVar("--ink", "#16324a");
      const muted = cssVar("--muted", "#3d6d8c");
      const line = cssVar("--line", "#b7dff5");
      const surface = cssVar("--surface", "#fffdf6");
      const surface2 = cssVar("--surface-2", "#ffe9a8");

      ctx.fillStyle = surface;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = surface2;
      ctx.fillRect(0, 0, ROLL_GUTTER - 6, height);

      const list = notesRef.current;
      const state = bag.current;
      const span = Math.max(400, state?.span || 4000);
      const frame = rollMap(width, height, boundsRef.current, span);
      const sung = new Set(list.map((note) => note.midi).filter((midi) => midi > 0));

      const labels: number[] = [];
      for (let midi = Math.ceil(boundsRef.current.min); midi <= Math.floor(boundsRef.current.max); midi++) {
        const pc = ((midi % 12) + 12) % 12;
        if (NATURALS.has(pc) || sung.has(midi)) labels.push(midi);
      }
      const drawn: number[] = [];
      for (const midi of labels) {
        const y = frame.yOf(midi);
        const clash = drawn.findIndex((kept) => Math.abs(frame.yOf(kept) - y) < 14);
        if (clash >= 0) {
          if (sung.has(midi) && !sung.has(drawn[clash])) drawn[clash] = midi;
          continue;
        }
        drawn.push(midi);
      }

      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (const midi of drawn) {
        const y = frame.yOf(midi);
        const mine = sung.has(midi);
        ctx.strokeStyle = mine ? primary : line;
        ctx.globalAlpha = mine ? 0.9 : 0.55;
        ctx.beginPath();
        ctx.moveTo(ROLL_GUTTER - 4, y);
        ctx.lineTo(width - 8, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.font = mine ? "600 13px Outfit, sans-serif" : "12px Outfit, sans-serif";
        ctx.fillStyle = mine ? primary : muted;
        ctx.fillText(midiToName(midi), ROLL_GUTTER - 10, y);
      }
      ctx.textAlign = "left";

      let cursor = 0;
      for (const note of list) {
        const start = cursor;
        cursor += note.durationMs;
        const x = frame.xOf(start);
        const w = Math.max(4, frame.xOf(cursor) - x);
        if (note.midi <= 0) {
          ctx.globalAlpha = 0.35;
          ctx.strokeStyle = muted;
          ctx.setLineDash([3, 3]);
          ctx.strokeRect(x + 1, height / 2 - 8, Math.max(4, w - 4), 16);
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          continue;
        }
        const play = state?.playhead ?? 0;
        const active = showPlayhead && play >= start && play < cursor;
        ctx.globalAlpha = active ? 1 : 0.72;
        if (note.glideToMidi && note.glideToMidi > 0) {
          const y1 = frame.yOf(note.midi);
          const y2 = frame.yOf(note.glideToMidi);
          ctx.beginPath();
          ctx.moveTo(x, y1);
          ctx.lineTo(x + w, y2);
          ctx.lineWidth = 8;
          ctx.lineCap = "round";
          ctx.strokeStyle = primary;
          ctx.stroke();
        } else {
          const y = frame.yOf(note.midi);
          const h = Math.max(14, ((height - frame.padY * 2) / (boundsRef.current.max - boundsRef.current.min)) * 0.86);
          ctx.fillStyle = primary;
          ctx.beginPath();
          ctx.roundRect(x, y - h / 2, Math.max(8, w - 3), h, 6);
          ctx.fill();
          if (w > 36) {
            ctx.fillStyle = ink;
            ctx.font = "600 11px Outfit, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(midiToName(note.midi), x + (w - 3) / 2, y);
            ctx.textAlign = "left";
          }
        }
        ctx.globalAlpha = 1;
      }

      const history = state?.history ?? [];
      ctx.lineWidth = 2.25;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < history.length; i++) {
        const a = history[i - 1];
        const b = history[i];
        if (a.hz <= 0 || b.hz <= 0 || a.confidence < 0.35 || b.confidence < 0.35) continue;
        if (b.tMs - a.tMs > 140) continue;
        const target = targetAt(list, b.tMs, a4);
        let bad = false;
        if (target && target.hz > 0) bad = Math.abs(centsBetween(b.hz, target.hz)) > 50;
        ctx.strokeStyle = bad ? clay : fg;
        ctx.globalAlpha = Math.max(0.45, b.confidence);
        ctx.beginPath();
        const yA = frame.yOf(69 + 12 * Math.log2(a.hz / a4));
        const yB = frame.yOf(69 + 12 * Math.log2(b.hz / a4));
        ctx.moveTo(frame.xOf(a.tMs), yA);
        ctx.lineTo(frame.xOf(b.tMs), yB);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (showPlayhead && state) {
        const x = frame.xOf(state.playhead);
        ctx.strokeStyle = primary;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 6);
        ctx.lineTo(x, height - 6);
        ctx.stroke();
      }

      const live = state?.live;
      if (live && live.freq > 0 && live.confidence >= Math.min(0.35, confidenceMin)) {
        const t = showPlayhead ? state.playhead : span * 0.08;
        const x = showPlayhead ? frame.xOf(Math.max(0, t)) : width - 18;
        const y = frame.yOf(69 + 12 * Math.log2(live.freq / a4));
        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = fg;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      raf = requestAnimationFrame(paint);
    };

    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [a4, bag, confidenceMin, showPlayhead]);

  return <canvas ref={canvasRef} className="h-full w-full" aria-hidden />;
}
