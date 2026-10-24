import { Link } from "@tanstack/react-router";
import { EXERCISES, exerciseSpan, levelLabel, type Level } from "@/lib/exercises";
import { totalDuration } from "@/lib/music";
import { Chip } from "@/components/ui";

const TYPES: { id: LibrarySearch["type"]; label: string }[] = [
  { id: "all", label: "All" },
  { id: "scale", label: "Five-note" },
  { id: "arpeggio", label: "Arpeggios" },
  { id: "lip-trill", label: "Lip trills" },
  { id: "siren", label: "Sirens" },
];

const LEVELS: { id: "all" | Level; label: string }[] = [
  { id: "all", label: "Any height" },
  { id: "beginner", label: "Easier" },
  { id: "intermediate", label: "Middle" },
  { id: "advanced", label: "Higher" },
];

const GROUPS: { type: Exclude<LibrarySearch["type"], "all">; title: string; copy: string }[] = [
  { type: "scale", title: "Five-note scales", copy: "Do–re–mi–fa–sol and back. The daily range builder." },
  { type: "arpeggio", title: "Major arpeggios", copy: "Root, third, fifth, octave. One voice, the whole chord." },
  { type: "lip-trill", title: "Lip trills", copy: "Same degrees, loose lips. Airflow without gripping." },
  { type: "siren", title: "Chromatic sirens", copy: "A smooth slide through every semitone, up and down an octave." },
];

export type LibrarySearch = {
  type: "all" | "scale" | "arpeggio" | "lip-trill" | "siren";
  level: "all" | Level;
};

export function LibraryScreen({
  search,
  onSearch,
}: {
  search: LibrarySearch;
  onSearch: (next: LibrarySearch) => void;
}) {
  const visible = EXERCISES.filter((ex) => {
    if (search.type !== "all" && ex.type !== search.type) return false;
    if (search.level !== "all" && ex.level !== search.level) return false;
    return true;
  });

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      <h1 className="font-display text-4xl leading-tight md:text-5xl">Exercise library</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Every pattern has a target pitch in time. Pick a comfortable octave, then sing it or play it.
      </p>
      <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((type) => (
          <Chip
            key={type.id}
            active={search.type === type.id}
            onClick={() => onSearch({ ...search, type: type.id })}
          >
            {type.label}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {LEVELS.map((level) => (
          <Chip
            key={level.id}
            active={search.level === level.id}
            onClick={() => onSearch({ ...search, level: level.id })}
          >
            {level.label}
          </Chip>
        ))}
      </div>

      {GROUPS.filter((g) => search.type === "all" || search.type === g.type).map((group) => {
        const rows = visible.filter((ex) => ex.type === group.type);
        if (!rows.length) return null;
        return (
          <section key={group.type} className="mt-8">
            <h2 className="font-display text-2xl">{group.title}</h2>
            <p className="mt-1 text-sm text-muted">{group.copy}</p>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {rows.map((ex) => (
                <li key={ex.id}>
                  <Link to="/practice/$id" params={{ id: ex.id }} className="flex min-h-14 items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{ex.name}</span>
                      <span className="block text-sm text-muted">
                        {exerciseSpan(ex)} · {levelLabel(ex.level)} · {(totalDuration(ex.notes) / 1000).toFixed(1)}s
                      </span>
                    </span>
                    <span className="text-sm text-primary">Practice</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {visible.length === 0 ? <p className="mt-8 text-sm text-muted">Nothing in that corner of the library.</p> : null}
    </div>
  );
}
