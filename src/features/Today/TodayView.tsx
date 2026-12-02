import { useState } from "react";
import type { Settings, WorkEntry } from "../../types";
import { dayKeyOf, fmtDuration, fmtTime, todayKey } from "../../lib/time";
import {
  buildSummaryText,
  entryCountLabel,
  groupEntries,
} from "../../lib/summary";

type Props = {
  entries: WorkEntry[];
  settings: Settings;
  readOnly?: boolean;
  onEdit: (entry: WorkEntry) => void;
  onAdd: () => void;
};

export function TodayView({
  entries,
  settings,
  readOnly = false,
  onEdit,
  onAdd,
}: Props) {
  const [digestToast, setDigestToast] = useState("");
  const today = todayKey();
  const todays = entries
    .filter((entry) => !entry.deleted && dayKeyOf(entry.start) === today)
    .sort((a, b) => b.start - a.start);
  const total = todays.reduce((sum, entry) => sum + (entry.end - entry.start), 0);
  const digest = buildSummaryText({
    title: `Daily summary (${today})`,
    entries: todays.slice().sort((a, b) => a.start - b.start),
    rows: groupEntries(todays, settings.mergeByCategory),
    includeNotes: settings.includeNotes,
    includeTags: settings.includeTags,
  });

  const flashDigest = (message: string) => {
    setDigestToast(message);
    setTimeout(() => setDigestToast(""), 2200);
  };

  const copyDigest = async () => {
    try {
      await navigator.clipboard.writeText(digest);
      flashDigest("Copied");
    } catch {
      flashDigest("Copy failed");
    }
  };

  const shareDigest = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Daily summary (${today})`, text: digest });
      } catch {
        // dismissed
      }
      return;
    }
    await copyDigest();
  };

  return (
    <div className="stack">
      <div className="card total-card">
        <span className="muted">Today total</span>
        <div className="big">{fmtDuration(total)}</div>
        <span className="muted">{entryCountLabel(todays.length)}</span>
      </div>

      {todays.length > 0 && (
        <div className="card">
          <div className="chart-title">Today's digest</div>
          <div className="chart-sub">Auto-generated from today's entries</div>
          <pre className="summary-box">{digest}</pre>
          <div className="actions">
            <button type="button" className="btn ghost" onClick={copyDigest}>
              Copy
            </button>
            <button type="button" className="btn primary" onClick={shareDigest}>
              Share
            </button>
          </div>
        </div>
      )}

      <div className="section-head">
        <span>Recent</span>
        <button
          type="button"
          className="btn ghost small"
          onClick={onAdd}
          disabled={readOnly}
        >
          + Add past entry
        </button>
      </div>

      {todays.length === 0 && <div className="empty">No entries today.</div>}

      <div className="list">
        {todays.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="entry-row"
            onClick={() => onEdit(entry)}
            disabled={readOnly}
          >
            <div className="entry-main">
              <div className="entry-title">{entry.title}</div>
              <div className="entry-meta">
                {fmtTime(entry.start)}–{fmtTime(entry.end)}
                {entry.category ? ` · ${entry.category}` : ""}
              </div>
              {entry.tags.length > 0 && (
                <div className="chips small-chips">
                  {entry.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className="chip gray">
                      {tag}
                    </span>
                  ))}
                  {entry.tags.length > 3 && (
                    <span className="chip gray">+{entry.tags.length - 3}</span>
                  )}
                </div>
              )}
            </div>
            <div className="entry-right">
              <span className="dur">{fmtDuration(entry.end - entry.start)}</span>
              {entry.note && <span className="note-icon" title="Has a note">📝</span>}
            </div>
          </button>
        ))}
      </div>

      {digestToast && <div className="toast">{digestToast}</div>}
    </div>
  );
}
