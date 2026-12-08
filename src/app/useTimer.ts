import { useCallback, useEffect, useState } from "react";
import type { EditorDraft, Running, TimerNotesPatch } from "../types";
import { loadRunning, persistRunning } from "../lib/db";
import { autoStopDraft, stopDraft } from "./drafts";

const AUTO_STOP_CHECK_MS = 30_000;

/**
 * The one-tap timer. Pausing closes the current active stretch; resuming
 * starts a new one. Stopping it (by hand, after 8 hours of active time, or
 * after 8 hours paused) hands a draft to `openEditor`, which must be a stable
 * function. The draft keeps real times: one entry per active stretch, so
 * paused gaps are never saved as work.
 */
export function useTimer(openEditor: (draft: EditorDraft) => void) {
  const [running, setRunningState] = useState<Running | null>(null);

  const setRunning = useCallback((next: Running | null) => {
    setRunningState(next);
    persistRunning(next);
  }, []);

  /** Pick up a timer left running by a previous visit. */
  const restore = useCallback(() => {
    const stored = loadRunning();
    const draft = autoStopDraft(stored, Date.now());
    if (draft) {
      persistRunning(null);
      openEditor(draft);
    } else {
      setRunningState(stored);
    }
  }, [openEditor]);

  useEffect(() => {
    if (!running) return;
    let id: number | undefined;
    /** Returns true once the timer has been auto-stopped. */
    const check = () => {
      const draft = autoStopDraft(running, Date.now());
      if (!draft) return false;
      // Stop checking right away rather than on the next render, so the
      // auto-stop can never fire twice for the same timer.
      window.clearInterval(id);
      setRunning(null);
      openEditor(draft);
      return true;
    };
    if (check()) return;
    id = window.setInterval(check, AUTO_STOP_CHECK_MS);
    return () => window.clearInterval(id);
  }, [running, setRunning, openEditor]);

  const start = useCallback(() => {
    const now = Date.now();
    setRunning({ startedAt: now, segments: [], resumedAt: now });
  }, [setRunning]);

  const pause = useCallback(() => {
    if (!running || running.resumedAt === null) return;
    setRunning({
      ...running,
      segments: [...running.segments, { start: running.resumedAt, end: Date.now() }],
      resumedAt: null,
    });
  }, [running, setRunning]);

  const resume = useCallback(() => {
    if (!running || running.resumedAt !== null) return;
    setRunning({ ...running, resumedAt: Date.now() });
  }, [running, setRunning]);

  const setNotes = useCallback(
    (patch: TimerNotesPatch) => {
      if (running) setRunning({ ...running, ...patch });
    },
    [running, setRunning]
  );

  const stop = useCallback(
    (endMs: number) => {
      if (!running) return;
      setRunning(null);
      openEditor(stopDraft(running, endMs));
    },
    [running, setRunning, openEditor]
  );

  return { running, restore, start, pause, resume, setNotes, stop };
}
