import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dayBuckets,
  defaultCursors,
  navigateCursor,
  periodRange,
  quickOptions,
  weekBuckets,
} from "./period";
import { DAY_MS, dayKeyOf, fromGmt8 } from "./time";

// "Now" is Thursday 2026-12-03 12:00 in Taipei.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(fromGmt8(2026, 12, 3, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("defaultCursors", () => {
  it("points every period at the current one", () => {
    expect(defaultCursors()).toEqual({
      day: "2026-12-03",
      week: "2026-11-30",
      month: "2026-12",
      d90: "2026-12-03",
    });
  });
});

describe("periodRange", () => {
  it("day", () => {
    const range = periodRange("day", defaultCursors());
    expect(range).toEqual({
      start: fromGmt8(2026, 12, 3),
      end: fromGmt8(2026, 12, 4),
      name: "Daily",
      title: "Daily summary (2026-12-03)",
      rangeLabel: "2026-12-03",
      isCurrent: true,
    });
  });

  it("week runs Monday to Sunday", () => {
    const range = periodRange("week", defaultCursors());
    expect(range.start).toBe(fromGmt8(2026, 11, 30));
    expect(range.end).toBe(fromGmt8(2026, 12, 7));
    expect(range.title).toBe("Weekly summary (2026-11-30 – 2026-12-06)");
    expect(range.rangeLabel).toBe("2026-11-30 – 2026-12-06");
    expect(range.isCurrent).toBe(true);
  });

  it("month handles short months", () => {
    const range = periodRange("month", { ...defaultCursors(), month: "2026-02" });
    expect(range.start).toBe(fromGmt8(2026, 2, 1));
    expect(range.end).toBe(fromGmt8(2026, 3, 1));
    expect(range.title).toBe("Monthly summary (2026-02)");
    expect(range.rangeLabel).toBe("2026-02");
    expect(range.isCurrent).toBe(false);
  });

  it("d90 covers 90 days ending on the cursor day (inclusive)", () => {
    const range = periodRange("d90", defaultCursors());
    expect((range.end - range.start) / DAY_MS).toBe(90);
    expect(dayKeyOf(range.start)).toBe("2026-09-05");
    expect(range.end).toBe(fromGmt8(2026, 12, 4));
    expect(range.title).toBe("90-day summary (2026-09-05 – 2026-12-03)");
    expect(range.rangeLabel).toBe("2026-09-05 – 2026-12-03");
    expect(range.isCurrent).toBe(true);
  });

  it("names each period kind", () => {
    const names = (["day", "week", "month", "d90"] as const).map(
      (type) => periodRange(type, defaultCursors()).name
    );
    expect(names).toEqual(["Daily", "Weekly", "Monthly", "90-day"]);
  });

  it("isCurrent is false for past periods", () => {
    const past = { day: "2026-12-02", week: "2026-11-23", month: "2026-11", d90: "2026-09-04" };
    expect(periodRange("day", past).isCurrent).toBe(false);
    expect(periodRange("week", past).isCurrent).toBe(false);
    expect(periodRange("month", past).isCurrent).toBe(false);
    expect(periodRange("d90", past).isCurrent).toBe(false);
  });
});

describe("navigateCursor", () => {
  const base = defaultCursors;

  it("moves only the active period's cursor", () => {
    expect(navigateCursor("day", base(), -1)).toEqual({ ...base(), day: "2026-12-02" });
    expect(navigateCursor("week", base(), 1)).toEqual({ ...base(), week: "2026-12-07" });
    expect(navigateCursor("month", base(), -1)).toEqual({ ...base(), month: "2026-11" });
    expect(navigateCursor("d90", base(), -1)).toEqual({ ...base(), d90: "2026-09-04" });
  });

  it("does not mutate the input", () => {
    const cursor = base();
    navigateCursor("day", cursor, 1);
    expect(cursor).toEqual(base());
  });

  it("consecutive d90 windows do not overlap or leave gaps", () => {
    const current = periodRange("d90", base());
    const previous = periodRange("d90", navigateCursor("d90", base(), -1));
    expect(previous.end).toBe(current.start);
  });
});

describe("quickOptions", () => {
  const pick = (type: Parameters<typeof quickOptions>[0]) =>
    quickOptions(type).map((option) => [option.label, option.cursor[type]]);

  it("offers previous and current for each period", () => {
    expect(pick("day")).toEqual([
      ["Yesterday", "2026-12-02"],
      ["Today", "2026-12-03"],
    ]);
    expect(pick("week")).toEqual([
      ["Last week", "2026-11-23"],
      ["This week", "2026-11-30"],
    ]);
    expect(pick("month")).toEqual([
      ["Last month", "2026-11"],
      ["This month", "2026-12"],
    ]);
    expect(pick("d90")).toEqual([
      ["Previous 90 days", "2026-09-04"],
      ["Last 90 days", "2026-12-03"],
    ]);
  });
});

describe("buckets", () => {
  it("dayBuckets returns one bucket per day of the range", () => {
    const range = periodRange("week", defaultCursors());
    const buckets = dayBuckets(range.start, range.end);
    expect(buckets.map((b) => b.key)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(buckets[0]).toEqual({
      key: "2026-11-30",
      label: "11-30",
      start: fromGmt8(2026, 11, 30),
      end: fromGmt8(2026, 12, 1),
    });
  });

  it("dayBuckets starts at the day containing a mid-day start", () => {
    const buckets = dayBuckets(fromGmt8(2026, 12, 3, 15), fromGmt8(2026, 12, 5));
    expect(buckets.map((b) => b.key)).toEqual(["2026-12-03", "2026-12-04"]);
  });

  it("weekBuckets aligns to Mondays and covers the whole range", () => {
    const range = periodRange("d90", defaultCursors());
    const buckets = weekBuckets(range.start, range.end);
    expect(buckets).toHaveLength(14);
    expect(buckets[0].key).toBe("2026-08-31");
    expect(buckets.at(-1)?.key).toBe("2026-11-30");
    for (const bucket of buckets) {
      expect(bucket.end - bucket.start).toBe(7 * DAY_MS);
    }
    expect(buckets[0].start).toBeLessThanOrEqual(range.start);
    expect(buckets.at(-1)!.end).toBeGreaterThanOrEqual(range.end);
  });
});
