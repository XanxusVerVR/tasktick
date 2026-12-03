import { useCallback, useEffect, useState } from "react";
import type { EditorDraft, Running } from "../types";
import { loadRunning, persistRunning } from "../lib/db";
import { runningElapsed } from "../lib/time";
import { autoStopDraft, newEntryDraft } from "./drafts";

const AUTO_STOP_CHECK_MS = 30_000;

/**
 * The one-tap timer. Pausing freezes the active time; resuming starts a new
 * segment. Stopping it (by hand or by the 8-hour auto-stop) hands a draft
 * entry to `openEditor`, which must be a stable function. The draft's range
 * covers only active (unpaused) time.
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

  const start = useCallback(
    () =>
      setRunning({
        startedAt: Date.now(),
        elapsedMs: 0,
        resumedAt: Date.now(),
      }),
    [setRunning]
  );

  const pause = useCallback(() => {
    if (!running || running.resumedAt === null) return;
    setRunning({
      ...running,
      elapsedMs: runningElapsed(running, Date.now()),
      resumedAt: null,
    });
  }, [running, setRunning]);

  const resume = useCallback(() => {
    if (!running || running.resumedAt !== null) return;
    setRunning({ ...running, resumedAt: Date.now() });
  }, [running, setRunning]);

  const stop = useCallback(
    (endMs: number) => {
      if (!running) return;
      const active = runningElapsed(running, endMs);
      setRunning(null);
      openEditor(newEntryDraft(running.startedAt, running.startedAt + active));
    },
    [running, setRunning, openEditor]
  );

  return { running, restore, start, pause, resume, stop };
}
