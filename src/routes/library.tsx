import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LibraryScreen, type LibrarySearch } from "@/components/library-screen";
import { HOLDS, NOTE_HIGH, NOTE_LOW, PRACTICE_TYPES, TEMPOS, VOWELS, type Level, type Vowel } from "@/lib/exercises";

const TYPES = ["all", ...PRACTICE_TYPES.map((item) => item.id)] as const;

function isType(value: unknown): value is LibrarySearch["type"] {
  return TYPES.includes(value as LibrarySearch["type"]);
}

export const Route = createFileRoute("/library")({
  validateSearch: (search: Record<string, unknown>): LibrarySearch => {
    const root = Number(search.root);
    const span = Number(search.span);
    const repeats = Number(search.repeats);
    const hold = Number(search.hold);
    const level = TEMPOS.some((item) => item.id === search.level) ? (search.level as Level) : "all";
    return {
      type: isType(search.type) ? search.type : "all",
      level,
      root: Number.isInteger(root) && root >= NOTE_LOW && root <= NOTE_HIGH ? root : undefined,
      span: Number.isInteger(span) ? span : undefined,
      vowel: VOWELS.some((item) => item.id === search.vowel) ? (search.vowel as Vowel) : undefined,
      repeats: repeats === 1 || repeats === 2 || repeats === 3 ? repeats : undefined,
      hold: HOLDS.includes(hold as (typeof HOLDS)[number]) ? hold : undefined,
    };
  },
  component: LibraryPage,
});

function LibraryPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  return (
    <LibraryScreen
      search={search}
      onSearch={(next) => {
        void navigate({
          to: "/library",
          search: next,
          resetScroll: next.type !== search.type,
        });
      }}
    />
  );
}
