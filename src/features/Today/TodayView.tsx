import { useMemo } from "react";
import type { Settings, WorkEntry } from "../../types";
import { fmtDuration } from "../../lib/time";
import { defaultCursors, periodRange } from "../../lib/period";
import { byStartAsc, byStartDesc, totalMs } from "../../lib/entries";
import { buildSummaryText, entryCountLabel, groupEntries } from "../../lib/summary";
import { EntryRow } from "../../components/EntryRow";
import { ShareActions } from "../../components/ShareActions";

type Props = {
  entries: WorkEntry[];
  settings: Settings;
  readOnly?: boolean;
  onEdit: (entry: WorkEntry) => void;
  onAdd: () => void;
};

export function TodayView({ entries, settings, readOnly = false, onEdit, onAdd }: Props) {
  const today = periodRange("day", defaultCursors());
  const todays = useMemo(
    () =>
      entries
        .filter((e) => !e.deleted && e.start >= today.start && e.start < today.end)
        .sort(byStartDesc),
    [entries, today.start, today.end]
  );
  const digest = useMemo(
    () =>
      buildSummaryText({
        title: today.title,
        entries: todays.slice().sort(byStartAsc),
        rows: groupEntries(todays, settings.mergeByCategory),
        includeNotes: settings.includeNotes,
        includeTags: settings.includeTags,
      }),
    [today.title, todays, settings.mergeByCategory, settings.includeNotes, settings.includeTags]
  );

  return (
    <div className="stack">
      <div className="card total-card">
        <span className="muted">Today total</span>
        <div className="big">{fmtDuration(totalMs(todays))}</div>
        <span className="muted">{entryCountLabel(todays.length)}</span>
      </div>

      {todays.length > 0 && (
        <div className="card">
          <div className="chart-title">Today's digest</div>
          <div className="chart-sub">Auto-generated from today's entries</div>
          <pre className="summary-box">{digest}</pre>
          <ShareActions title={today.title} text={digest} />
        </div>
      )}

      <div className="section-head">
        <span>Recent</span>
        <button type="button" className="btn ghost small" onClick={onAdd} disabled={readOnly}>
          + Add past entry
        </button>
      </div>

      {todays.length === 0 && <div className="empty">No entries today.</div>}

      <div className="list">
        {todays.map((entry) => (
          <EntryRow key={entry.id} entry={entry} onClick={onEdit} disabled={readOnly} />
        ))}
      </div>
    </div>
  );
}
