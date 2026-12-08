import { describe, expect, it } from "vitest";
import {
  buildSummaryText,
  entryCountLabel,
  groupByTitle,
  groupEntries,
  rowText,
  summaryLine,
  topRows,
  unionTags,
  type SummaryRow,
} from "./summary";
import { fromGmt8 } from "./time";
import { HOUR, MIN, makeEntry } from "../test/fixtures";

const at = (h: number, mi = 0) => fromGmt8(2026, 12, 3, h, mi);

describe("groupEntries by item", () => {
  it("groups by normalized title + category and sorts by total time", () => {
    const rows = groupEntries(
      [
        makeEntry({ title: "write  docs", category: "proj", start: at(9), end: at(10) }),
        makeEntry({ title: "Write docs", category: "Proj", start: at(11), end: at(11, 30) }),
        makeEntry({ title: "Review", start: at(13), end: at(15) }),
      ],
      false
    );
    expect(rows.map((r) => [r.label, r.ms, r.count])).toEqual([
      ["No category | Review", 2 * HOUR, 1],
      ["Proj | Write docs", 90 * MIN, 2],
    ]);
  });

  it("keeps the same title in different categories apart", () => {
    const rows = groupEntries(
      [
        makeEntry({ title: "Docs", category: "A" }),
        makeEntry({ title: "Docs", category: "B" }),
      ],
      false
    );
    expect(rows).toHaveLength(2);
  });

  it("labels the group with the latest entry's spelling", () => {
    const rows = groupEntries(
      [
        makeEntry({ title: "old SPELLING", start: at(9), end: at(10) }),
        makeEntry({ title: "Old spelling", start: at(12), end: at(13) }),
      ],
      false
    );
    expect(rows[0].label).toBe("No category | Old spelling");
  });

  it("fills a blank work name with a dash and keeps the category first", () => {
    const rows = groupEntries(
      [makeEntry({ title: " ", category: "Proj" }), makeEntry({ title: "", category: " " })],
      false
    );
    expect(rows.map((r) => r.label)).toEqual(["No category | -", "Proj | -"]);
  });

  it("sorts entries inside a row by start time", () => {
    const late = makeEntry({ id: "late", start: at(15), end: at(16) });
    const early = makeEntry({ id: "early", start: at(8), end: at(9) });
    const [row] = groupEntries([late, early], false);
    expect(row.entries.map((e) => e.id)).toEqual(["early", "late"]);
  });

  it("breaks ties on equal time alphabetically", () => {
    const rows = groupEntries(
      [makeEntry({ title: "Bravo" }), makeEntry({ title: "Alpha" })],
      false
    );
    expect(rows.map((r) => r.label)).toEqual(["No category | Alpha", "No category | Bravo"]);
  });

  it("counts negative durations as zero", () => {
    const [row] = groupEntries([makeEntry({ start: at(10), end: at(9) })], false);
    expect(row.ms).toBe(0);
  });

  it("unions tags case-insensitively", () => {
    const [row] = groupEntries(
      [makeEntry({ tags: ["ops", "Bug"] }), makeEntry({ tags: ["bug", " ", "api"] })],
      false
    );
    expect(row.tags).toEqual(["api", "Bug", "ops"]);
  });
});

describe("groupEntries by category", () => {
  it("merges different titles under one category", () => {
    const rows = groupEntries(
      [
        makeEntry({ title: "Docs", category: "proj", start: at(9), end: at(10) }),
        makeEntry({ title: "Review", category: "Proj", start: at(11), end: at(12) }),
        makeEntry({ title: "Lunch" }),
      ],
      true
    );
    expect(rows.map((r) => [r.label, r.count])).toEqual([
      ["Proj", 2],
      ["No category", 1],
    ]);
  });
});

describe("groupByTitle", () => {
  it("groups by normalized title regardless of category", () => {
    const groups = groupByTitle([
      makeEntry({ title: "Docs", category: "A", start: at(9), end: at(10) }),
      makeEntry({ title: "docs", category: "B", start: at(11), end: at(13) }),
      makeEntry({ title: "Review", start: at(14), end: at(14, 30) }),
    ]);
    expect(groups.map((g) => [g.title, g.ms, g.count])).toEqual([
      ["docs", 3 * HOUR, 2],
      ["Review", 30 * MIN, 1],
    ]);
  });

  it("shows a blank work name as a dash", () => {
    expect(groupByTitle([makeEntry({ title: " " })])[0].title).toBe("-");
  });
});

describe("unionTags", () => {
  it("keeps the first spelling and sorts", () => {
    expect(
      unionTags([makeEntry({ tags: ["Zeta", "alpha"] }), makeEntry({ tags: ["ALPHA"] })])
    ).toEqual(["alpha", "Zeta"]);
  });
});

describe("topRows", () => {
  const rows: SummaryRow[] = Array.from({ length: 12 }, (_, i) => ({
    key: `k${i}`,
    label: `Row ${i}`,
    ms: (12 - i) * MIN,
    count: 1,
    tags: [`t${i}`],
    entries: [makeEntry({ id: `e${i}`, start: at(i), tags: [`t${i}`] })],
  }));

  it("returns rows untouched when within the limit", () => {
    expect(topRows(rows.slice(0, 10), 10)).toEqual(rows.slice(0, 10));
  });

  it("folds the rest into an Other row, recomputing tags from its entries", () => {
    const top = topRows(rows, 10);
    expect(top).toHaveLength(11);
    expect(top.slice(0, 10)).toEqual(rows.slice(0, 10));
    const other = top[10];
    expect(other).toMatchObject({
      key: "other",
      label: "Other",
      ms: 2 * MIN + 1 * MIN,
      count: 2,
      tags: ["t10", "t11"],
      isOther: true,
    });
    expect(other.entries.map((e) => e.id)).toEqual(["e10", "e11"]);
  });
});

describe("entryCountLabel", () => {
  it("pluralizes", () => {
    expect(entryCountLabel(0)).toBe("0 entries");
    expect(entryCountLabel(1)).toBe("1 entry");
    expect(entryCountLabel(2)).toBe("2 entries");
  });
});

describe("summaryLine", () => {
  const row: SummaryRow = {
    key: "k",
    label: "Docs",
    ms: 90 * MIN,
    count: 2,
    tags: ["x", "y"],
    entries: [],
  };

  it("numbers the line and shows duration and count", () => {
    expect(summaryLine(row, false, 0)).toBe("1. Docs  1h 30m (2 entries)");
  });

  it("adds tags when asked", () => {
    expect(summaryLine(row, true, 2)).toBe("3. Docs [x, y]  1h 30m (2 entries)");
  });

  it("rowText is the same line without the number", () => {
    expect(rowText(row, true)).toBe("Docs [x, y]  1h 30m (2 entries)");
  });

  it("separates every field of a work item with a pipe", () => {
    const item = { ...row, label: "Proj | Docs", byItem: true };
    expect(summaryLine(item, false, 0)).toBe("1. Proj | Docs | 1h 30m | 2 entries");
    expect(summaryLine(item, true, 0)).toBe("1. Proj | Docs | x, y | 1h 30m | 2 entries");
    expect(summaryLine({ ...item, tags: [] }, true, 0)).toBe("1. Proj | Docs | - | 1h 30m | 2 entries");
  });

  it("omits the tag block when there are no tags", () => {
    expect(summaryLine({ ...row, tags: [] }, true, 0)).toBe("1. Docs  1h 30m (2 entries)");
  });
});

describe("buildSummaryText", () => {
  const docs = makeEntry({
    title: "Docs",
    category: "Proj",
    start: at(9),
    end: at(10, 30),
    note: "  wrote intro ",
  });
  const review = makeEntry({ title: "Review", start: at(11), end: at(11, 45) });
  const entries = [docs, review];
  const rows = groupEntries(entries, false);

  it("reports an empty period", () => {
    expect(
      buildSummaryText({ title: "Daily", entries: [], rows: [], includeNotes: false, includeTags: false })
    ).toBe("Daily\nNo records for this period.");
  });

  it("builds the plain summary", () => {
    expect(
      buildSummaryText({ title: "Daily", entries, rows, includeNotes: false, includeTags: false })
    ).toBe(
      [
        "Daily",
        "Total: 2h 15m (2 entries)",
        "",
        "1. Proj | Docs | 1h 30m | 1 entry",
        "2. No category | Review | 45m | 1 entry",
      ].join("\n")
    );
  });

  it("appends notes in time order when includeNotes is on", () => {
    expect(
      buildSummaryText({ title: "Daily", entries, rows, includeNotes: true, includeTags: false })
    ).toBe(
      [
        "Daily",
        "Total: 2h 15m (2 entries)",
        "",
        "1. Proj | Docs | 1h 30m | 1 entry",
        "2. No category | Review | 45m | 1 entry",
        "",
        "Notes:",
        "2026-12-03 09:00:00–10:30:00 | Proj | Docs | wrote intro",
      ].join("\n")
    );
  });

  it("keeps merged rows as they were and dashes a blank name in notes", () => {
    const call = makeEntry({ title: "", category: "Proj", start: at(9), end: at(10), note: "call" });
    expect(
      buildSummaryText({
        title: "Daily",
        entries: [call],
        rows: groupEntries([call], true),
        includeNotes: true,
        includeTags: false,
      }).split("\n").slice(3)
    ).toEqual(["1. Proj  1h 00m (1 entry)", "", "Notes:", "2026-12-03 09:00:00–10:00:00 | Proj | - | call"]);
  });

  it("omits the Notes block when no entry has a note", () => {
    const text = buildSummaryText({
      title: "Daily",
      entries: [review],
      rows: groupEntries([review], false),
      includeNotes: true,
      includeTags: false,
    });
    expect(text).not.toContain("Notes:");
  });

  it("caps rows at the limit unless notes are included", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      makeEntry({ title: `Task ${i}`, start: at(i), end: at(i) + (12 - i) * MIN })
    );
    const manyRows = groupEntries(many, false);
    const base = { title: "T", entries: many, rows: manyRows, includeTags: false };

    const capped = buildSummaryText({ ...base, includeNotes: false }).split("\n");
    expect(capped.filter((l) => /^\d+\. /.test(l))).toHaveLength(11);
    expect(capped.at(-1)).toBe("11. Other | - | 3m | 2 entries");

    const full = buildSummaryText({ ...base, includeNotes: true }).split("\n");
    expect(full.filter((l) => /^\d+\. /.test(l))).toHaveLength(12);
  });
});
