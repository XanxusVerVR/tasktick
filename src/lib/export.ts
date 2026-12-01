import type { WorkEntry } from "../types";
import { fmtDateTime } from "./time";

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toJSON(entries: WorkEntry[]): string {
  const clean = entries.map((entry) => ({
    id: entry.id,
    title: entry.title,
    category: entry.category ?? null,
    tags: entry.tags,
    start: fmtDateTime(entry.start),
    end: fmtDateTime(entry.end),
    note: entry.note ?? null,
    deleted: Boolean(entry.deleted),
  }));
  return JSON.stringify({ exportedAt: fmtDateTime(Date.now()), entries: clean }, null, 2);
}

export function toCSV(entries: WorkEntry[]): string {
  const header = [
    "id",
    "title",
    "category",
    "tags",
    "start",
    "end",
    "note",
    "deleted",
  ];
  const rows = entries.map((entry) =>
    [
      entry.id,
      entry.title,
      entry.category ?? "",
      entry.tags.join(";"),
      fmtDateTime(entry.start),
      fmtDateTime(entry.end),
      entry.note ?? "",
      entry.deleted ? "true" : "false",
    ]
      .map((value) => csvCell(String(value)))
      .join(",")
  );
  return [header.join(","), ...rows].join("\n");
}

export function downloadFile(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
