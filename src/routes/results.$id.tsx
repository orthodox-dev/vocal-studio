import { createFileRoute } from "@tanstack/react-router";
import { ResultsScreen } from "@/components/results-screen";

export const Route = createFileRoute("/results/$id")({
  component: ResultsPage,
});

function ResultsPage() {
  const { id } = Route.useParams();
  return <ResultsScreen id={id} />;
}
