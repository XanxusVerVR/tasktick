import type { WorkEntry } from "../types";

/** Newest first: the order entries are kept in state and storage. */
export const byStartDesc = (a: WorkEntry, b: WorkEntry) => b.start - a.start;

/** Insert or replace entries by id, returning a new list sorted newest first. */
export function upsertEntries(list: WorkEntry[], changed: WorkEntry[]): WorkEntry[] {
  const byId = new Map(list.map((entry) => [entry.id, entry]));
  for (const entry of changed) byId.set(entry.id, entry);
  return [...byId.values()].sort(byStartDesc);
}
