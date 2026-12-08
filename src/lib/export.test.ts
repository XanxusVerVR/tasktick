import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseJSONBackup, toCSV, toJSON } from "./export";
import { fromGmt8 } from "./time";
import { HOUR, makeEntry } from "../test/fixtures";

const NOW = fromGmt8(2026, 12, 3, 12);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

const full = makeEntry({
  id: "a1",
  title: "Docs",
  category: "Proj",
  tags: ["x", "y"],
  start: fromGmt8(2026, 12, 3, 9),
  end: fromGmt8(2026, 12, 3, 10, 30),
  note: "first line",
});
const bare = makeEntry({
  id: "b2",
  title: "Review",
  start: fromGmt8(2026, 12, 2, 14),
  end: fromGmt8(2026, 12, 2, 15),
  deleted: true,
});

describe("toJSON", () => {
  it("writes GMT+8 date-times and explicit nulls", () => {
    expect(JSON.parse(toJSON([full, bare]))).toEqual({
      exportedAt: "2026-12-03 12:00:00",
      entries: [
        {
          id: "a1",
          title: "Docs",
          category: "Proj",
          tags: ["x", "y"],
          start: "2026-12-03 09:00:00",
          end: "2026-12-03 10:30:00",
          note: "first line",
          deleted: false,
        },
        {
          id: "b2",
          title: "Review",
          category: null,
          tags: [],
          start: "2026-12-02 14:00:00",
          end: "2026-12-02 15:00:00",
          note: null,
          deleted: true,
        },
      ],
    });
  });
});

describe("toCSV", () => {
  it("writes a header and one row per entry", () => {
    expect(toCSV([full, bare]).split("\n")).toEqual([
      "id,title,category,tags,start,end,note,deleted",
      "a1,Docs,Proj,x;y,2026-12-03 09:00:00,2026-12-03 10:30:00,first line,false",
      "b2,Review,,,2026-12-02 14:00:00,2026-12-02 15:00:00,,true",
    ]);
  });

  it("quotes cells containing commas, quotes or newlines", () => {
    const csv = toCSV([makeEntry({ id: "c", title: 'a,"b"', note: "line1\nline2", start: full.start, end: full.end })]);
    expect(csv).toContain('c,"a,""b""",');
    expect(csv).toContain(',"line1\nline2",false');
  });

  it("writes only the header for no entries", () => {
    expect(toCSV([])).toBe("id,title,category,tags,start,end,note,deleted");
  });
});

describe("parseJSONBackup", () => {
  it("round-trips an export", () => {
    const parsed = parseJSONBackup(toJSON([full, bare]));
    expect(parsed).toEqual([
      {
        id: "a1",
        title: "Docs",
        category: "Proj",
        tags: ["x", "y"],
        start: full.start,
        end: full.end,
        note: "first line",
        deleted: false,
        updatedAt: NOW,
        pending: true,
      },
      {
        id: "b2",
        title: "Review",
        category: undefined,
        tags: [],
        start: bare.start,
        end: bare.end,
        note: undefined,
        deleted: true,
        updatedAt: NOW,
        pending: true,
      },
    ]);
  });

  it("accepts a bare array, epoch numbers and the T separator", () => {
    const [byNumber, byInput] = parseJSONBackup(
      JSON.stringify([
        { id: "n", title: "N", start: full.start, end: full.end },
        { id: "t", title: "T", start: "2026-12-03T09:00", end: "2026-12-03T10:00:00" },
      ])
    );
    expect([byNumber.start, byNumber.end]).toEqual([full.start, full.end]);
    expect([byInput.start, byInput.end]).toEqual([
      fromGmt8(2026, 12, 3, 9),
      fromGmt8(2026, 12, 3, 10),
    ]);
  });

  it("trims text, drops blank category/note and non-string tags", () => {
    const [entry] = parseJSONBackup(
      JSON.stringify([
        {
          id: "x",
          title: "  Docs  ",
          category: "   ",
          note: "  hi ",
          tags: ["ok", 3, null],
          start: full.start,
          end: full.end,
        },
      ])
    );
    expect(entry).toMatchObject({ title: "Docs", category: undefined, note: "hi", tags: ["ok"] });
  });

  it("round-trips an entry with a category but no work name", () => {
    const categoryOnly = makeEntry({ id: "c1", title: "", category: "Consulting", start: full.start, end: full.end });
    expect(parseJSONBackup(toJSON([categoryOnly]))).toMatchObject([
      { id: "c1", title: "", category: "Consulting" },
    ]);
  });

  it("round-trips details and drops malformed ones", () => {
    const withDetails = makeEntry({
      id: "d1",
      category: "Dev",
      details: { app: ["Admin"], people: ["Amy", "Bob"] },
      start: full.start,
      end: full.end,
    });
    expect(JSON.parse(toJSON([withDetails])).entries[0].details).toEqual({
      app: ["Admin"],
      people: ["Amy", "Bob"],
    });
    expect(parseJSONBackup(toJSON([withDetails]))[0].details).toEqual({
      app: ["Admin"],
      people: ["Amy", "Bob"],
    });
    const [bad] = parseJSONBackup(
      JSON.stringify([{ id: "x", title: "X", start: full.start, end: full.end, details: { app: "Admin" } }])
    );
    expect(bad.details).toBeUndefined();
  });

  it("generates an id when missing or blank", () => {
    const [a, b] = parseJSONBackup(
      JSON.stringify([
        { title: "A", start: full.start, end: full.end },
        { id: "  ", title: "B", start: full.start, end: full.end },
      ])
    );
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(b.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.id).not.toBe(b.id);
  });

  it("skips invalid rows but keeps valid ones", () => {
    const parsed = parseJSONBackup(
      JSON.stringify({
        entries: [
          null,
          "string",
          { id: "no-title", start: full.start, end: full.end },
          { id: "blank-both", title: " ", category: " ", start: full.start, end: full.end },
          { id: "bad-date", title: "X", start: "yesterday", end: full.end },
          { id: "reversed", title: "X", start: full.end, end: full.start },
          { id: "zero", title: "X", start: full.start, end: full.start },
          { id: "ok", title: "X", start: full.start, end: full.start + HOUR },
        ],
      })
    );
    expect(parsed.map((e) => e.id)).toEqual(["ok"]);
  });

  it("throws readable errors", () => {
    expect(() => parseJSONBackup("{not json")).toThrow("Not valid JSON.");
    expect(() => parseJSONBackup('{"items": []}')).toThrow("No entries array found.");
    expect(() => parseJSONBackup("null")).toThrow("No entries array found.");
    expect(() => parseJSONBackup("[]")).toThrow("No valid entries found.");
  });
});
