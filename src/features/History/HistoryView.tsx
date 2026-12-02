import type { WorkEntry } from "../../types";
import { dayKeyOf, fmtDuration, fmtDate, fmtTime } from "../../lib/time";
import { entryCountLabel } from "../../lib/summary";

type Props = {
  entries: WorkEntry[];
  onEdit: (entry: WorkEntry) => void;
  onAdd: () => void;
};

export function HistoryView({ entries, onEdit, onAdd }: Props) {
  const active = entries.filter((entry) => !entry.deleted).sort((a, b) => b.start - a.start);
  const byDay = new Map<string, WorkEntry[]>();
  for (const entry of active) {
    const key = dayKeyOf(entry.start);
    const list = byDay.get(key) ?? [];
    list.push(entry);
    byDay.set(key, list);
  }
  const days = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));

  return (
    <div className="stack">
      <div className="section-head">
        <span>By date</span>
        <button type="button" className="btn ghost small" onClick={onAdd}>
          + Add past entry
        </button>
      </div>

      {days.length === 0 && <div className="empty">No entries yet.</div>}

      {days.map(([day, list]) => {
        const total = list.reduce((sum, entry) => sum + (entry.end - entry.start), 0);
        return (
          <div key={day} className="day-block">
            <div className="day-head">
              <span className="day-date">{day}</span>
              <span className="day-sum">
                {fmtDuration(total)} · {entryCountLabel(list.length)}
              </span>
            </div>
            <div className="list">
              {list.map((entry) => (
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
                    {entry.note && (
                      <span className="note-icon" title="Has a note">
                        📝
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {days.length > 0 && (
        <div className="muted small">
          Latest date: {fmtDate(active[0].start)}
        </div>
      )}
    </div>
  );
}
