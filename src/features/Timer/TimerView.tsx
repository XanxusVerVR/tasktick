import { useEffect, useState } from "react";
import type { Running } from "../../types";
import { fmtDateTime } from "../../lib/time";

function fmtElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${h}:${pad(m)}:${pad(s)}`;
}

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
  const isLong = running !== null && elapsed > 4 * 60 * 60 * 1000;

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
            ? "Still tracking? It auto-stops at 8 hours."
            : "Auto-stops after 8 hours."}
        </div>
      )}

      {readOnly && (
        <div className="hint">Read-only on this device; edits are disabled.</div>
      )}
    </div>
  );
}
