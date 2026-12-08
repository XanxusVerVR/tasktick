import { describe, expect, it } from "vitest";
import {
  buildCategoryHistory,
  buildCategoryOptions,
  buildDetailProfile,
  buildTagPool,
  buildContinueOptions,
  buildTitleHistory,
  filterSuggestions,
  type TitleSuggestion,
} from "./suggestions";
import { DAY_MS, dayKeyOf, fromGmt8 } from "./time";
import { makeEntry } from "../test/fixtures";
import type { WorkEntry } from "../types";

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
      makeEntry({ category: "Consulting", start: daysAgo(1) }),
      makeEntry({ category: "CONSULTING", start: daysAgo(4) }),
    ]);
    expect(history).toEqual([
      { category: "Consulting", count: 2, lastUsedAt: daysAgo(1) },
    ]);
  });
});

describe("buildCategoryOptions", () => {
  it("puts recently used categories above configured ones", () => {
    const entries = [
      makeEntry({ category: "Consulting", start: daysAgo(1) }),
      makeEntry({ category: "Internal", start: daysAgo(2) }),
      makeEntry({ category: "Old project", start: daysAgo(10) }),
    ];
    expect(buildCategoryOptions(entries, ["Archive", "Consulting"])).toEqual([
      "Consulting",
      "Internal",
      "Old project",
      "Archive",
    ]);
  });

  it("is empty when nothing is configured or used yet", () => {
    expect(buildCategoryOptions([], [])).toEqual([]);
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

describe("buildDetailProfile", () => {
  const dev = (n: number, details: WorkEntry["details"], extra: Partial<WorkEntry> = {}) =>
    makeEntry({ category: "Dev", start: daysAgo(n), details, ...extra });

  it("shows the fields used in the category's recent entries, in field order", () => {
    const profile = buildDetailProfile(
      [
        dev(1, { app: ["Admin"] }),
        dev(2, { environment: ["Test"], app: ["App A"] }),
        makeEntry({ category: "Meeting", start: daysAgo(1), details: { client: ["Acme"] } }),
      ],
      "dev"
    );
    expect(profile.shown).toEqual(["environment", "app"]);
  });

  it("only looks at the newest entries of the category", () => {
    const entries = [
      ...Array.from({ length: 3 }, (_, i) => dev(i + 1, { app: ["Admin"] })),
      dev(10, { location: ["Office"] }),
    ];
    expect(buildDetailProfile(entries, "Dev", 3).shown).toEqual(["app"]);
    expect(buildDetailProfile(entries, "Dev", 4).shown).toEqual(["location", "app"]);
  });

  it("fills in the newest entry's details, skipping deleted entries", () => {
    const profile = buildDetailProfile(
      [
        dev(0, { app: ["Gone"] }, { deleted: true }),
        dev(3, { app: ["Old"] }),
        dev(1, { app: ["Admin"], people: ["Amy", "Bob"] }),
      ],
      "Dev"
    );
    expect(profile.last).toEqual({ app: ["Admin"], people: ["Amy", "Bob"] });
    expect(profile.shown).toEqual(["people", "app"]);
  });

  it("orders options by use in the category, then by use anywhere", () => {
    const profile = buildDetailProfile(
      [
        dev(1, { client: ["Beta"] }),
        dev(2, { client: ["Beta", "Acme"] }),
        makeEntry({ category: "Meeting", start: daysAgo(1), details: { client: ["Zeta", "Zeta"] } }),
        makeEntry({ category: "Meeting", start: daysAgo(2), details: { client: ["Zeta", "acme"] } }),
      ],
      "Dev"
    );
    expect(profile.options.client).toEqual(["Beta", "Acme", "Zeta"]);
    expect(profile.options.location).toEqual([]);
  });

  it("caps each field's options", () => {
    const entries = Array.from({ length: 15 }, (_, i) => dev(i, { people: [`P${i}`] }));
    expect(buildDetailProfile(entries, "Dev", 20, 12).options.people).toHaveLength(12);
  });

  it("with no category or no history, shows nothing and fills nothing", () => {
    const entries = [makeEntry({ category: "Meeting", details: { client: ["Acme"] } })];
    for (const category of ["", "New"]) {
      const profile = buildDetailProfile(entries, category);
      expect(profile.shown).toEqual([]);
      expect(profile.last).toEqual({});
      expect(profile.options.client).toEqual(["Acme"]);
    }
  });
});

describe("buildContinueOptions", () => {
  const day = dayKeyOf(fromGmt8(2026, 12, 3, 9));
  const at = (h: number, mi = 0) => fromGmt8(2026, 12, 3, h, mi);

  it("keeps the latest entry per work name and category, newest first", () => {
    const latest = makeEntry({ id: "late", title: "Deck", category: "Consulting", start: at(11) });
    const options = buildContinueOptions(
      [
        makeEntry({ id: "early", title: "Deck", category: "Consulting", start: at(9) }),
        latest,
        makeEntry({ id: "mid", title: " deck ", category: "consulting", start: at(10) }),
        makeEntry({ id: "other", title: "Deck", category: "Internal", start: at(8) }),
        makeEntry({ id: "blank", title: "", category: "Research", start: at(12) }),
      ],
      day
    );
    expect(options.map((e) => e.id)).toEqual(["blank", "late", "other"]);
  });

  it("skips deleted, category-less and other-day entries", () => {
    const options = buildContinueOptions(
      [
        makeEntry({ title: "Gone", category: "A", start: at(9), deleted: true }),
        makeEntry({ title: "Legacy", start: at(9) }),
        makeEntry({ title: "Blank", category: "  ", start: at(9) }),
        makeEntry({ title: "Late night", category: "A", start: fromGmt8(2026, 12, 2, 23, 30) }),
      ],
      day
    );
    expect(options).toEqual([]);
  });

  it("is empty with no entries", () => {
    expect(buildContinueOptions([], day)).toEqual([]);
  });
});
