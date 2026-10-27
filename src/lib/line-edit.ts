import type { TargetNote } from "./music.ts";

/** Where a new note or pause goes: just after the last selected event, or at the end. */
export function insertIndex(length: number, selected: readonly number[]) {
  let last = -1;
  for (const index of selected) {
    if (!Number.isInteger(index) || index < 0 || index >= length) continue;
    if (index > last) last = index;
  }
  return last < 0 ? length : last + 1;
}

export function insertEvent(notes: readonly TargetNote[], selected: readonly number[], event: TargetNote) {
  const index = insertIndex(notes.length, selected);
  const next = notes.slice();
  next.splice(index, 0, event);
  return { notes: next, index };
}

/** Pitch for a new note: the selected note, otherwise the last pitched note, otherwise the fallback. */
export function nextNotePitch(notes: readonly TargetNote[], selected: readonly number[], fallback: number) {
  for (const index of selected) {
    const note = notes[index];
    if (note && note.midi > 0) return note.midi;
  }
  for (let index = notes.length - 1; index >= 0; index--) {
    if (notes[index].midi > 0) return notes[index].midi;
  }
  return fallback;
}

/** Drop pauses in front of the line so the first note is on beat one. Later pauses stay. */
export function dropLeadingRests(notes: readonly TargetNote[]) {
  const start = notes.findIndex((note) => note.midi > 0);
  if (start <= 0) return notes;
  return notes.slice(start);
}

/** Drop selected notes, or selected pauses. The other kind stays, and the gap closes. */
export function eraseWhere(notes: readonly TargetNote[], selected: readonly number[], kind: "note" | "pause") {
  const drop = new Set<number>();
  for (const index of selected) {
    const note = notes[index];
    if (!note) continue;
    if (kind === "note" ? note.midi > 0 : note.midi <= 0) drop.add(index);
  }
  if (!drop.size) return notes;
  return notes.filter((_, index) => !drop.has(index));
}
