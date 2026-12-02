import { useMemo, useState } from "react";
import type { WorkEntry } from "../../types";
import { dayKeyOf, fmtDuration, fmtDate, fmtTime } from "../../lib/time";
import { entryCountLabel, normKey } from "../../lib/summary";

type Props = {
  entries: WorkEntry[];
  readOnly?: boolean;
  onEdit: (entry: WorkEntry) => void;
  onAdd: () => void;
  onOpenDay: (day: string) => void;
};

export function HistoryView({
  entries,
  readOnly = false,
  onEdit,
  onAdd,
  onOpenDay,
}: Props) {
  const [query, setQuery] = useState("");
  const active = useMemo(
    () => entries.filter((entry) => !entry.deleted).sort((a, b) => b.start - a.start),
    [entries]
  );

  const needle = normKey(query);
  const matches = useMemo(() => {
    if (!needle) return active;
    return active.filter((entry) => {
      const haystack = [
        entry.title,
        entry.category ?? "",
        entry.note ?? "",
        ...(entry.tags ?? []),
      ]
        .map(normKey)
        .join("\u0000");
      return haystack.includes(needle);
    });
  }, [active, needle]);

  const byDay = new Map<string, WorkEntry[]>();
  for (const entry of matches) {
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
        <button
          type="button"
          className="btn ghost small"
          onClick={onAdd}
          disabled={readOnly}
        >
          + Add past entry
        </button>
      </div>

      <div className="history-search">
        <input
          className="input"
          type="search"
          value={query}
          placeholder="Search work name, category, tag or note"
          aria-label="Search entries"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setQuery("")}
          >
            Clear
          </button>
        )}
      </div>

      {query && (
        <div className="muted small">
          {entryCountLabel(matches.length)} match "{query.trim()}".
        </div>
      )}

      {days.length === 0 && (
        <div className="empty">
          {active.length === 0 ? "No entries yet." : "No matching entries."}
        </div>
      )}

      {days.map(([day, list]) => {
        const total = list.reduce((sum, entry) => sum + (entry.end - entry.start), 0);
        return (
          <div key={day} className="day-block">
            <div className="day-head">
              <button
                type="button"
                className="day-date day-link"
                aria-label={`Open daily summary for ${day}`}
                onClick={() => onOpenDay(day)}
              >
                {day} ›
              </button>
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
