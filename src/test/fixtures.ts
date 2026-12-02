import type { WorkEntry } from "../types";
import { fromGmt8 } from "../lib/time";

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;

/** Build a WorkEntry with sensible defaults; times are GMT+8 wall clock. */
export function makeEntry(partial: Partial<WorkEntry> = {}): WorkEntry {
  const start = partial.start ?? fromGmt8(2026, 12, 3, 9);
  return {
    id: partial.id ?? `e-${Math.random().toString(36).slice(2)}`,
    title: "Work",
    tags: [],
    start,
    end: start + HOUR,
    updatedAt: 1,
    ...partial,
  };
}
