import { Link } from "@tanstack/react-router";
import { RangeChart } from "@/components/charts";
import { levelLabel } from "@/lib/exercises";
import { hzToMidi, midiToName } from "@/lib/music";
import { useStore } from "@/lib/store";

export function ProgressScreen() {
  const sessions = useStore((s) => s.sessions);
  const rangeLogs = useStore((s) => s.rangeLogs);
  const a4 = useStore((s) => s.settings.a4);

  const byDay = new Map<string, { low: number; high: number }>();
  const add = (day: string, low: number | null, high: number | null) => {
    if (!low || !high || high <= low) return;
    const cur = byDay.get(day) ?? { low: Infinity, high: 0 };
    cur.low = Math.min(cur.low, low);
    cur.high = Math.max(cur.high, high);
    byDay.set(day, cur);
  };
  for (const log of rangeLogs) add(log.day, log.lowestHz, log.highestHz);
  for (const session of sessions) add(session.day, session.lowestHz, session.highestHz);

  const data = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, span]) => ({
      day: day.slice(5),
      low: hzToMidi(span.low, a4),
      high: hzToMidi(span.high, a4),
    }));

  const best = new Map<string, { name: string; score: number; id: string; level: string }>();
  for (const session of sessions) {
    const prev = best.get(session.exerciseId);
    if (!prev || session.score > prev.score) {
      best.set(session.exerciseId, {
        name: session.exerciseName,
        score: session.score,
        id: session.exerciseId,
        level: levelLabel(session.level),
      });
    }
  }
  const rows = [...best.values()].sort((a, b) => b.score - a.score).slice(0, 8);
  const widest = rangeLogs[0];

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <h1 className="font-display text-4xl leading-tight md:text-5xl">Progress</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Bottom and top of what you actually sang, by day. Brass is the top, clay is the bottom.
      </p>
      <section className="mt-6 rounded-3xl border border-line bg-surface p-4">
        <RangeChart data={data} />
      </section>

      {widest ? (
        <p className="mt-4 text-sm text-muted">
          Latest sweep: {midiToName(hzToMidi(widest.lowestHz, a4))} to {midiToName(hzToMidi(widest.highestHz, a4))},
          easy middle around {midiToName(hzToMidi(widest.tessituraHz, a4))}.
        </p>
      ) : (
        <p className="mt-4 text-sm">
          <Link to="/range" className="text-primary">
            Sweep your range
          </Link>{" "}
          <span className="text-muted">to mark a real bottom and top, not just a single exercise.</span>
        </p>
      )}

      <section className="mt-8">
        <h2 className="font-display text-2xl">Best score by exercise</h2>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Finish a take and it will rank itself here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {rows.map((row) => (
              <li key={row.id}>
                <Link to="/practice/$id" params={{ id: row.id }} className="flex min-h-14 items-center gap-3 py-3">
                  <span className="w-12 font-display text-2xl tabular-nums">{Math.round(row.score)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{row.name}</span>
                    <span className="block text-sm text-muted">{row.level}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
