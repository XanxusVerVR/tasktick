import type { WorkEntry } from "../types";
import { fmtDateTime, fromInputDateTime } from "./time";
import { cleanDetails } from "./details";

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
    // Left out when empty, so older backups and exports look the same.
    details: entry.details,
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

function toMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const normalized = value.trim().replace(" ", "T");
    return fromInputDateTime(normalized) ?? fromInputDateTime(value.trim());
  }
  return null;
}

/** Parse a TaskTick JSON backup; throws with a readable message on bad input. */
export function parseJSONBackup(text: string): WorkEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Not valid JSON.");
  }

  const list = Array.isArray(parsed)
    ? parsed
    : (parsed as { entries?: unknown })?.entries;
  if (!Array.isArray(list)) throw new Error("No entries array found.");

  const now = Date.now();
  const entries: WorkEntry[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const title = typeof row.title === "string" ? row.title.trim() : "";
    const category =
      typeof row.category === "string" && row.category.trim()
        ? row.category.trim()
        : undefined;
    // The work name is optional; an entry needs a name or a category.
    if (!title && !category) continue;
    const start = toMs(row.start);
    const end = toMs(row.end);
    if (start === null || end === null || end <= start) continue;
    entries.push({
      id:
        typeof row.id === "string" && row.id.trim()
          ? row.id
          : crypto.randomUUID(),
      title,
      category,
      tags: Array.isArray(row.tags)
        ? row.tags.filter((tag): tag is string => typeof tag === "string")
        : [],
      start,
      end,
      note:
        typeof row.note === "string" && row.note.trim()
          ? row.note.trim()
          : undefined,
      details: cleanDetails(row.details),
      deleted: row.deleted === true,
      updatedAt: now,
      pending: true,
    });
  }
  if (entries.length === 0) throw new Error("No valid entries found.");
  return entries;
}
