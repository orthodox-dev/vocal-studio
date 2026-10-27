import { midiToName, type TargetNote } from "./music.ts";

/** Capture writes from C1 through C8. An octave move that would leave that stays put. */
export const OCTAVE_LOW = 24;
export const OCTAVE_HIGH = 108;

export type OctaveShift = {
  notes: TargetNote[];
  moved: boolean;
};

function inRange(midi: number) {
  return midi >= OCTAVE_LOW && midi <= OCTAVE_HIGH;
}

/**
 * Move pitched notes by one octave.
 * Omit `indexes`, or pass an empty list, to move the whole line.
 * A non-empty list moves only those notes. Rests never move.
 * If any chosen pitch or slide would leave C1–C8, nothing moves.
 */
export function shiftOctave(
  notes: TargetNote[],
  direction: 1 | -1,
  indexes?: readonly number[],
): OctaveShift {
  const delta = direction * 12;
  const chosen = indexes?.length
    ? new Set(indexes.filter((index) => Number.isInteger(index) && index >= 0 && index < notes.length))
    : null;
  const targets = notes.flatMap((note, index) => {
    if (note.midi <= 0) return [];
    if (chosen && !chosen.has(index)) return [];
    return [index];
  });
  if (!targets.length) return { notes, moved: false };

  const fits = targets.every((index) => {
    const note = notes[index];
    const glide = note.glideToMidi && note.glideToMidi > 0 ? note.glideToMidi + delta : null;
    const tones = note.chordTones ?? [];
    return inRange(note.midi + delta) && (glide == null || inRange(glide)) && tones.every((tone) => inRange(tone + delta));
  });
  if (!fits) return { notes, moved: false };

  const moving = new Set(targets);
  return {
    moved: true,
    notes: notes.map((note, index) => {
      if (!moving.has(index)) return note;
      const midi = note.midi + delta;
      const named = midiToName(note.midi);
      return {
        ...note,
        midi,
        label: note.label === named ? midiToName(midi) : note.label,
        glideToMidi: note.glideToMidi && note.glideToMidi > 0 ? note.glideToMidi + delta : note.glideToMidi,
        chordTones: note.chordTones?.map((tone) => tone + delta),
      };
    }),
  };
}
