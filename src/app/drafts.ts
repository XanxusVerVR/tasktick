import type { EditorDraft, Running } from "../types";
import { AUTO_STOP_MS, runningElapsed } from "../lib/time";

/** An unsaved entry for the editor; it gets a real id when saved. */
export function newEntryDraft(start: number, end: number, autoStopped = false): EditorDraft {
  return {
    mode: "new",
    ...(autoStopped ? { autoStopped: true } : {}),
    entry: { id: "", title: "", tags: [], start, end, updatedAt: 0, pending: true },
  };
}

/** Default range for "Add past entry": the hour before `now`. */
export function pastEntryDraft(now: number): EditorDraft {
  return newEntryDraft(now - 60 * 60 * 1000, now);
}

/**
 * If the running timer has accumulated the auto-stop limit of active time,
 * the draft to open, capped at exactly AUTO_STOP_MS. Otherwise null.
 */
export function autoStopDraft(running: Running | null, now: number): EditorDraft | null {
  if (!running || runningElapsed(running, now) < AUTO_STOP_MS) return null;
  return newEntryDraft(running.startedAt, running.startedAt + AUTO_STOP_MS, true);
}
