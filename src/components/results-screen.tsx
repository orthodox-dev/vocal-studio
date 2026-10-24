import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Check, Minus } from "lucide-react";
import { CentsChart } from "@/components/charts";
import { levelLabel, typeLabel } from "@/lib/exercises";
import { formatCents, midiToName } from "@/lib/music";
import { scoreLabel } from "@/lib/score";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui";

export function ResultsScreen({ id }: { id: string }) {
  const hydrated = useStore((s) => s.hydrated);
  const session = useStore((s) => s.sessions.find((item) => item.id === id));
  const a4 = useStore((s) => s.settings.a4);

  if (!hydrated) return <p className="px-4 pt-10 text-sm text-muted">Opening your take…</p>;
  if (!session) {
    return (
      <div className="px-4 pt-10">
        <p className="font-display text-3xl">That take isn’t on this device.</p>
        <Link to="/" className="mt-4 inline-block text-primary">
          Home
        </Link>
      </div>
    );
  }

  const sung = session.perNote.filter((n) => n.midi > 0);

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <p className="text-sm text-muted">
        {typeLabel(session.exerciseType)} · {levelLabel(session.level)}
        {session.sample ? " · sample voice" : ""} · {format(new Date(session.date), "d MMM, HH:mm")}
      </p>
      <h1 className="mt-2 font-display text-3xl leading-tight">{session.exerciseName}</h1>
      <p className="mt-6 font-display text-7xl tabular-nums leading-none">{Math.round(session.score)}</p>
      <p className="mt-2 text-lg">{session.empty ? "No confident pitch in that take." : scoreLabel(session.score)}</p>

      <dl className="mt-6 grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-line bg-surface p-3">
          <dt className="text-sm text-muted">Average error</dt>
          <dd className="mt-1 font-display text-2xl tabular-nums">
            {session.empty ? "—" : `${Math.round(session.maeCents)}¢`}
          </dd>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3">
          <dt className="text-sm text-muted">Inside 50¢</dt>
          <dd className="mt-1 font-display text-2xl tabular-nums">
            {session.empty ? "—" : `${Math.round(session.passRate * 100)}%`}
          </dd>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3">
          <dt className="text-sm text-muted">Notes voiced</dt>
          <dd className="mt-1 font-display text-2xl tabular-nums">
            {session.notesAttempted}/{session.noteCount}
          </dd>
        </div>
      </dl>

      <section className="mt-6 rounded-3xl border border-line bg-surface p-4">
        <h2 className="text-sm text-muted">Cents over the phrase</h2>
        <p className="mt-1 text-sm text-muted">Zero is the target. Dashed lines are the 50-cent pocket.</p>
        <CentsChart data={session.series} />
      </section>

      <section className="mt-6">
        <h2 className="font-display text-2xl">Note by note</h2>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {sung.map((note, index) => (
            <li key={`${note.label}-${index}`} className="flex min-h-14 items-center gap-3 py-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2">
                {note.pass ? (
                  <Check className="h-4 w-4 text-primary" aria-label="Passed" />
                ) : (
                  <Minus className="h-4 w-4 text-clay" aria-label="Missed" />
                )}
              </span>
              <span className="w-16 font-medium">{note.label}</span>
              <span className="text-sm text-muted">{midiToName(note.midi)}</span>
              <span className="ml-auto text-right text-sm tabular-nums">
                {note.mae == null ? (
                  <span className="text-clay">No pitch</span>
                ) : (
                  <>
                    <span className="block">{Math.round(note.mae)}¢ off</span>
                    <span className="block text-muted">
                      {note.meanCents == null ? "" : formatCents(note.meanCents)}
                      {a4 !== 440 ? ` · A${a4}` : ""}
                    </span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-4 max-w-prose text-sm text-muted">
        Score is 60% closeness (100 minus 1.2 times the average cents) and 40% how often you sat inside 50 cents.
        Quiet frames under your confidence gate are dropped, not punished. A late entrance shows up as a spike at the note boundary.
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/practice/$id" params={{ id: session.exerciseId }}>
          <Button>Sing it again</Button>
        </Link>
        <Link to="/progress">
          <Button variant="quiet">Progress</Button>
        </Link>
      </div>
    </div>
  );
}
