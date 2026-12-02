import {
  addDays,
  addMonths,
  currentMonthKey,
  currentWeekStartKey,
  DAY_MS,
  dateRangeLabel,
  dayKeyOf,
  dayKeyToMs,
  fmtDate,
  monthKeyToMs,
  todayKey,
  weekStartKeyOf,
} from "./time";
import type { PeriodCursor, PeriodType } from "../types";

export type PeriodRange = {
  start: number;
  end: number;
  /** short name for the period kind: "Daily", "Weekly", "Monthly", "90-day" */
  name: string;
  title: string;
  rangeLabel: string;
  isCurrent: boolean;
};

export function defaultCursors(): PeriodCursor {
  return {
    day: todayKey(),
    week: currentWeekStartKey(),
    month: currentMonthKey(),
    d90: todayKey(),
  };
}

export function periodRange(type: PeriodType, cursor: PeriodCursor): PeriodRange {
  if (type === "day") {
    const start = dayKeyToMs(cursor.day);
    return {
      start,
      end: start + DAY_MS,
      name: "Daily",
      title: `Daily summary (${cursor.day})`,
      rangeLabel: cursor.day,
      isCurrent: cursor.day === todayKey(),
    };
  }
  if (type === "week") {
    const start = dayKeyToMs(cursor.week);
    const end = start + 7 * DAY_MS;
    return {
      start,
      end,
      name: "Weekly",
      title: `Weekly summary (${dateRangeLabel(start, end)})`,
      rangeLabel: dateRangeLabel(start, end),
      isCurrent: cursor.week === currentWeekStartKey(),
    };
  }
  if (type === "month") {
    const start = monthKeyToMs(cursor.month);
    const end = monthKeyToMs(addMonths(cursor.month, 1));
    return {
      start,
      end,
      name: "Monthly",
      title: `Monthly summary (${cursor.month})`,
      rangeLabel: cursor.month,
      isCurrent: cursor.month === currentMonthKey(),
    };
  }
  const start = dayKeyToMs(addDays(cursor.d90, -89));
  const end = dayKeyToMs(cursor.d90) + DAY_MS;
  return {
    start,
    end,
    name: "90-day",
    title: `90-day summary (${dateRangeLabel(start, end)})`,
    rangeLabel: `${fmtDate(start)} – ${cursor.d90}`,
    isCurrent: cursor.d90 === todayKey(),
  };
}

export function navigateCursor(
  type: PeriodType,
  cursor: PeriodCursor,
  direction: 1 | -1
): PeriodCursor {
  const next = { ...cursor };
  if (type === "day") next.day = addDays(cursor.day, direction);
  if (type === "week") next.week = addDays(cursor.week, 7 * direction);
  if (type === "month") next.month = addMonths(cursor.month, direction);
  if (type === "d90") next.d90 = addDays(cursor.d90, 90 * direction);
  return next;
}

export type QuickOption = { label: string; cursor: PeriodCursor };

export function quickOptions(type: PeriodType): QuickOption[] {
  const today = todayKey();
  const week = currentWeekStartKey();
  const month = currentMonthKey();
  const base = defaultCursors();
  if (type === "day") {
    return [
      { label: "Yesterday", cursor: { ...base, day: addDays(today, -1) } },
      { label: "Today", cursor: { ...base, day: today } },
    ];
  }
  if (type === "week") {
    return [
      { label: "Last week", cursor: { ...base, week: addDays(week, -7) } },
      { label: "This week", cursor: { ...base, week } },
    ];
  }
  if (type === "month") {
    return [
      { label: "Last month", cursor: { ...base, month: addMonths(month, -1) } },
      { label: "This month", cursor: { ...base, month } },
    ];
  }
  return [
    { label: "Previous 90 days", cursor: { ...base, d90: addDays(today, -90) } },
    { label: "Last 90 days", cursor: { ...base, d90: today } },
  ];
}

export type Bucket = {
  key: string;
  label: string;
  start: number;
  end: number;
};

export function dayBuckets(start: number, end: number): Bucket[] {
  const buckets: Bucket[] = [];
  let cursor = dayKeyOf(start);
  while (dayKeyToMs(cursor) < end) {
    const startMs = dayKeyToMs(cursor);
    buckets.push({
      key: cursor,
      label: cursor.slice(5),
      start: startMs,
      end: startMs + DAY_MS,
    });
    cursor = addDays(cursor, 1);
  }
  return buckets;
}

export function weekBuckets(start: number, end: number): Bucket[] {
  const buckets: Bucket[] = [];
  let cursor = weekStartKeyOf(dayKeyOf(start));
  while (dayKeyToMs(cursor) < end) {
    const startMs = dayKeyToMs(cursor);
    buckets.push({
      key: cursor,
      label: cursor.slice(5),
      start: startMs,
      end: startMs + 7 * DAY_MS,
    });
    cursor = addDays(cursor, 7);
  }
  return buckets;
}
