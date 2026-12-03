import { describe, expect, it } from "vitest";
import {
  buildCategoryHistory,
  buildCategoryOptions,
  buildTagPool,
  buildTitleHistory,
  filterSuggestions,
  type TitleSuggestion,
} from "./suggestions";
import { DAY_MS, fromGmt8 } from "./time";
import { makeEntry } from "../test/fixtures";

const now = fromGmt8(2026, 12, 3, 12);
const daysAgo = (n: number) => now - n * DAY_MS;

describe("buildTitleHistory", () => {
  it("counts uses per normalized title and ignores deleted or blank entries", () => {
    const history = buildTitleHistory(
      [
        makeEntry({ title: "Docs", start: daysAgo(3) }),
        makeEntry({ title: " docs ", start: daysAgo(2) }),
        makeEntry({ title: "Docs", start: daysAgo(1), deleted: true }),
        makeEntry({ title: "   ", start: daysAgo(1) }),
      ],
      now
    );
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ title: "docs", count: 2, recentCount: 2 });
  });

  it("takes title and category from the most recent use", () => {
    const [item] = buildTitleHistory(
      [
        makeEntry({ title: "docs", category: "New", start: daysAgo(1) }),
        makeEntry({ title: "DOCS", category: "Old", start: daysAgo(5) }),
      ],
      now
    );
    expect(item).toMatchObject({ title: "docs", lastCategory: "New", lastUsedAt: daysAgo(1) });
  });

  it("uses an empty category when the latest use has none", () => {
    const [item] = buildTitleHistory([makeEntry({ title: "Docs", start: daysAgo(1) })], now);
    expect(item.lastCategory).toBe("");
  });

  it("ranks recent use above total use", () => {
    const history = buildTitleHistory(
      [
        makeEntry({ title: "Old favourite", start: daysAgo(60) }),
        makeEntry({ title: "Old favourite", start: daysAgo(61) }),
        makeEntry({ title: "Old favourite", start: daysAgo(62) }),
        makeEntry({ title: "New thing", start: daysAgo(1) }),
      ],
      now
    );
    expect(history.map((h) => [h.title, h.count, h.recentCount])).toEqual([
      ["New thing", 1, 1],
      ["Old favourite", 3, 0],
    ]);
  });

  it("falls back to total count, then last use", () => {
    const history = buildTitleHistory(
      [
        makeEntry({ title: "A", start: daysAgo(40) }),
        makeEntry({ title: "B", start: daysAgo(41) }),
        makeEntry({ title: "B", start: daysAgo(42) }),
        makeEntry({ title: "C", start: daysAgo(35) }),
      ],
      now
    );
    expect(history.map((h) => h.title)).toEqual(["B", "C", "A"]);
  });
});

describe("filterSuggestions", () => {
  const item = (title: string, recentCount = 0): TitleSuggestion => ({
    title,
    count: recentCount,
    recentCount,
    lastCategory: "",
    lastUsedAt: 0,
  });
  const history = [
    item("Code review", 5),
    item("Review", 1),
    item("Review notes", 3),
    item("Lunch", 9),
  ];

  it("returns the top of the history for an empty query", () => {
    expect(filterSuggestions(history, "  ", 2)).toEqual(history.slice(0, 2));
  });

  it("orders exact, then prefix, then substring matches", () => {
    expect(filterSuggestions(history, "review").map((s) => s.title)).toEqual([
      "Review",
      "Review notes",
      "Code review",
    ]);
  });

  it("drops non-matching titles and respects the limit", () => {
    expect(filterSuggestions(history, "REV", 1).map((s) => s.title)).toEqual(["Review notes"]);
    expect(filterSuggestions(history, "xyz")).toEqual([]);
  });
});

describe("buildCategoryHistory", () => {
  it("ranks categories by most recent use, then count, then name", () => {
    const history = buildCategoryHistory([
      makeEntry({ category: "Old", start: daysAgo(5) }),
      makeEntry({ category: "Old", start: daysAgo(6) }),
      makeEntry({ category: "Old", start: daysAgo(7) }),
      makeEntry({ category: "Recent", start: daysAgo(1) }),
      makeEntry({ category: "  ", start: daysAgo(2) }),
      makeEntry({ category: "Deleted", start: daysAgo(0), deleted: true }),
    ]);
    expect(history.map((item) => [item.category, item.count])).toEqual([
      ["Recent", 1],
      ["Old", 3],
    ]);
  });

  it("keeps the newest spelling of a category", () => {
    const history = buildCategoryHistory([
      makeEntry({ category: "Client a", start: daysAgo(1) }),
      makeEntry({ category: "CLIENT A", start: daysAgo(4) }),
    ]);
    expect(history).toEqual([
      { category: "Client a", count: 2, lastUsedAt: daysAgo(1) },
    ]);
  });
});

describe("buildCategoryOptions", () => {
  it("puts recently used categories above configured ones", () => {
    const entries = [
      makeEntry({ category: "Client A", start: daysAgo(1) }),
      makeEntry({ category: "Internal", start: daysAgo(2) }),
      makeEntry({ category: "Old project", start: daysAgo(10) }),
    ];
    expect(buildCategoryOptions(entries, ["Archive", "Client A"])).toEqual([
      "Client A",
      "Internal",
      "Old project",
      "Archive",
    ]);
  });

  it("falls back to the configured category name when there is nothing else", () => {
    expect(buildCategoryOptions([], [], "Project")).toEqual(["Project"]);
    expect(buildCategoryOptions([], ["Archive"])).toEqual(["Archive"]);
  });
});

describe("buildTagPool", () => {
  it("counts tags case-insensitively, keeps first spelling, skips deleted", () => {
    expect(
      buildTagPool([
        makeEntry({ tags: ["Bug", "api"] }),
        makeEntry({ tags: [" bug ", ""] }),
        makeEntry({ tags: ["ops"] }),
        makeEntry({ tags: ["ops", "ops"], deleted: true }),
      ])
    ).toEqual([
      { tag: "Bug", count: 2 },
      { tag: "api", count: 1 },
      { tag: "ops", count: 1 },
    ]);
  });
});
