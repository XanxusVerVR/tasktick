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
  rowText,
  titleLabel,
  topRows,
  type SummaryRow,
} from "../../lib/summary";
import { byStartAsc, durationMs, totalMs } from "../../lib/entries";
import { fmtDateTime, fmtDuration, fmtTime } from "../../lib/time";
import { EntryRow } from "../../components/EntryRow";
import { Sheet } from "../../components/Sheet";
import { ShareActions } from "../../components/ShareActions";
import { SwitchLine } from "../../components/SwitchLine";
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

const PERIODS: [PeriodType, string][] = [
  ["day", "Day"],
  ["week", "Week"],
  ["month", "Month"],
  ["d90", "90 days"],
];

/** Rows shown in charts and (without notes) in the text summary. */
const TOP_ROWS = 10;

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

  const range = periodRange(period, cursor);
  const periodEntries = useMemo(
    () =>
      entries
        .filter(
          (entry) =>
            !entry.deleted && entry.start >= range.start && entry.start < range.end
        )
        .sort(byStartAsc),
    [entries, range.start, range.end]
  );
  const rows = useMemo(
    () => groupEntries(periodEntries, settings.mergeByCategory),
    [periodEntries, settings.mergeByCategory]
  );
  const chartRows = useMemo(() => topRows(rows, TOP_ROWS), [rows]);
  const categoryRows = useMemo(
    () => topRows(groupEntries(periodEntries, true), TOP_ROWS),
    [periodEntries]
  );
  const tableRows = settings.includeNotes ? rows : chartRows;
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
        return { ms: totalMs(list), count: list.length, entries: list };
      }),
    [buckets, periodEntries]
  );

  const quick = quickOptions(period);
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
        {PERIODS.map(([value, label]) => (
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
          {range.name}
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
        {quick.map((option) => (
          <button
            key={option.label}
            type="button"
            className={option.cursor[period] === cursor[period] ? "on" : ""}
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
            <div className="chart-title">
              {settings.mergeByCategory ? "Category share" : "Work item share"}
            </div>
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
            <div className="chart-title">
              {settings.mergeByCategory ? "Top categories" : "Top work items"}
            </div>
            <ItemRankingBar
              rows={chartRows}
              onSelect={(row) =>
                setDetail({ title: row.label, entries: row.entries })
              }
            />
          </div>

          {!settings.mergeByCategory && (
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
          )}

          <div className="card summary-card">
            <SwitchLine
              label="Merge by category"
              on={settings.mergeByCategory}
              onToggle={(mergeByCategory) => onSettingsChange({ mergeByCategory })}
            />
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
                Total: {fmtDuration(totalMs(periodEntries))}
              </span>
              <span>{entryCountLabel(periodEntries.length)}</span>
            </div>

            <pre className="summary-box">{summaryText}</pre>

            <ShareActions title={range.title} text={summaryText} />
          </div>

          <div className="card">
            <div className="chart-title">Rows</div>
            {tableRows.map((row) => (
              <div key={row.key} className="summary-group">
                <button
                  type="button"
                  className="summary-row"
                  onClick={() => openRow(row)}
                >
                  <span className="summary-row-label">
                    {rowText(row, settings.includeTags)}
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
                          <div key={sub.entries[0].id} className="group-subrow">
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
                          {titleLabel(entry)}
                          {entry.note && <span className="note-icon">📝</span>}
                        </span>
                        <span className="group-entry-time">
                          {fmtDateTime(entry.start)}–{fmtTime(entry.end)}
                        </span>
                        <span className="dur">{fmtDuration(durationMs(entry))}</span>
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
        <Sheet title={detail.title} onClose={() => setDetail(null)}>
          <div className="muted small">
            {fmtDuration(totalMs(detail.entries))} · {entryCountLabel(detail.entries.length)}
          </div>
          <div className="list">
            {detail.entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} showDate compact />
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
