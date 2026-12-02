import { useMemo, useState } from "react";
import type { PeriodCursor, PeriodType, Settings, WorkEntry } from "../../types";
import type { Bucket } from "../../lib/period";
import {
  dayBuckets,
  defaultCursors,
  navigateCursor,
  periodRange,
  quickOptions,
  weekBuckets,
} from "../../lib/period";
import {
  buildSummaryText,
  entryCountLabel,
  groupByTitle,
  groupEntries,
  summaryLine,
  topRows,
  type SummaryRow,
} from "../../lib/summary";
import { fmtDateTime, fmtDuration, fmtTime } from "../../lib/time";
import { PieChart } from "./PieChart";
import { DailyBarChart } from "./DailyBarChart";
import { ItemRankingBar } from "./ItemRankingBar";

type Props = {
  entries: WorkEntry[];
  settings: Settings;
  initialDay?: string;
  onSettingsChange: (patch: Partial<Settings>) => void;
};

type DetailState = { title: string; entries: WorkEntry[] } | null;

export function SummaryView({
  entries,
  settings,
  initialDay,
  onSettingsChange,
}: Props) {
  const [period, setPeriod] = useState<PeriodType>("day");
  const [cursor, setCursor] = useState<PeriodCursor>(() => ({
    ...defaultCursors(),
    ...(initialDay ? { day: initialDay } : {}),
  }));
  const [detail, setDetail] = useState<DetailState>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState("");

  const range = periodRange(period, cursor);
  const periodEntries = useMemo(
    () =>
      entries
        .filter(
          (entry) =>
            !entry.deleted && entry.start >= range.start && entry.start < range.end
        )
        .sort((a, b) => a.start - b.start),
    [entries, range.start, range.end]
  );
  const rows = useMemo(
    () => groupEntries(periodEntries, settings.mergeByCategory),
    [periodEntries, settings.mergeByCategory]
  );
  const chartRows = useMemo(() => topRows(rows, 10), [rows]);
  const categoryRows = useMemo(
    () => topRows(groupEntries(periodEntries, true), 10),
    [periodEntries]
  );
  const tableRows = useMemo(
    () => (settings.includeNotes ? rows : topRows(rows, 10)),
    [rows, settings.includeNotes]
  );
  const summaryText = useMemo(
    () =>
      buildSummaryText({
        title: range.title,
        entries: periodEntries,
        rows,
        includeNotes: settings.includeNotes,
        includeTags: settings.includeTags,
      }),
    [range.title, periodEntries, rows, settings.includeNotes, settings.includeTags]
  );

  const buckets: Bucket[] = useMemo(
    () =>
      period === "d90"
        ? weekBuckets(range.start, range.end)
        : dayBuckets(range.start, range.end),
    [period, range.start, range.end]
  );
  const bucketValues = useMemo(
    () =>
      buckets.map((bucket) => {
        const list = periodEntries.filter(
          (entry) => entry.start >= bucket.start && entry.start < bucket.end
        );
        return {
          ms: list.reduce((sum, entry) => sum + (entry.end - entry.start), 0),
          count: list.length,
          entries: list,
        };
      }),
    [buckets, periodEntries]
  );

  const quick = quickOptions(period);
  const currentKey =
    period === "day"
      ? cursor.day
      : period === "week"
        ? cursor.week
        : period === "month"
          ? cursor.month
          : cursor.d90;
  const quickActive = quick.map((option) =>
    period === "day"
      ? option.cursor.day === currentKey
      : period === "week"
        ? option.cursor.week === currentKey
        : period === "month"
          ? option.cursor.month === currentKey
          : option.cursor.d90 === currentKey
  );

  const flash = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(""), 2200);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      flash("Copied");
    } catch {
      flash("Copy failed");
    }
  };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: range.title, text: summaryText });
      } catch {
        // user dismissed the share sheet
      }
      return;
    }
    await copy();
  };

  const openRow = (row: SummaryRow) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(row.key)) next.delete(row.key);
      else next.add(row.key);
      return next;
    });
  };

  return (
    <div className="stack">
      <div className="seg">
        {(
          [
            ["day", "Day"],
            ["week", "Week"],
            ["month", "Month"],
            ["d90", "90 days"],
          ] as [PeriodType, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={period === value ? "on" : ""}
            onClick={() => setPeriod(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="range-nav">
        <button
          type="button"
          className="arrow"
          aria-label="Previous period"
          onClick={() => setCursor(navigateCursor(period, cursor, -1))}
        >
          ‹
        </button>
        <div className="mid">
          {range.title.replace(/ summary.*$/, "")}
          <small>{range.rangeLabel}</small>
        </div>
        <button
          type="button"
          className={`arrow${range.isCurrent ? " off" : ""}`}
          aria-label="Next period"
          disabled={range.isCurrent}
          onClick={() => setCursor(navigateCursor(period, cursor, 1))}
        >
          ›
        </button>
      </div>

      <div className="quick">
        {quick.map((option, index) => (
          <button
            key={option.label}
            type="button"
            className={quickActive[index] ? "on" : ""}
            onClick={() => setCursor(option.cursor)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {periodEntries.length === 0 ? (
        <div className="empty">No records for this period.</div>
      ) : (
        <>
          <div className="card chart-card">
            <div className="chart-title">Work item share</div>
            <PieChart
              rows={chartRows}
              theme={settings.theme}
              onSelect={(row) =>
                setDetail({ title: row.label, entries: row.entries })
              }
            />
          </div>

          <div className="card chart-card">
            <div className="chart-title">
              {period === "d90" ? "Weekly total" : "Daily total"}
            </div>
            <div className="chart-sub">
              {period === "d90"
                ? "Bars: weekly hours · Line: trend"
                : "Bars: daily hours · Line: trend"}
            </div>
            <DailyBarChart
              buckets={buckets}
              valuesMs={bucketValues.map((bucket) => bucket.ms)}
              counts={bucketValues.map((bucket) => bucket.count)}
              theme={settings.theme}
              onSelect={(index) => {
                const bucket = buckets[index];
                if (!bucket) return;
                setDetail({
                  title:
                    period === "d90"
                      ? `Week of ${bucket.key}`
                      : `${bucket.key} (${bucket.label})`,
                  entries: bucketValues[index].entries,
                });
              }}
            />
          </div>

          <div className="card chart-card">
            <div className="chart-title">Top work items</div>
            <ItemRankingBar
              rows={chartRows}
              onSelect={(row) =>
                setDetail({ title: row.label, entries: row.entries })
              }
            />
          </div>

          <div className="card chart-card">
            <div className="chart-title">Category share</div>
            <PieChart
              rows={categoryRows}
              theme={settings.theme}
              onSelect={(row) =>
                setDetail({ title: row.label, entries: row.entries })
              }
            />
          </div>

          <div className="card summary-card">
            <div className="switchline">
              <span>Merge by category</span>
              <button
                type="button"
                className={`switch${settings.mergeByCategory ? " on" : ""}`}
                aria-label="Merge by category"
                aria-pressed={settings.mergeByCategory}
                onClick={() =>
                  onSettingsChange({ mergeByCategory: !settings.mergeByCategory })
                }
              />
            </div>
            <label className="checkline">
              <input
                type="checkbox"
                checked={settings.includeNotes}
                onChange={(event) =>
                  onSettingsChange({ includeNotes: event.target.checked })
                }
              />
              Include notes
            </label>
            <label className="checkline">
              <input
                type="checkbox"
                checked={settings.includeTags}
                onChange={(event) =>
                  onSettingsChange({ includeTags: event.target.checked })
                }
              />
              Include tags
            </label>

            <div className="summary-meta">
              <span>
                Total: {fmtDuration(periodEntries.reduce((sum, e) => sum + (e.end - e.start), 0))}
              </span>
              <span>{periodEntries.length} entries</span>
            </div>

            <pre className="summary-box">{summaryText}</pre>

            <div className="actions">
              <button type="button" className="btn ghost" onClick={copy}>
                Copy
              </button>
              <button type="button" className="btn primary" onClick={share}>
                Share
              </button>
            </div>
          </div>

          <div className="card">
            <div className="chart-title">Rows</div>
            {tableRows.map((row, index) => (
              <div key={row.key} className="summary-group">
                <button
                  type="button"
                  className="summary-row"
                  onClick={() => openRow(row)}
                >
                  <span className="summary-row-label">
                    {summaryLine(row, settings.includeTags, index).replace(/^[0-9]+\. /, "")}
                  </span>
                  <span className="summary-caret">
                    {expanded.has(row.key) ? "Tap to collapse" : "Tap to expand"}
                  </span>
                </button>
                {expanded.has(row.key) && (
                  <div className="group-entries">
                    {settings.mergeByCategory && (
                      <div className="group-subrows">
                        {groupByTitle(row.entries).map((sub) => (
                          <div key={sub.title} className="group-subrow">
                            <span className="group-subtitle">{sub.title}</span>
                            <span className="group-submeta">
                              {fmtDuration(sub.ms)} · {entryCountLabel(sub.count)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {row.entries.map((entry) => (
                      <div key={entry.id} className="group-entry">
                        <span className="group-entry-title">
                          {entry.title}
                          {entry.note && <span className="note-icon">📝</span>}
                        </span>
                        <span className="group-entry-time">
                          {fmtDateTime(entry.start)}–{fmtTime(entry.end)}
                        </span>
                        <span className="dur">{fmtDuration(entry.end - entry.start)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {detail && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="sheet">
            <div className="sheet-handle" />
            <div className="sheet-head">
              <h3>{detail.title}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDetail(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="muted small">
              {fmtDuration(detail.entries.reduce((sum, e) => sum + (e.end - e.start), 0))} ·{" "}
              {detail.entries.length} entries
            </div>
            <div className="list">
              {detail.entries.map((entry) => (
                <div key={entry.id} className="entry-row static">
                  <div className="entry-main">
                    <div className="entry-title">{entry.title}</div>
                    <div className="entry-meta">
                      {fmtDateTime(entry.start)}–{fmtTime(entry.end)}
                      {entry.category ? ` · ${entry.category}` : ""}
                    </div>
                  </div>
                  <div className="entry-right">
                    <span className="dur">{fmtDuration(entry.end - entry.start)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
