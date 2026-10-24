import { createFileRoute } from "@tanstack/react-router";
import { ProgressScreen } from "@/components/progress-screen";

export const Route = createFileRoute("/progress")({
  component: ProgressScreen,
});
