import { describe, expect, it } from "vitest";
import { buildContinuedEntries, buildEntryFromForm, buildSegmentEntries, type EntryForm } from "./entryForm";
import { newEntryDraft, segmentsDraft } from "../../app/drafts";
import { fromGmt8 } from "../../lib/time";
import { makeEntry } from "../../test/fixtures";

const NOW = 1_800_000_000_000;
const newId = () => "generated-id";

const form = (partial: Partial<EntryForm> = {}): EntryForm => ({
  title: "Docs",
  category: "Proj",
  tags: [],
  note: "",
  details: {},
  startInput: "2026-12-03T09:00:00",
  endInput: "2026-12-03T10:30:00",
  ...partial,
});

const draft = newEntryDraft(0, 0);

describe("buildEntryFromForm", () => {
  it("builds a pending entry with a new id for a new draft", () => {
    expect(buildEntryFromForm(draft, form(), NOW, newId)).toEqual({
      ok: true,
      entry: {
        id: "generated-id",
        title: "Docs",
        category: "Proj",
        tags: [],
        note: undefined,
        start: fromGmt8(2026, 12, 3, 9),
        end: fromGmt8(2026, 12, 3, 10, 30),
        updatedAt: NOW,
        deleted: false,
        pending: true,
      },
    });
  });

  it("accepts a blank work name", () => {
    const result = buildEntryFromForm(draft, form({ title: "  " }), NOW, newId);
    expect(result).toMatchObject({ ok: true, entry: { title: "", category: "Proj" } });
  });

  it("keeps the id and other fields when editing", () => {
    const existing = makeEntry({ id: "keep-me", updatedAt: 5, pending: false });
    const result = buildEntryFromForm({ mode: "edit", entry: existing }, form(), NOW, newId);
    expect(result).toMatchObject({ ok: true, entry: { id: "keep-me", updatedAt: NOW, pending: true } });
  });

  it("un-deletes an entry that is saved again", () => {
    const deleted = makeEntry({ id: "d", deleted: true });
    const result = buildEntryFromForm({ mode: "edit", entry: deleted }, form(), NOW, newId);
    expect(result).toMatchObject({ ok: true, entry: { deleted: false } });
  });

  it("cleans the title and trims category and note, dropping blanks", () => {
    const result = buildEntryFromForm(
      draft,
      form({ title: "  Write \n docs ", category: "  Proj ", note: "  hi  " }),
      NOW,
      newId
    );
    expect(result).toMatchObject({ ok: true, entry: { title: "Write docs", category: "Proj", note: "hi" } });

    const blankNote = buildEntryFromForm(draft, form({ note: "\n" }), NOW, newId);
    expect(blankNote).toMatchObject({ ok: true, entry: { note: undefined } });
  });

  it("accepts minute-precision inputs", () => {
    const result = buildEntryFromForm(
      draft,
      form({ startInput: "2026-12-03T09:00", endInput: "2026-12-03T09:01" }),
      NOW,
      newId
    );
    expect(result.ok && result.entry.end - result.entry.start).toBe(60_000);
  });

  it.each([
    ["an empty category", { category: "" }, "Category is required."],
    ["a whitespace-only category", { category: "  \t " }, "Category is required."],
    ["a missing start", { startInput: "" }, "Start and end times are required."],
    ["a malformed end", { endInput: "tomorrow" }, "Start and end times are required."],
    ["end equal to start", { endInput: "2026-12-03T09:00:00" }, "End must be after start."],
    ["end before start", { endInput: "2026-12-03T08:59:59" }, "End must be after start."],
  ] as const)("rejects %s", (_name, partial, error) => {
    expect(buildEntryFromForm(draft, form(partial), NOW, newId)).toEqual({ ok: false, error });
  });

  it("checks the category before the times", () => {
    expect(buildEntryFromForm(draft, form({ category: "", startInput: "" }), NOW, newId)).toEqual({
      ok: false,
      error: "Category is required.",
    });
  });
});

describe("details", () => {
  it("saves cleaned details and leaves them out when empty", () => {
    const result = buildEntryFromForm(
      draft,
      form({ details: { people: [" Amy ", "amy", "Bob"], location: [] } }),
      NOW,
      newId
    );
    expect(result).toMatchObject({ ok: true, entry: { details: { people: ["Amy", "Bob"] } } });
    const empty = buildEntryFromForm(draft, form({ details: { location: [] } }), NOW, newId);
    expect(empty.ok && empty.entry.details).toBeUndefined();
  });

  it("gives every stretch of a paused timer the same details", () => {
    const result = buildSegmentEntries(
      [
        { start: 1, end: 2 },
        { start: 3, end: 4 },
      ],
      { title: "", category: "Proj", tags: [], note: "", details: { mode: ["Remote"] } },
      NOW,
      newId
    );
    expect(result.ok && result.entries.map((entry) => entry.details)).toEqual([
      { mode: ["Remote"] },
      { mode: ["Remote"] },
    ]);
  });
});

describe("buildContinuedEntries", () => {
  const source = makeEntry({
    id: "src",
    title: "Deck",
    category: "Consulting",
    tags: ["deck"],
    note: "v2",
    details: { client: ["ACME"] },
  });
  const ids = () => {
    let n = 0;
    return () => `n${++n}`;
  };
  const s = fromGmt8(2026, 12, 3, 14);
  const e = fromGmt8(2026, 12, 3, 15);

  it("copies the source's info onto the stopped time", () => {
    const result = buildContinuedEntries(source, newEntryDraft(s, e), 5, ids());
    expect(result).toEqual({
      ok: true,
      entries: [
        {
          id: "n1",
          title: "Deck",
          category: "Consulting",
          tags: ["deck"],
          note: "v2",
          details: { client: ["ACME"] },
          start: s,
          end: e,
          updatedAt: 5,
          deleted: false,
          pending: true,
        },
      ],
    });
    if (result.ok) expect(result.entries[0].tags).not.toBe(source.tags);
  });

  it("saves one entry per stretch of a paused timer", () => {
    const draft = segmentsDraft([
      { start: s, end: s + 1000 },
      { start: e, end: e + 2000 },
    ]);
    const result = buildContinuedEntries(source, draft, 5, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries.map((x) => [x.id, x.start, x.end])).toEqual([
      ["n1", s, s + 1000],
      ["n2", e, e + 2000],
    ]);
    for (const x of result.entries) expect(x).toMatchObject({ title: "Deck", category: "Consulting", note: "v2" });
  });

  it("cleans the copied info like a regular save", () => {
    const messy = {
      ...source,
      title: "  Deck   v2 ",
      category: " Customer  Support ",
      note: "   ",
      details: { client: [" ACME ", "acme"], people: [] },
    };
    const result = buildContinuedEntries(messy, newEntryDraft(s, e), 5, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries[0]).toMatchObject({ title: "Deck v2", category: "Customer Support", details: { client: ["ACME"] } });
    expect(result.entries[0].note).toBeUndefined();
    expect(result.entries[0].details).not.toBe(messy.details);
  });

  it("keeps a blank work name blank", () => {
    const result = buildContinuedEntries({ ...source, title: "" }, newEntryDraft(s, e), 5, ids());
    expect(result.ok && result.entries[0].title).toBe("");
  });

  it("refuses an empty time range", () => {
    expect(buildContinuedEntries(source, newEntryDraft(s, s), 5, ids())).toEqual({
      ok: false,
      error: "End must be after start.",
    });
  });
});
