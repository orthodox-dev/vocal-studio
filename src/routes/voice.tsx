import { createFileRoute } from "@tanstack/react-router";
import { VoiceScreen } from "@/components/voice-screen";

export const Route = createFileRoute("/voice")({
  component: VoiceScreen,
});
