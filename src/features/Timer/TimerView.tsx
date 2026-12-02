import { useEffect, useState } from "react";
import type { Running } from "../../types";
import { AUTO_STOP_HOURS, AUTO_STOP_MS, fmtDateTime, fmtElapsed } from "../../lib/time";

/** Past this, the hint warns that auto-stop is getting close. */
const LONG_RUN_MS = AUTO_STOP_MS / 2;

type Props = {
  running: Running | null;
  readOnly?: boolean;
  onStart: () => void;
  onStop: (endMs: number) => void;
};

export function TimerView({ running, readOnly = false, onStart, onStop }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const elapsed = running ? now - running.startedAt : 0;
  const isLong = running !== null && elapsed > LONG_RUN_MS;

  return (
    <div className="card timer-card">
      <div className="timer-head">
        <span className="muted">{running ? "Elapsed" : "One tap to track"}</span>
        {running && <span className="muted">{fmtDateTime(running.startedAt)}</span>}
      </div>

      <button
        type="button"
        className={`timer-big${running ? " stop" : ""}`}
        onClick={() => (running ? onStop(Date.now()) : onStart())}
        disabled={readOnly}
      >
        <strong>{fmtElapsed(elapsed)}</strong>
        <small>{readOnly ? "View only" : running ? "Stop" : "Start"}</small>
      </button>

      {running && (
        <div className="elapsed-sub">
          Started at {fmtDateTime(running.startedAt)}
        </div>
      )}

      {running && (
        <div className="hint">
          {isLong
            ? `Still tracking? It auto-stops at ${AUTO_STOP_HOURS} hours.`
            : `Auto-stops after ${AUTO_STOP_HOURS} hours.`}
        </div>
      )}

      {readOnly && (
        <div className="hint">Read-only on this device; edits are disabled.</div>
      )}
    </div>
  );
}
