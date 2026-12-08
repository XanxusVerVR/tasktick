import type { WorkEntry } from "../types";
import { fmtDateTime, fmtDuration, fmtTime } from "./time";
import { byStartAsc, groupBy, totalMs } from "./entries";
import { normKey } from "./text";

export type SummaryRow = {
  key: string;
  label: string;
  ms: number;
  count: number;
  tags: string[];
  entries: WorkEntry[];
  isOther?: boolean;
  /** a work item ("category | name") rather than a merged category */
  byItem?: boolean;
};

/** Stands in for an empty field so every field keeps its position. */
const BLANK = "-";
const SEPARATOR = " | ";

export function titleLabel(entry: WorkEntry): string {
  return entry.title.trim() || BLANK;
}

function categoryLabel(entry: WorkEntry): string {
  return entry.category?.trim() || "No category";
}

/** "Consulting | Deck design": the category always comes first. */
function itemLabel(entry: WorkEntry): string {
  return [categoryLabel(entry), titleLabel(entry)].join(SEPARATOR);
}

function latestEntry(entries: WorkEntry[]): WorkEntry {
  return entries.reduce((a, b) => (b.start >= a.start ? b : a));
}

export function groupEntries(
  entries: WorkEntry[],
  mergeByCategory: boolean
): SummaryRow[] {
  const map = groupBy(entries, (entry) => {
    const cat = normKey(entry.category);
    return mergeByCategory ? `cat:${cat}` : `item:${normKey(entry.title)}\u0000${cat}`;
  });

  const rows: SummaryRow[] = [];
  for (const [key, list] of map) {
    const last = latestEntry(list);
    const tags = unionTags(list);
    rows.push({
      key,
      label: mergeByCategory ? categoryLabel(last) : itemLabel(last),
      ms: totalMs(list),
      count: list.length,
      tags,
      entries: list.sort(byStartAsc),
      byItem: !mergeByCategory,
    });
  }

  rows.sort((a, b) => b.ms - a.ms || a.label.localeCompare(b.label));
  return rows;
}

export type TitleGroup = {
  title: string;
  ms: number;
  count: number;
  entries: WorkEntry[];
};

export function groupByTitle(entries: WorkEntry[]): TitleGroup[] {
  return [...groupBy(entries, (entry) => normKey(entry.title)).values()]
    .map((list) => {
      const latest = latestEntry(list);
      return {
        title: titleLabel(latest),
        ms: totalMs(list),
        count: list.length,
        entries: list.sort(byStartAsc),
      };
    })
    .sort((a, b) => b.ms - a.ms || a.title.localeCompare(b.title));
}

export function unionTags(entries: WorkEntry[]): string[] {
  const seen = new Map<string, string>();
  for (const entry of entries) {
    for (const tag of entry.tags) {
      const clean = tag.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function topRows(rows: SummaryRow[], limit = 10): SummaryRow[] {
  if (rows.length <= limit) return rows;
  const top = rows.slice(0, limit);
  const rest = rows.slice(limit);
  const entries = rest.flatMap((r) => r.entries);
  top.push({
    key: "other",
    label: "Other",
    ms: rest.reduce((sum, r) => sum + r.ms, 0),
    count: rest.reduce((sum, r) => sum + r.count, 0),
    tags: unionTags(entries),
    entries: entries.sort(byStartAsc),
    isOther: true,
    byItem: rest[0].byItem,
  });
  return top;
}

export function entryCountLabel(count: number): string {
  return count === 1 ? "1 entry" : `${count} entries`;
}

/**
 * One row as text, without the list number:
 * "Proj | Docs | x | 1h 30m | 2 entries" for a work item,
 * "Proj [x]  1h 30m (2 entries)" for a merged category.
 */
export function rowText(row: SummaryRow, includeTags: boolean): string {
  if (row.byItem) {
    return [
      row.isOther ? `${row.label}${SEPARATOR}${BLANK}` : row.label,
      ...(includeTags ? [row.tags.join(", ") || BLANK] : []),
      fmtDuration(row.ms),
      entryCountLabel(row.count),
    ].join(SEPARATOR);
  }
  const tags = includeTags && row.tags.length ? ` [${row.tags.join(", ")}]` : "";
  return `${row.label}${tags}  ${fmtDuration(row.ms)} (${entryCountLabel(row.count)})`;
}

export function summaryLine(row: SummaryRow, includeTags: boolean, index: number): string {
  return `${index + 1}. ${rowText(row, includeTags)}`;
}

export type SummaryTextInput = {
  title: string;
  entries: WorkEntry[];
  rows: SummaryRow[];
  includeNotes: boolean;
  includeTags: boolean;
  limit?: number;
};

export function buildSummaryText(input: SummaryTextInput): string {
  const { title, entries, rows, includeNotes, includeTags, limit = 10 } = input;
  if (entries.length === 0) {
    return `${title}\nNo records for this period.`;
  }

  const displayRows = includeNotes ? rows : topRows(rows, limit);
  const lines = [
    title,
    `Total: ${fmtDuration(totalMs(entries))} (${entryCountLabel(entries.length)})`,
    "",
    ...displayRows.map((row, i) => summaryLine(row, includeTags, i)),
  ];

  if (includeNotes) {
    const notes = entries
      .filter((e) => (e.note ?? "").trim().length > 0)
      .sort(byStartAsc);
    if (notes.length > 0) {
      lines.push("", "Notes:");
      for (const entry of notes) {
        lines.push(
          [
            `${fmtDateTime(entry.start)}–${fmtTime(entry.end)}`,
            itemLabel(entry),
            (entry.note ?? "").trim(),
          ].join(SEPARATOR)
        );
      }
    }
  }

  return lines.join("\n");
}
