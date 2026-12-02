import { useCallback, useEffect, useState } from "react";
import type { EditorDraft, Running } from "../types";
import { loadRunning, persistRunning } from "../lib/db";
import { autoStopDraft, newEntryDraft } from "./drafts";

const AUTO_STOP_CHECK_MS = 30_000;

/**
 * The one-tap timer. Stopping it (by hand or by the 8-hour auto-stop)
 * hands a draft entry to `openEditor`, which must be a stable function.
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

  const start = useCallback(() => setRunning({ startedAt: Date.now() }), [setRunning]);

  const stop = useCallback(
    (endMs: number) => {
      if (!running) return;
      setRunning(null);
      openEditor(newEntryDraft(running.startedAt, endMs));
    },
    [running, setRunning, openEditor]
  );

  return { running, restore, start, stop };
}
