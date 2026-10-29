import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import {
  composeExercise,
  defaultSetup,
  HOLDS,
  NOTE_HIGH,
  NOTE_LOW,
  patternExtent,
  PRACTICE_TYPES,
  spanChoices,
  TEMPOS,
  VOWELS,
  type Level,
  type PracticeSetup,
  type PracticeType,
  type Vowel,
} from "@/lib/exercises";
import { midiToName, totalDuration } from "@/lib/music";
import { useStore } from "@/lib/store";
import { comfortFor } from "@/lib/voice";
import { Chip } from "@/components/ui";

export type LibrarySearch = {
  type: "all" | PracticeType;
  level: "all" | Level;
  root?: number;
  span?: number;
  vowel?: Vowel;
  repeats?: number;
  hold?: number;
};

export function LibraryScreen({
  search,
  onSearch,
}: {
  search: LibrarySearch;
  onSearch: (next: LibrarySearch) => void;
}) {
  const hydrated = useStore((s) => s.hydrated);
  const voice = useStore((s) => s.voice);
  const comfort = voice ? comfortFor(voice.type) : null;

  return (
    <div className="px-4 pt-6 md:px-10 md:pt-10">
      {search.type === "all" ? (
        <Catalog comfort={comfort} onSearch={onSearch} />
      ) : hydrated ? (
        <Setup search={search} comfort={comfort} onSearch={onSearch} />
      ) : (
        <p className="text-sm text-muted">Reading the saved voice…</p>
      )}
    </div>
  );
}

function Catalog({
  comfort,
  onSearch,
}: {
  comfort: { label: string; names: string } | null;
  onSearch: (next: LibrarySearch) => void;
}) {
  return (
    <>
      <h1 className="font-display text-2xl leading-tight md:text-3xl">Exercise library</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Pick a pattern, then set the starting note, the range, and the tempo.
      </p>
      {comfort ? (
        <p className="mt-4 max-w-prose rounded-2xl border border-primary bg-surface px-4 py-3 text-sm">
          <span className="font-medium">{comfort.label}</span>
          <span className="text-muted"> · comfortable range {comfort.names}. Setup starts inside it.</span>
        </p>
      ) : (
        <p className="mt-4 max-w-prose rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">
          No voice type yet.{" "}
          <Link to="/voice" className="text-primary">
            Name your voice
          </Link>{" "}
          and the starting note will land in that range.
        </p>
      )}
      <ul className="mt-4 grid grid-cols-2 gap-2">
        {PRACTICE_TYPES.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onSearch({ type: item.id, level: "all" })}
              className="h-full w-full rounded-2xl border border-line bg-surface p-3 text-left"
            >
              <span className="block text-sm font-medium">{item.label}</span>
              <span className="mt-1 block text-xs leading-snug text-muted">{item.copy}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Setup({
  search,
  comfort,
  onSearch,
}: {
  search: LibrarySearch;
  comfort: ReturnType<typeof comfortFor> | null;
  onSearch: (next: LibrarySearch) => void;
}) {
  const meta = PRACTICE_TYPES.find((item) => item.id === search.type) ?? PRACTICE_TYPES[0];
  const type = meta.id;
  const base = defaultSetup(type, comfort);
  const choices = spanChoices(type);
  const span = choices.some((item) => item.value === search.span) ? (search.span as number) : base.span;
  const vowel = VOWELS.some((item) => item.id === search.vowel) ? (search.vowel as Vowel) : base.vowel;
  const repeats = search.repeats === 2 || search.repeats === 3 ? search.repeats : 1;
  const holdMs = HOLDS.includes(search.hold as (typeof HOLDS)[number]) ? (search.hold as number) : base.holdMs;
  const setup: PracticeSetup = {
    type,
    root: search.root ?? base.root,
    level: search.level === "all" ? base.level : search.level,
    span,
    vowel,
    repeats,
    holdMs,
  };
  const exercise = composeExercise(setup);
  const extent = patternExtent(setup);
  const startOutside = comfort ? setup.root < comfort.low || setup.root > comfort.high : false;
  const topOutside = comfort ? extent.high > comfort.high || extent.low < comfort.low : false;
  const notes = noteGroups(comfort);
  const patch = (next: Partial<LibrarySearch>) => onSearch({ ...search, type, ...next });

  return (
    <>
      <button
        type="button"
        onClick={() => onSearch({ type: "all", level: "all" })}
        className="inline-flex min-h-11 items-center gap-1 text-sm text-muted"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        All exercises
      </button>
      <h1 className="mt-1 font-display text-2xl leading-tight md:text-3xl">{meta.label}</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">{meta.copy}</p>
      {comfort ? (
        <p className="mt-4 max-w-xl rounded-2xl border border-primary bg-surface px-4 py-3 text-sm">
          <span className="font-medium text-primary">Comfortable · {comfort.label}</span>
          <span className="text-muted"> · {comfort.names}. Other notes are a stretch.</span>
        </p>
      ) : (
        <p className="mt-4 max-w-xl text-sm text-muted">
          <Link to="/voice" className="text-primary">
            Name your voice
          </Link>{" "}
          to mark a comfortable range. Every note is available until then.
        </p>
      )}

      <div className="mt-6 max-w-xl border-t border-line">
        <label className="block border-b border-line py-3">
          <span className="flex items-baseline justify-between gap-3">
            <span className="font-medium">Starting note</span>
            {comfort ? (
              <span className={startOutside ? "text-sm font-medium text-clay" : "text-sm font-medium text-primary"}>
                {startOutside ? "Stretch" : "In range"}
              </span>
            ) : null}
          </span>
          <span className="mt-1 block text-sm text-muted">The first pitch you sing. Half steps are included.</span>
          <select
            aria-label="Starting note"
            className="mt-3 w-full min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium"
            value={setup.root}
            onChange={(event) => patch({ root: Number(event.target.value) })}
          >
            {comfort ? (
              <>
                <optgroup label={`Comfortable for ${comfort.label}`}>
                  {notes.comfortable.map((midi) => (
                    <option key={midi} value={midi}>
                      {midiToName(midi)}
                    </option>
                  ))}
                </optgroup>
                {notes.below.length ? (
                  <optgroup label="Stretch · below">
                    {notes.below.map((midi) => (
                      <option key={midi} value={midi}>
                        {midiToName(midi)} · stretch
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {notes.above.length ? (
                  <optgroup label="Stretch · above">
                    {notes.above.map((midi) => (
                      <option key={midi} value={midi}>
                        {midiToName(midi)} · stretch
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </>
            ) : (
              notes.all.map((midi) => (
                <option key={midi} value={midi}>
                  {midiToName(midi)}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="block border-b border-line py-3">
          <span className="flex items-baseline justify-between gap-3">
            <span className="font-medium">Range</span>
            <span className={topOutside ? "text-sm font-medium text-clay" : "text-sm font-medium text-primary"}>
              {extent.low === extent.high ? midiToName(extent.low) : `${midiToName(extent.low)}–${midiToName(extent.high)}`}
              {comfort ? (topOutside ? " · stretch" : " · in range") : ""}
            </span>
          </span>
          <span className="mt-1 block text-sm text-muted">
            {type === "messa" ? "One pitch. The length is how long the swell lasts." : "How far the pattern climbs from the start."}
          </span>
          {type === "messa" ? (
            <select
              aria-label="Hold length"
              className="mt-3 w-full min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium"
              value={setup.holdMs}
              onChange={(event) => patch({ hold: Number(event.target.value) })}
            >
              {HOLDS.map((ms) => (
                <option key={ms} value={ms}>
                  {ms / 1000} seconds
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Range"
              className="mt-3 w-full min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium"
              value={setup.span}
              onChange={(event) => patch({ span: Number(event.target.value) })}
            >
              {choices.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          )}
        </label>

        <fieldset className="border-b border-line py-3">
          <legend className="font-medium">Tempo</legend>
          <p className="mt-1 text-sm text-muted">How long each note is held.</p>
          <div className="mt-3 flex gap-2">
            {TEMPOS.map((tempo) => (
              <Chip key={tempo.id} active={setup.level === tempo.id} onClick={() => patch({ level: tempo.id })}>
                {tempo.label}
              </Chip>
            ))}
          </div>
        </fieldset>

        {type === "lip-trill" ? (
          <p className="border-b border-line py-3 text-sm text-muted">The sound is the lip trill, so there is no vowel to set.</p>
        ) : (
          <fieldset className="border-b border-line py-3">
            <legend className="font-medium">Vowel</legend>
            <div className="mt-3 flex gap-2">
              {VOWELS.map((item) => (
                <Chip key={item.id} active={setup.vowel === item.id} onClick={() => patch({ vowel: item.id })}>
                  {item.label}
                </Chip>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="border-b border-line py-3">
          <legend className="font-medium">Repeats</legend>
          <div className="mt-3 flex gap-2">
            {[1, 2, 3].map((count) => (
              <Chip key={count} active={setup.repeats === count} onClick={() => patch({ repeats: count })}>
                {count === 1 ? "Once" : `${count} times`}
              </Chip>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="mt-6 max-w-xl rounded-2xl border border-line bg-surface p-4">
        <p className="text-sm text-muted">This take</p>
        <p className="mt-1 font-display text-xl leading-tight">{exercise.name}</p>
        <p className="mt-2 text-sm">
          {(totalDuration(exercise.notes) / 1000).toFixed(1)}s
          {comfort ? (
            <span className={topOutside ? "text-clay" : "text-primary"}>
              {topOutside ? " · reaches outside the comfortable range" : " · stays inside the comfortable range"}
            </span>
          ) : null}
        </p>
        {comfort && (setup.root !== base.root || setup.span !== base.span) ? (
          <button
            type="button"
            className="mt-3 text-sm text-primary"
            onClick={() => patch({ root: base.root, span: base.span, level: base.level })}
          >
            Reset to the comfortable start
          </button>
        ) : null}
      </div>

      <div className="fixed inset-x-0 bottom-16 z-10 border-t border-line bg-bg px-4 py-2 md:static md:z-auto md:mt-4 md:max-w-xl md:border-0 md:bg-transparent md:px-0 md:py-0">
        <Link
          to="/practice/$id"
          params={{ id: exercise.id }}
          className="flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-ink md:inline-flex md:w-auto"
        >
          Begin
        </Link>
      </div>
      <div className="h-16 md:hidden" aria-hidden />
    </>
  );
}

function noteGroups(comfort: { low: number; high: number } | null) {
  const all: number[] = [];
  for (let midi = NOTE_LOW; midi <= NOTE_HIGH; midi += 1) all.push(midi);
  if (!comfort) return { all, comfortable: all, below: [] as number[], above: [] as number[] };
  return {
    all,
    comfortable: all.filter((midi) => midi >= comfort.low && midi <= comfort.high),
    below: all.filter((midi) => midi < comfort.low),
    above: all.filter((midi) => midi > comfort.high),
  };
}
