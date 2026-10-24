/**
 * Google SPICE (Self-supervised Pitch Estimation) contract.
 * Hub no longer hosts the weights: tfhub.dev/google/spice, the TFLite copy,
 * and the TFJS graph all answer 404, so they cannot be bundled offline.
 * Live pitch stays on YIN. This conversion is the published SPICE head
 * (16 kHz audio, pitch scalar → Hz, confidence = 1 − uncertainty).
 */
export const SPICE_STATUS = {
  engine: "yin" as const,
  available: false,
  reason:
    "Google’s SPICE weights are no longer on TensorFlow Hub (SavedModel, TFLite, and TFJS all 404). Pitch runs on-device with YIN.",
};

const PT_OFFSET = 25.58;
const PT_SLOPE = 63.07;
const FMIN = 10;
const BINS_PER_OCTAVE = 12;

export function spiceOutputToHz(pitch: number) {
  const bin = pitch * PT_SLOPE + PT_OFFSET;
  return FMIN * 2 ** (bin / BINS_PER_OCTAVE);
}

export function spiceConfidence(uncertainty: number) {
  return Math.max(0, Math.min(1, 1 - uncertainty));
}
