import type { Running, Segment, TimerNote } from "../types";
import { cleanLabel } from "./text";
import { fmtTime } from "./time";

/** A note's time as shown and saved: "14:32" (GMT+8). */
export const noteTime = (at: number) => fmtTime(at).slice(0, 5);

/**
 * Everything noted on the timer, oldest first, including text typed but not
 * added yet. Blank notes are dropped.
 */
export function takenNotes(running: Running): TimerNote[] {
  const all = [...(running.notes ?? []), ...(running.noteDraft ? [running.noteDraft] : [])];
  return all.map(({ at, text }) => ({ at, text: cleanLabel(text) })).filter(({ text }) => text);
}

/** One line per note: "14:32 text". */
export function notesText(notes: TimerNote[]): string {
  return notes.map(({ at, text }) => `${noteTime(at)} ${text}`).join("\n");
}

/**
 * The note text for each stretch. A note belongs to the last stretch that had
 * started when it was written, so one written while paused goes with the work
 * before the pause.
 */
export function notesBySegment(notes: TimerNote[], segments: Segment[]): string[] {
  const groups: TimerNote[][] = segments.map(() => []);
  for (const note of notes) {
    const index = segments.findLastIndex((segment) => segment.start <= note.at);
    groups[Math.max(0, index)].push(note);
  }
  return groups.map(notesText);
}
