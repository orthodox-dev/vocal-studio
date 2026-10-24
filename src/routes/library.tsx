import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LibraryScreen, type LibrarySearch } from "@/components/library-screen";

const TYPES = ["all", "scale", "arpeggio", "lip-trill", "siren"] as const;
const LEVELS = ["all", "beginner", "intermediate", "advanced"] as const;

export const Route = createFileRoute("/library")({
  validateSearch: (search: Record<string, unknown>): LibrarySearch => ({
    type: TYPES.includes(search.type as LibrarySearch["type"]) ? (search.type as LibrarySearch["type"]) : "all",
    level: LEVELS.includes(search.level as LibrarySearch["level"])
      ? (search.level as LibrarySearch["level"])
      : "all",
  }),
  component: LibraryPage,
});

function LibraryPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  return (
    <LibraryScreen
      search={search}
      onSearch={(next) => {
        void navigate({ to: "/library", search: next });
      }}
    />
  );
}
