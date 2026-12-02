import { afterEach, describe, expect, it, vi } from "vitest";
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
  fmtDateTime,
  fmtDuration,
  fmtElapsed,
  fmtHours,
  fmtTime,
  fromGmt8,
  fromInputDateTime,
  monthKeyOf,
  monthKeyToMs,
  partsGmt8,
  retentionCutoffMs,
  toInputDateTime,
  todayKey,
  weekStartKeyOf,
} from "./time";

afterEach(() => {
  vi.useRealTimers();
});

describe("GMT+8 conversion", () => {
  it("fromGmt8 is UTC minus 8 hours", () => {
    expect(fromGmt8(2026, 1, 2)).toBe(Date.UTC(2026, 0, 1, 16));
    expect(fromGmt8(2026, 1, 2, 9, 5, 7)).toBe(Date.UTC(2026, 0, 2, 1, 5, 7));
  });

  it("partsGmt8 reads wall-clock parts in GMT+8", () => {
    expect(partsGmt8(Date.UTC(2026, 0, 1, 16))).toEqual({
      y: 2026,
      m: 1,
      d: 2,
      h: 0,
      mi: 0,
      s: 0,
      dow: 5, // Friday
    });
  });

  it("round-trips through partsGmt8", () => {
    const ms = fromGmt8(2024, 2, 29, 23, 59, 59);
    const p = partsGmt8(ms);
    expect(fromGmt8(p.y, p.m, p.d, p.h, p.mi, p.s)).toBe(ms);
  });
});

describe("day keys", () => {
  it("dayKeyOf splits days at GMT+8 midnight, not UTC midnight", () => {
    expect(dayKeyOf(Date.UTC(2025, 11, 31, 15, 59, 59))).toBe("2025-12-31");
    expect(dayKeyOf(Date.UTC(2025, 11, 31, 16, 0, 0))).toBe("2026-01-01");
  });

  it("dayKeyToMs returns GMT+8 midnight", () => {
    expect(dayKeyToMs("2026-12-03")).toBe(fromGmt8(2026, 12, 3));
    expect(dayKeyOf(dayKeyToMs("2026-12-03"))).toBe("2026-12-03");
  });

  it("addDays crosses month, year and leap-day boundaries", () => {
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2024-02-28", 2)).toBe("2024-03-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-12-03", 0)).toBe("2026-12-03");
  });

  it("weekStartKeyOf returns the Monday of the week", () => {
    expect(weekStartKeyOf("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStartKeyOf("2026-12-03")).toBe("2026-11-30"); // Thursday
    expect(weekStartKeyOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekStartKeyOf("2026-01-01")).toBe("2025-12-29"); // across year
  });
});

describe("month keys", () => {
  it("monthKeyOf uses GMT+8", () => {
    expect(monthKeyOf(Date.UTC(2026, 10, 30, 16))).toBe("2026-12");
    expect(monthKeyOf(Date.UTC(2026, 10, 30, 15, 59))).toBe("2026-11");
  });

  it("monthKeyToMs returns the first day at GMT+8 midnight", () => {
    expect(monthKeyToMs("2026-03")).toBe(fromGmt8(2026, 3, 1));
  });

  it("addMonths wraps years in both directions", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-03", -14)).toBe("2025-01");
    expect(addMonths("2026-03", 0)).toBe("2026-03");
  });
});

describe("formatting", () => {
  const ms = fromGmt8(2026, 1, 2, 9, 5, 7);

  it("formats date, time and date-time", () => {
    expect(fmtDate(ms)).toBe("2026-01-02");
    expect(fmtTime(ms)).toBe("09:05:07");
    expect(fmtDateTime(ms)).toBe("2026-01-02 09:05:07");
  });

  it("fmtDuration rounds to minutes and switches to hours at 60m", () => {
    expect(fmtDuration(0)).toBe("0m");
    expect(fmtDuration(29_999)).toBe("0m");
    expect(fmtDuration(30_000)).toBe("1m");
    expect(fmtDuration(59 * 60_000)).toBe("59m");
    expect(fmtDuration(59.5 * 60_000)).toBe("1h 00m");
    expect(fmtDuration(125 * 60_000)).toBe("2h 05m");
    expect(fmtDuration(25 * 60 * 60_000)).toBe("25h 00m");
  });

  it("fmtDuration clamps negatives to 0m", () => {
    expect(fmtDuration(-5 * 60_000)).toBe("0m");
  });

  it("fmtElapsed shows h:mm:ss, flooring to whole seconds", () => {
    expect(fmtElapsed(0)).toBe("0:00:00");
    expect(fmtElapsed(999)).toBe("0:00:00");
    expect(fmtElapsed((1 * 3600 + 5 * 60 + 9) * 1000)).toBe("1:05:09");
    expect(fmtElapsed(12 * 3600 * 1000)).toBe("12:00:00");
    expect(fmtElapsed(-5000)).toBe("0:00:00");
  });

  it("fmtHours shows one decimal", () => {
    expect(fmtHours(90 * 60_000)).toBe("1.5");
    expect(fmtHours(0)).toBe("0.0");
  });

  it("dateRangeLabel treats the end as exclusive", () => {
    expect(dateRangeLabel(fromGmt8(2026, 11, 30), fromGmt8(2026, 12, 7))).toBe(
      "2026-11-30 – 2026-12-06"
    );
  });
});

describe("datetime-local input", () => {
  it("toInputDateTime formats GMT+8 with seconds", () => {
    expect(toInputDateTime(fromGmt8(2026, 1, 2, 9, 5, 7))).toBe("2026-01-02T09:05:07");
  });

  it("fromInputDateTime round-trips", () => {
    const ms = fromGmt8(2026, 12, 3, 23, 59, 1);
    expect(fromInputDateTime(toInputDateTime(ms))).toBe(ms);
  });

  it("fromInputDateTime accepts values without seconds", () => {
    expect(fromInputDateTime("2026-01-02T09:05")).toBe(fromGmt8(2026, 1, 2, 9, 5, 0));
  });

  it("fromInputDateTime rejects other formats", () => {
    expect(fromInputDateTime("")).toBeNull();
    expect(fromInputDateTime("2026-01-02 09:05")).toBeNull();
    expect(fromInputDateTime("2026-1-2T09:05")).toBeNull();
    expect(fromInputDateTime("not a date")).toBeNull();
  });
});

describe("clock-dependent helpers", () => {
  it("todayKey / current week / current month follow GMT+8", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:59 Thursday in Taipei is still 15:59 UTC the same day
    vi.setSystemTime(fromGmt8(2026, 12, 3, 23, 59));
    expect(todayKey()).toBe("2026-12-03");
    expect(currentWeekStartKey()).toBe("2026-11-30");
    expect(currentMonthKey()).toBe("2026-12");

    // 00:30 Friday in Taipei is still Thursday in UTC
    vi.setSystemTime(fromGmt8(2026, 12, 4, 0, 30));
    expect(todayKey()).toBe("2026-12-04");
  });
});

describe("retentionCutoffMs", () => {
  it("is the same calendar day two years earlier, at GMT+8 midnight", () => {
    expect(retentionCutoffMs(fromGmt8(2026, 12, 3, 10))).toBe(fromGmt8(2024, 12, 3));
  });

  it("rolls 29 Feb forward to 1 Mar when the target year is not a leap year", () => {
    expect(dayKeyOf(retentionCutoffMs(fromGmt8(2028, 2, 29, 10)))).toBe("2026-03-01");
  });

  it("covers roughly two years", () => {
    const now = fromGmt8(2026, 12, 3, 10);
    const days = (now - retentionCutoffMs(now)) / DAY_MS;
    expect(days).toBeGreaterThan(730);
    expect(days).toBeLessThan(732);
  });
});

describe("invariants over every day from 2023 to 2028", () => {
  const days: string[] = [];
  for (let key = "2023-01-01"; key <= "2028-12-31"; key = addDays(key, 1)) days.push(key);

  it("walks 2192 consecutive days, including two leap days", () => {
    expect(days).toHaveLength(2192);
    expect(days).toContain("2024-02-29");
    expect(days).toContain("2028-02-29");
    expect(days).not.toContain("2023-02-29");
  });

  it("every day is exactly 24 hours long and round-trips through its key", () => {
    for (const key of days) {
      const start = dayKeyToMs(key);
      expect(dayKeyOf(start)).toBe(key);
      expect(dayKeyOf(start - 1)).toBe(addDays(key, -1));
      expect(dayKeyToMs(addDays(key, 1)) - start).toBe(DAY_MS);
    }
  });

  it("every week starts on a Monday no more than 6 days earlier", () => {
    for (const key of days) {
      const monday = weekStartKeyOf(key);
      expect(partsGmt8(dayKeyToMs(monday)).dow).toBe(1);
      const back = (dayKeyToMs(key) - dayKeyToMs(monday)) / DAY_MS;
      expect(back).toBeGreaterThanOrEqual(0);
      expect(back).toBeLessThanOrEqual(6);
    }
  });

  it("month keys agree with day keys, and addMonths steps one month", () => {
    for (const key of days) {
      const month = key.slice(0, 7);
      expect(monthKeyOf(dayKeyToMs(key))).toBe(month);
      expect(monthKeyToMs(month)).toBeLessThanOrEqual(dayKeyToMs(key));
      expect(monthKeyToMs(addMonths(month, 1))).toBeGreaterThan(dayKeyToMs(key));
    }
  });

  it("datetime-local values round-trip at every second boundary of a day", () => {
    for (const key of days.filter((_, i) => i % 97 === 0)) {
      for (const offset of [0, 1000, 12 * 3600e3, DAY_MS - 1000]) {
        const ms = dayKeyToMs(key) + offset;
        expect(fromInputDateTime(toInputDateTime(ms))).toBe(ms);
      }
    }
  });
});
