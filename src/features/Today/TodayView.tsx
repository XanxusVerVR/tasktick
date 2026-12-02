import type { WorkEntry } from "../../types";
import { dayKeyOf, fmtDuration, fmtTime, todayKey } from "../../lib/time";
import { entryCountLabel } from "../../lib/summary";

type Props = {
  entries: WorkEntry[];
  onEdit: (entry: WorkEntry) => void;
  onAdd: () => void;
};

export function TodayView({ entries, onEdit, onAdd }: Props) {
  const today = todayKey();
  const todays = entries
    .filter((entry) => !entry.deleted && dayKeyOf(entry.start) === today)
    .sort((a, b) => b.start - a.start);
  const total = todays.reduce((sum, entry) => sum + (entry.end - entry.start), 0);

  return (
    <div className="stack">
      <div className="card total-card">
        <span className="muted">Today total</span>
        <div className="big">{fmtDuration(total)}</div>
        <span className="muted">{entryCountLabel(todays.length)}</span>
      </div>

      <div className="section-head">
        <span>Recent</span>
        <button type="button" className="btn ghost small" onClick={onAdd}>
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
    </div>
  );
}
