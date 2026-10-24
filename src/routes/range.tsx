import { createFileRoute } from "@tanstack/react-router";
import { RangeScreen } from "@/components/range-screen";

export const Route = createFileRoute("/range")({
  component: RangeScreen,
});
