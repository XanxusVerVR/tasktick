import type { WorkEntry } from "../types";

/** Newest first: the order entries are kept in state and storage. */
export const byStartDesc = (a: WorkEntry, b: WorkEntry) => b.start - a.start;

/** Oldest first: the order entries are listed inside a summary. */
export const byStartAsc = (a: WorkEntry, b: WorkEntry) => a.start - b.start;

/** Insert or replace entries by id, returning a new list sorted newest first. */
export function upsertEntries(list: WorkEntry[], changed: WorkEntry[]): WorkEntry[] {
  const byId = new Map(list.map((entry) => [entry.id, entry]));
  for (const entry of changed) byId.set(entry.id, entry);
  return [...byId.values()].sort(byStartDesc);
}

/** An entry's length; a malformed entry (end before start) counts as 0. */
export function durationMs(entry: Pick<WorkEntry, "start" | "end">): number {
  return Math.max(0, entry.end - entry.start);
}

export function totalMs(entries: readonly Pick<WorkEntry, "start" | "end">[]): number {
  return entries.reduce((sum, entry) => sum + durationMs(entry), 0);
}

/** Group items by key, keeping first-seen key order and item order. */
export function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
