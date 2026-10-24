import { createFileRoute } from "@tanstack/react-router";
import { PracticeScreen } from "@/components/practice-screen";

export const Route = createFileRoute("/practice/$id")({
  component: PracticePage,
});

function PracticePage() {
  const { id } = Route.useParams();
  return <PracticeScreen id={id} />;
}
