import type { Running, Segment } from "../types";

/** All date math and formatting is fixed to GMT+8 (Asia/Taipei has no DST). */
export const GMT8_OFFSET_MS = 8 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export type Parts = {
  y: number;
  m: number;
  d: number;
  h: number;
  mi: number;
  s: number;
  dow: number;
};

export function partsGmt8(ms: number): Parts {
  const d = new Date(ms + GMT8_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
    dow: d.getUTCDay(),
  };
}

export function fromGmt8(y: number, m: number, d: number, h = 0, mi = 0, s = 0) {
  return Date.UTC(y, m - 1, d, h, mi, s) - GMT8_OFFSET_MS;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function dayKeyOf(ms: number): string {
  const p = partsGmt8(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function dayKeyToMs(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return fromGmt8(y, m, d);
}

export function addDays(key: string, n: number): string {
  return dayKeyOf(dayKeyToMs(key) + n * DAY_MS);
}

export function weekStartKeyOf(dayKey: string): string {
  const start = dayKeyToMs(dayKey);
  const p = partsGmt8(start);
  const offset = (p.dow + 6) % 7;
  return dayKeyOf(start - offset * DAY_MS);
}

export function monthKeyOf(ms: number): string {
  const p = partsGmt8(ms);
  return `${p.y}-${pad(p.m)}`;
}

export function monthKeyToMs(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return fromGmt8(y, m, 1);
}

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${pad(nm)}`;
}

export function fmtDate(ms: number): string {
  return dayKeyOf(ms);
}

export function fmtTime(ms: number): string {
  const p = partsGmt8(ms);
  return `${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
}

export function fmtDateTime(ms: number): string {
  return `${fmtDate(ms)} ${fmtTime(ms)}`;
}

/** Timer auto-stops after 8 hours to cap runaway sessions. */
export const AUTO_STOP_HOURS = 8;
export const AUTO_STOP_MS = AUTO_STOP_HOURS * HOUR_MS;

export function toInputDateTime(ms: number): string {
  const p = partsGmt8(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
}

export function fromInputDateTime(value: string): number | null {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (!match) return null;
  const [, y, m, d, h, mi, s] = match;
  return fromGmt8(
    Number(y),
    Number(m),
    Number(d),
    Number(h),
    Number(mi),
    Number(s ?? 0)
  );
}

export function todayKey(): string {
  return dayKeyOf(Date.now());
}

/** Data retention: keep entries from the last 2 calendar years (GMT+8). */
export const RETENTION_YEARS = 2;

export function retentionCutoffMs(now = Date.now()): number {
  const p = partsGmt8(now);
  return fromGmt8(p.y - RETENTION_YEARS, p.m, p.d);
}

export function currentWeekStartKey(): string {
  return weekStartKeyOf(todayKey());
}

export function currentMonthKey(): string {
  return monthKeyOf(Date.now());
}

export function fmtDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${pad(m)}m`;
}

/**
 * The timer's active stretches as of `now`: the finished ones plus the
 * current one, if running, ending at `now`. Empty stretches are dropped.
 */
export function runningSegments(running: Running, now: number): Segment[] {
  const all =
    running.resumedAt === null
      ? running.segments
      : [...running.segments, { start: running.resumedAt, end: now }];
  return all.filter((segment) => segment.end > segment.start);
}

/** Active (unpaused) time on a running timer at `now`, in milliseconds. */
export function runningElapsed(running: Running, now: number): number {
  return runningSegments(running, now).reduce(
    (sum, segment) => sum + segment.end - segment.start,
    0
  );
}

/** When a paused timer was paused (its last stretch's end), else null. */
export function pausedSince(running: Running): number | null {
  if (running.resumedAt !== null) return null;
  return running.segments.at(-1)?.end ?? running.startedAt;
}

/** Running-timer clock: "1:05:09" (hours not padded, never negative). */
export function fmtElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${pad(m)}:${pad(s)}`;
}

export function fmtHours(ms: number): string {
  return (ms / 3600000).toFixed(1);
}

export function dateRangeLabel(startMs: number, endExclusiveMs: number): string {
  return `${fmtDate(startMs)} – ${fmtDate(endExclusiveMs - 1)}`;
}
