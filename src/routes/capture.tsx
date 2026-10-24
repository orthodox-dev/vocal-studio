import { createFileRoute } from "@tanstack/react-router";
import { CaptureScreen } from "@/components/capture-screen";

export const Route = createFileRoute("/capture")({
  component: CaptureScreen,
});
