import { suggestScale } from "@/lib/exercises";
import { midiToHz, midiToName, type TargetNote } from "@/lib/music";
import { segmentMelody, type PitchFrame } from "@/lib/score";

export type VoiceType = "bass" | "baritone" | "tenor" | "alto" | "mezzo" | "soprano";

export type VoiceProfile = {
  type: VoiceType;
  label: string;
  blurb: string;
  tonicMidi: number;
  lowHz: number;
  highHz: number;
  centerHz: number;
  day: string;
  sample: boolean;
};

/** Comfortable written range for each voice type, in MIDI note numbers. */
export const VOICE_COMFORT: Record<VoiceType, { low: number; high: number }> = {
  bass: { low: 40, high: 64 },
  baritone: { low: 43, high: 67 },
  tenor: { low: 48, high: 72 },
  alto: { low: 53, high: 77 },
  mezzo: { low: 57, high: 81 },
  soprano: { low: 60, high: 84 },
};

const BANDS: { max: number; type: VoiceType; label: string; blurb: string }[] = [
  { max: 45, type: "bass", label: "Bass", blurb: "The easy middle sits low. Think E2 to E4, without forcing the bottom." },
  { max: 52, type: "baritone", label: "Baritone", blurb: "A middle-low voice. Comfortable work usually lives around G2 to G4." },
  { max: 58, type: "tenor", label: "Tenor", blurb: "The five-note center is in the tenor band, roughly C3 to C5." },
  { max: 63, type: "alto", label: "Alto", blurb: "Alto tessitura. The easy notes tend to sit from about F3 to F5." },
  { max: 68, type: "mezzo", label: "Mezzo-soprano", blurb: "Between alto and soprano. A typical easy span is about A3 to A5." },
  { max: 200, type: "soprano", label: "Soprano", blurb: "The center is high. Soprano writing usually lives from C4 up toward C6." },
];

export function comfortFor(type: VoiceType) {
  const span = VOICE_COMFORT[type];
  const band = BANDS.find((item) => item.type === type) ?? BANDS[BANDS.length - 1];
  return {
    low: span.low,
    high: span.high,
    label: band.label,
    names: `${midiToName(span.low)}–${midiToName(span.high)}`,
  };
}

export function classifyCenter(centerMidi: number) {
  return BANDS.find((band) => centerMidi < band.max) ?? BANDS[BANDS.length - 1];
}

export function profileFromNotes(
  notes: TargetNote[],
  a4: number,
  day: string,
  sample: boolean,
): { profile: VoiceProfile | null; warning: string | null } {
  const pitched = notes.filter((n) => n.midi > 0);
  if (pitched.length < 4) {
    return {
      profile: null,
      warning: "Not enough held notes. Sing do–re–mi–fa–sol, each one steady.",
    };
  }
  const midis = pitched.map((n) => n.midi).sort((a, b) => a - b);
  const low = midis[0];
  const high = midis[midis.length - 1];
  const center = midis[Math.floor(midis.length / 2)];
  const span = high - low;
  const band = classifyCenter(center);
  const warning =
    span < 3 || span > 9
      ? "That span isn’t a tidy fifth. The label uses the center of what you held anyway."
      : null;
  return {
    warning,
    profile: {
      type: band.type,
      label: band.label,
      blurb: band.blurb,
      tonicMidi: low,
      lowHz: midiToHz(low, a4),
      highHz: midiToHz(high, a4),
      centerHz: midiToHz(center, a4),
      day,
      sample,
    },
  };
}

export function profileFromFrames(frames: PitchFrame[], a4: number, confidence: number, day: string, sample: boolean) {
  return profileFromNotes(segmentMelody(frames, a4, confidence), a4, day, sample);
}

export function voiceExercise(profile: VoiceProfile, a4 = 440) {
  return suggestScale(profile.lowHz, profile.highHz, a4);
}

export function voiceRangeLabel(profile: VoiceProfile, a4: number) {
  const low = 69 + 12 * Math.log2(profile.lowHz / a4);
  const high = 69 + 12 * Math.log2(profile.highHz / a4);
  return `${midiToName(low)}–${midiToName(high)}`;
}
