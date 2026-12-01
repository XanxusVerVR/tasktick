import type { WorkEntry } from "../types";
import { fmtDateTime, fmtDuration, fmtTime } from "./time";

export type SummaryRow = {
  key: string;
  label: string;
  ms: number;
  count: number;
  tags: string[];
  entries: WorkEntry[];
  isOther?: boolean;
};

export function normKey(value: string | undefined | null): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function latestEntry(entries: WorkEntry[]): WorkEntry {
  return entries.reduce((a, b) => (b.start >= a.start ? b : a));
}

export function groupEntries(
  entries: WorkEntry[],
  mergeByCategory: boolean
): SummaryRow[] {
  const map = new Map<string, WorkEntry[]>();
  for (const entry of entries) {
    const cat = normKey(entry.category);
    const key = mergeByCategory
      ? `cat:${cat}`
      : `item:${normKey(entry.title)}\u0000${cat}`;
    const list = map.get(key) ?? [];
    list.push(entry);
    map.set(key, list);
  }

  const rows: SummaryRow[] = [];
  for (const [key, list] of map) {
    const last = latestEntry(list);
    const tags = unionTags(list);
    let label: string;
    if (mergeByCategory) {
      label = last.category?.trim() || "No category";
    } else {
      const title = last.title.trim();
      const category = last.category?.trim();
      label = category ? `${title} · ${category}` : title;
    }
    rows.push({
      key,
      label,
      ms: list.reduce((sum, e) => sum + Math.max(0, e.end - e.start), 0),
      count: list.length,
      tags,
      entries: list.sort((a, b) => a.start - b.start),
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
  const map = new Map<string, WorkEntry[]>();
  for (const entry of entries) {
    const key = normKey(entry.title);
    const list = map.get(key) ?? [];
    list.push(entry);
    map.set(key, list);
  }
  return [...map.values()]
    .map((list) => {
      const latest = latestEntry(list);
      return {
        title: latest.title.trim(),
        ms: list.reduce((sum, e) => sum + Math.max(0, e.end - e.start), 0),
        count: list.length,
        entries: list.sort((a, b) => a.start - b.start),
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
    entries: entries.sort((a, b) => a.start - b.start),
    isOther: true,
  });
  return top;
}

export function entryCountLabel(count: number): string {
  return count === 1 ? "1 entry" : `${count} entries`;
}

export function summaryLine(row: SummaryRow, includeTags: boolean, index: number): string {
  const tags =
    includeTags && row.tags.length ? ` [${row.tags.join(", ")}]` : "";
  return `${index + 1}. ${row.label}${tags}  ${fmtDuration(row.ms)} (${entryCountLabel(row.count)})`;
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

  const totalMs = entries.reduce((sum, e) => sum + Math.max(0, e.end - e.start), 0);
  const displayRows = includeNotes ? rows : topRows(rows, limit);
  const lines = [
    title,
    `Total: ${fmtDuration(totalMs)} (${entryCountLabel(entries.length)})`,
    "",
    ...displayRows.map((row, i) => summaryLine(row, includeTags, i)),
  ];

  if (includeNotes) {
    const notes = entries
      .filter((e) => (e.note ?? "").trim().length > 0)
      .sort((a, b) => a.start - b.start);
    if (notes.length > 0) {
      lines.push("", "Notes:");
      for (const entry of notes) {
        const category = entry.category?.trim();
        const head = category ? `${entry.title} · ${category}` : entry.title;
        lines.push(
          `${fmtDateTime(entry.start)}–${fmtTime(entry.end)} · ${head} · ${(entry.note ?? "").trim()}`
        );
      }
    }
  }

  return lines.join("\n");
}
