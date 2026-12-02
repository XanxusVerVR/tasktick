import { useMemo, useState } from "react";
import type { WorkEntry } from "../../types";
import { dayKeyOf, fmtDate, fmtDuration } from "../../lib/time";
import { byStartDesc, groupBy, totalMs } from "../../lib/entries";
import { entryCountLabel } from "../../lib/summary";
import { normKey } from "../../lib/text";
import { EntryRow } from "../../components/EntryRow";

type Props = {
  entries: WorkEntry[];
  readOnly?: boolean;
  onEdit: (entry: WorkEntry) => void;
  onAdd: () => void;
  onOpenDay: (day: string) => void;
};

const searchText = (entry: WorkEntry) =>
  [entry.title, entry.category ?? "", entry.note ?? "", ...(entry.tags ?? [])]
    .map(normKey)
    .join("\u0000");

export function HistoryView({ entries, readOnly = false, onEdit, onAdd, onOpenDay }: Props) {
  const [query, setQuery] = useState("");
  const active = useMemo(
    () => entries.filter((entry) => !entry.deleted).sort(byStartDesc),
    [entries]
  );

  const needle = normKey(query);
  const matches = useMemo(
    () => (needle ? active.filter((entry) => searchText(entry).includes(needle)) : active),
    [active, needle]
  );

  const days = useMemo(
    () =>
      [...groupBy(matches, (entry) => dayKeyOf(entry.start)).entries()].sort(([a], [b]) =>
        b.localeCompare(a)
      ),
    [matches]
  );

  return (
    <div className="stack">
      <div className="section-head">
        <span>By date</span>
        <button type="button" className="btn ghost small" onClick={onAdd} disabled={readOnly}>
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
          <button type="button" className="btn ghost small" onClick={() => setQuery("")}>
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
        <div className="empty">{active.length === 0 ? "No entries yet." : "No matching entries."}</div>
      )}

      {days.map(([day, list]) => (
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
              {fmtDuration(totalMs(list))} · {entryCountLabel(list.length)}
            </span>
          </div>
          <div className="list">
            {list.map((entry) => (
              <EntryRow key={entry.id} entry={entry} onClick={onEdit} disabled={readOnly} />
            ))}
          </div>
        </div>
      ))}

      {days.length > 0 && (
        <div className="muted small">Latest date: {fmtDate(active[0].start)}</div>
      )}
    </div>
  );
}
