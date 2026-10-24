import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { ArrowRight, AudioLines, Flame, Mic, Music2, Waves } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { exerciseSpan, suggestScale, typeLabel } from "@/lib/exercises";
import { midiToName } from "@/lib/music";
import { scoreLabel } from "@/lib/score";
import { streakCount, useStore } from "@/lib/store";
import { voiceExercise, voiceRangeLabel } from "@/lib/voice";
import { Button } from "@/components/ui";

export function HomeScreen() {
  const sessions = useStore((s) => s.sessions);
  const rangeLogs = useStore((s) => s.rangeLogs);
  const voice = useStore((s) => s.voice);
  const a4 = useStore((s) => s.settings.a4);
  const days = [...sessions.map((s) => s.day), ...rangeLogs.map((r) => r.day)];
  const streak = streakCount(days);
  const latestRange = rangeLogs[0];
  const lows = [
    ...rangeLogs.map((r) => r.lowestHz),
    ...sessions.map((s) => s.lowestHz).filter((n): n is number => !!n),
  ];
  const highs = [
    ...rangeLogs.map((r) => r.highestHz),
    ...sessions.map((s) => s.highestHz).filter((n): n is number => !!n),
  ];
  const low = lows.length ? Math.min(...lows) : null;
  const high = highs.length ? Math.max(...highs) : null;
  const tessitura = latestRange?.tessituraHz ?? (low && high ? Math.sqrt(low * high) : null);
  const suggested = voice ? voiceExercise(voice, a4) : suggestScale(low, high, a4);
  const best = sessions.reduce((m, s) => Math.max(m, s.score), 0);
  const recent = sessions.slice(0, 4);

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <header className="flex items-end justify-between gap-4 md:hidden">
        <div>
          <p className="font-display text-4xl italic leading-none">Cantara</p>
          <p className="mt-2 text-sm text-muted">Vocal studio</p>
        </div>
        <LocalDate pattern="EEE d MMM" className="text-sm tabular-nums text-muted" />
      </header>
      <header className="hidden md:block">
        <LocalDate pattern="EEEE, d MMMM" className="text-sm text-muted" />
        <h1 className="mt-2 font-display text-5xl leading-tight">Where does the voice sit today?</h1>
      </header>

      <Link to="/voice" className="mt-6 flex items-center justify-between gap-4 rounded-3xl border border-line bg-surface p-5 md:mt-8">
        <span className="min-w-0">
          <span className="block text-sm text-muted">Voice type</span>
          <span className="mt-1 block font-display text-3xl leading-none">{voice ? voice.label : "Not named yet"}</span>
          <span className="mt-2 block text-sm text-muted">
            {voice
              ? `${voice.sample ? "Sample · " : ""}${voiceRangeLabel(voice, a4)}. ${voice.blurb}`
              : "Sing five comfortable notes and Cantara will call the voice."}
          </span>
        </span>
        <span className="shrink-0 text-sm text-primary">{voice ? "Retake" : "Find your voice"}</span>
      </Link>

      <section className="mt-4 rounded-3xl border border-line bg-surface p-5 md:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-muted">Known range</p>
            <p className="mt-2 font-display text-4xl leading-none md:text-5xl">
              {low && high ? (
                <>
                  {midiToName(69 + 12 * Math.log2(low / a4))}
                  <span className="text-muted"> – </span>
                  {midiToName(69 + 12 * Math.log2(high / a4))}
                </>
              ) : (
                "Not mapped"
              )}
            </p>
          </div>
          {tessitura ? (
            <div className="text-right">
              <p className="text-sm text-muted">Tessitura</p>
              <p className="mt-2 font-display text-2xl">{midiToName(69 + 12 * Math.log2(tessitura / a4))}</p>
            </div>
          ) : null}
        </div>
        <RangeBar low={low} high={high} tessitura={tessitura} a4={a4} />
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/range">
            <Button>Sweep your range</Button>
          </Link>
          <Link to="/practice/$id" params={{ id: suggested.id }}>
            <Button variant="quiet">
              {suggested.name}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </Link>
        </div>
      </section>

      <dl className="mt-4 grid grid-cols-3 gap-3">
        <Stat
          label="Streak"
          value={streak ? `${streak}d` : "0"}
          hint={streak ? "days in a row" : "start today"}
          icon={<Flame className="h-4 w-4 text-primary" aria-hidden />}
        />
        <Stat label="Takes" value={String(sessions.length)} hint="saved here" />
        <Stat label="Best" value={sessions.length ? String(Math.round(best)) : "—"} hint="out of 100" />
      </dl>

      <section className="mt-8">
        <h2 className="font-display text-2xl">Patterns</h2>
        <p className="mt-1 text-sm text-muted">Pick a pattern, then set the starting note, the range, and the tempo.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <PatternLink type="scale" icon={<Music2 className="h-5 w-5" />} title="Five-note" copy="Do to sol and home." />
          <PatternLink type="arpeggio" icon={<AudioLines className="h-5 w-5" />} title="Arpeggios" copy="Root, third, fifth, octave." />
          <PatternLink type="lip-trill" icon={<Mic className="h-5 w-5" />} title="Lip trills" copy="Air, not grip." />
          <PatternLink type="siren" icon={<Waves className="h-5 w-5" />} title="Sirens" copy="Slide every semitone." />
        </div>
      </section>

      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl">Recent takes</h2>
          <Link to="/capture" className="text-sm text-primary">
            Capture a line
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Your first score lands here. Nothing is uploaded.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {recent.map((session) => (
              <li key={session.id}>
                <Link to="/results/$id" params={{ id: session.id }} className="flex min-h-14 items-center gap-3 py-3">
                  <span className="w-12 font-display text-2xl tabular-nums">{Math.round(session.score)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{session.exerciseName}</span>
                    <span className="block text-sm text-muted">
                      {typeLabel(session.exerciseType)} · {scoreLabel(session.score)}
                      {session.sample ? " · sample" : ""}
                    </span>
                  </span>
                  <span className="text-sm tabular-nums text-muted">{session.day.slice(5)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="mt-8 max-w-prose text-sm text-muted">
        Pitch is detected in the browser with YIN. Reference tones are synthesized here. Suggested start:{" "}
        {exerciseSpan(suggested)}.
      </p>
    </div>
  );
}

function LocalDate({ pattern, className }: { pattern: string; className?: string }) {
  const [text, setText] = useState("—");
  useEffect(() => {
    setText(format(new Date(), pattern));
  }, [pattern]);
  return <p className={className}>{text}</p>;
}

function RangeBar({
  low,
  high,
  tessitura,
  a4,
}: {
  low: number | null;
  high: number | null;
  tessitura: number | null;
  a4: number;
}) {
  if (!low || !high) {
    return <p className="mt-4 text-sm text-muted">Sing a sweep and Cantara will mark the bottom, the top, and the easy middle.</p>;
  }
  const floor = 40;
  const ceil = 84;
  const pos = (hz: number) => {
    const midi = 69 + 12 * Math.log2(hz / a4);
    return Math.min(100, Math.max(0, ((midi - floor) / (ceil - floor)) * 100));
  };
  const left = pos(low);
  const right = pos(high);
  const mid = tessitura ? pos(tessitura) : (left + right) / 2;
  return (
    <div className="mt-6">
      <div className="relative h-2 rounded-full bg-surface-2">
        <div
          className="absolute top-0 h-full rounded-full bg-primary"
          style={{ left: `${left}%`, width: `${Math.max(2, right - left)}%` }}
        />
        <div
          className="absolute top-1/2 h-4 w-1 -translate-y-1/2 rounded-full bg-fg"
          style={{ left: `${mid}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted">
        <span>E2</span>
        <span>C4</span>
        <span>C6</span>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-3">
      <dt className="flex items-center gap-1 text-sm text-muted">
        {icon}
        {label}
      </dt>
      <dd className="mt-1 font-display text-3xl tabular-nums leading-none">{value}</dd>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </div>
  );
}

function PatternLink({
  type,
  title,
  copy,
  icon,
}: {
  type: "scale" | "arpeggio" | "lip-trill" | "siren";
  title: string;
  copy: string;
  icon: ReactNode;
}) {
  return (
    <Link
      to="/library"
      search={{ type, level: "all" }}
      className="rounded-2xl border border-line bg-surface p-4"
    >
      <span className="text-primary">{icon}</span>
      <span className="mt-3 block font-medium">{title}</span>
      <span className="mt-1 block text-sm text-muted">{copy}</span>
    </Link>
  );
}
