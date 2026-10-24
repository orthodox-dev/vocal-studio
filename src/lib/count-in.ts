/** Click times for one count-in bar. Recording begins on the next beat one. */
export function countInSchedule(beats: number, bpm: number, startSec: number) {
  const safeBeats = Math.max(1, Math.round(beats));
  const safeBpm = Math.min(240, Math.max(40, bpm));
  const beatSec = 60 / safeBpm;
  const clicks = Array.from({ length: safeBeats }, (_, index) => startSec + index * beatSec);
  return { beatSec, clicks, recordAt: startSec + safeBeats * beatSec, beats: safeBeats, bpm: safeBpm };
}
