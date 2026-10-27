import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Chip } from "@/components/ui";
import { guitarFrets, pianoVoicing, type BarHarmony, type NamedChord } from "@/lib/chords";

type View = "piano" | "tab" | "names";

type Props = {
  bars: BarHarmony[];
  activeBar: number;
  live: NamedChord | null;
  listening: boolean;
};

export function HarmonyPanel({ bars, activeBar, live, listening }: Props) {
  const [view, setView] = useState<View>("piano");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) setOpen(true);
  }, []);

  const bar = activeBar >= 0 ? bars[activeBar] : bars.find((item) => item.symbol) ?? bars[0];
  const current =
    listening && live
      ? { symbol: live.symbol, rootPc: live.rootPc, intervals: live.intervals, heard: true }
      : bar?.symbol && bar.rootPc != null
        ? { symbol: bar.symbol, rootPc: bar.rootPc, intervals: bar.intervals, heard: bar.heard }
        : null;
  const caption =
    listening && live
      ? "Hearing it now"
      : !current || !bar
        ? "Play a chord, or sing a line."
        : current.heard
          ? `Bar ${bar.index + 1} · played`
          : `Bar ${bar.index + 1} · from the line`;

  return (
    <section
      className="fixed inset-x-0 bottom-20 z-30 border-t border-line bg-bg px-4 pb-3 md:bottom-0 lg:static lg:z-auto lg:w-72 lg:shrink-0 lg:self-start lg:border-l lg:border-t-0 lg:bg-transparent lg:px-4 lg:pb-0 lg:sticky lg:top-40"
      aria-label="Harmony"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="flex min-h-11 flex-1 items-center justify-between gap-3 text-left"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span>
            <span className="block text-sm text-muted">Harmony</span>
            <span className="font-display text-2xl leading-none">{current?.symbol ?? "—"}</span>
          </span>
          {open ? <ChevronDown className="h-5 w-5" aria-hidden /> : <ChevronUp className="h-5 w-5" aria-hidden />}
        </button>
      </div>
      {open ? (
        <div className="max-h-80 overflow-y-auto pb-2 lg:max-h-none">
          <p className="mt-1 text-sm text-muted">{caption}</p>
          <div className="mt-3 flex gap-2">
            <Chip active={view === "piano"} aria-pressed={view === "piano"} onClick={() => setView("piano")}>
              Piano
            </Chip>
            <Chip active={view === "tab"} aria-pressed={view === "tab"} onClick={() => setView("tab")}>
              Guitar
            </Chip>
            <Chip active={view === "names"} aria-pressed={view === "names"} onClick={() => setView("names")}>
              Names
            </Chip>
          </div>
          {view === "piano" ? <Piano intervals={current?.intervals ?? []} rootPc={current?.rootPc ?? null} /> : null}
          {view === "tab" ? <Guitar rootPc={current?.rootPc ?? null} intervals={current?.intervals ?? []} /> : null}
          {view === "names" ? <Names bars={bars} activeBar={activeBar} /> : null}
        </div>
      ) : null}
    </section>
  );
}

function Piano({ rootPc, intervals }: { rootPc: number | null; intervals: number[] }) {
  const lit = new Set(rootPc == null ? [] : pianoVoicing(rootPc, intervals));
  const whites: number[] = [];
  for (let midi = 60; midi < 84; midi++) {
    if (![1, 3, 6, 8, 10].includes(midi % 12)) whites.push(midi);
  }
  const blacks = whites.flatMap((midi, index) => {
    const next = midi + 1;
    if (next >= 84 || ![1, 3, 6, 8, 10].includes(next % 12)) return [];
    return [{ midi: next, index }];
  });
  const keyW = 18;
  const width = whites.length * keyW;
  return (
    <svg viewBox={`0 0 ${width} 78`} className="mt-4 w-full" role="img" aria-label="Piano keys for this chord">
      {whites.map((midi, index) => (
        <rect
          key={midi}
          x={index * keyW + 0.5}
          y={0.5}
          width={keyW - 1}
          height={77}
          rx={2}
          fill={lit.has(midi) ? "var(--primary)" : "var(--paper)"}
          stroke="var(--line)"
        />
      ))}
      {blacks.map((key) => (
        <rect
          key={key.midi}
          x={key.index * keyW + keyW - 6}
          y={0}
          width={12}
          height={48}
          rx={2}
          fill={lit.has(key.midi) ? "var(--primary)" : "var(--fg)"}
        />
      ))}
    </svg>
  );
}

const STRING_NAMES = ["E", "A", "D", "G", "B", "e"];

function Guitar({ rootPc, intervals }: { rootPc: number | null; intervals: number[] }) {
  const frets = rootPc == null ? [] : guitarFrets(rootPc, intervals);
  if (!frets.length || frets.every((fret) => fret < 0)) {
    return <p className="mt-4 text-sm text-muted">No familiar grip for this shape.</p>;
  }
  const used = frets.filter((fret) => fret > 0);
  const lowest = used.length ? Math.min(...used) : 0;
  const windowStart = frets.some((fret) => fret === 0) || lowest <= 1 ? 0 : lowest;
  const cols = 5;
  const width = 220;
  const left = 36;
  const top = 16;
  const gap = 14;
  const fretW = (width - left - 12) / cols;
  return (
    <div className="mt-4">
      <ol className="grid grid-cols-6 text-center">
        {frets.map((fret, index) => (
          <li key={STRING_NAMES[index]}>
            <span className="block text-sm text-muted">{STRING_NAMES[index]}</span>
            <span className="font-display text-xl leading-none">{fret < 0 ? "x" : fret}</span>
          </li>
        ))}
      </ol>
      <svg viewBox={`0 0 ${width} 100`} className="mt-3 w-full" role="img" aria-label="Guitar fretboard for this chord">
        {windowStart > 0 ? (
          <text x={4} y={top + 2.5 * gap + 4} fontSize="12" fill="var(--muted)">
            {windowStart}
          </text>
        ) : null}
        {Array.from({ length: 6 }, (_, string) => {
          const y = top + (5 - string) * gap;
          return <line key={string} x1={left} x2={width - 8} y1={y} y2={y} stroke="var(--muted)" />;
        })}
        {Array.from({ length: cols + 1 }, (_, fret) => {
          const x = left + fret * fretW;
          const nut = windowStart === 0 && fret === 0;
          return (
            <line
              key={fret}
              x1={x}
              x2={x}
              y1={top}
              y2={top + 5 * gap}
              stroke="var(--fg)"
              strokeWidth={nut ? 3 : 1}
            />
          );
        })}
        {frets.map((fret, string) => {
          const y = top + (5 - string) * gap;
          if (fret < 0) {
            return (
              <text key={string} x={left - 16} y={y + 4} fontSize="12" fill="var(--muted)">
                x
              </text>
            );
          }
          if (fret === 0) {
            return (
              <circle key={string} cx={left - 12} cy={y} r={4} fill="none" stroke="var(--fg)" />
            );
          }
          const space = windowStart === 0 ? fret : fret - windowStart + 1;
          if (space < 1 || space > cols) return null;
          return <circle key={string} cx={left + (space - 0.5) * fretW} cy={y} r={5} fill="var(--primary)" />;
        })}
      </svg>
    </div>
  );
}

function Names({ bars, activeBar }: { bars: BarHarmony[]; activeBar: number }) {
  const named = bars.filter((bar) => bar.symbol);
  if (!named.length) return <p className="mt-4 text-sm text-muted">No chords in this line yet.</p>;
  return (
    <ol className="mt-4 divide-y divide-line border-y border-line">
      {named.map((bar) => (
        <li
          key={bar.index}
          aria-current={bar.index === activeBar ? "true" : undefined}
          className={`flex min-h-11 items-center justify-between gap-3 ${bar.index === activeBar ? "text-primary" : ""}`}
        >
          <span className="text-sm text-muted">Bar {bar.index + 1}</span>
          <span className="font-display text-xl">{bar.symbol}</span>
        </li>
      ))}
    </ol>
  );
}
