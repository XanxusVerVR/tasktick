import type { EditorDraft, Running, Segment } from "../types";
import { AUTO_STOP_MS, pausedSince, runningElapsed, runningSegments } from "../lib/time";
import { notesBySegment, notesText, takenNotes } from "../lib/timerNotes";

type AutoStop = EditorDraft["autoStopped"];

/** An unsaved entry for the editor; it gets a real id when saved. */
export function newEntryDraft(start: number, end: number, autoStopped?: AutoStop): EditorDraft {
  return {
    mode: "new",
    ...(autoStopped ? { autoStopped } : {}),
    entry: { id: "", title: "", tags: [], start, end, updatedAt: 0, pending: true },
  };
}

/** Default range for "Add past entry": the hour before `now`. */
export function pastEntryDraft(now: number): EditorDraft {
  return newEntryDraft(now - 60 * 60 * 1000, now);
}

/**
 * The draft for a stopped timer's active stretches: a plain entry for one
 * stretch, or one entry per stretch when it was paused and resumed.
 */
export function segmentsDraft(segments: Segment[], autoStopped?: AutoStop): EditorDraft {
  const draft = newEntryDraft(segments[0].start, segments[segments.length - 1].end, autoStopped);
  const fromTimer = { ...draft, fromTimer: true as const };
  return segments.length > 1 ? { ...fromTimer, segments } : fromTimer;
}

/** The first `limitMs` of active time, cutting the stretch that crosses it. */
export function capSegments(segments: Segment[], limitMs: number): Segment[] {
  const capped: Segment[] = [];
  let left = limitMs;
  for (const segment of segments) {
    if (left <= 0) break;
    const end = Math.min(segment.end, segment.start + left);
    capped.push({ start: segment.start, end });
    left -= end - segment.start;
  }
  return capped;
}

/** Put the timer's notes on its draft: split by stretch when it was paused. */
function withNotes(draft: EditorDraft, running: Running): EditorDraft {
  const notes = takenNotes(running);
  if (notes.length === 0) return draft;
  if (draft.segments) return { ...draft, segmentNotes: notesBySegment(notes, draft.segments) };
  return { ...draft, entry: { ...draft.entry, note: notesText(notes) } };
}

/** The draft for stopping `running` at `now`. */
export function stopDraft(running: Running, now: number): EditorDraft {
  const segments = runningSegments(running, now);
  // No active time at all (paused straight away): offer the bare range.
  if (segments.length === 0) {
    const draft = newEntryDraft(running.startedAt, pausedSince(running) ?? now);
    return withNotes({ ...draft, fromTimer: true }, running);
  }
  return withNotes(segmentsDraft(segments), running);
}

/**
 * If the running timer has accumulated the auto-stop limit of active time,
 * the draft to open, capped at exactly AUTO_STOP_MS of active time. A timer
 * left paused for AUTO_STOP_MS is stopped too, keeping what it had. Otherwise
 * null.
 */
export function autoStopDraft(running: Running | null, now: number): EditorDraft | null {
  if (!running) return null;
  if (runningElapsed(running, now) >= AUTO_STOP_MS) {
    const segments = capSegments(runningSegments(running, now), AUTO_STOP_MS);
    return withNotes(segmentsDraft(segments, "limit"), running);
  }
  const pausedAt = pausedSince(running);
  if (pausedAt !== null && now - pausedAt >= AUTO_STOP_MS) {
    return { ...stopDraft(running, pausedAt), autoStopped: "paused" };
  }
  return null;
}
