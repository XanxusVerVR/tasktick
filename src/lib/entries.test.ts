import { describe, expect, it } from "vitest";
import { byStartAsc, byStartDesc, durationMs, groupBy, totalMs, upsertEntries } from "./entries";
import { makeEntry } from "../test/fixtures";

describe("byStartDesc", () => {
  it("sorts newest first", () => {
    const list = [makeEntry({ id: "a", start: 1 }), makeEntry({ id: "b", start: 3 }), makeEntry({ id: "c", start: 2 })];
    expect(list.sort(byStartDesc).map((e) => e.id)).toEqual(["b", "c", "a"]);
  });
});

describe("byStartAsc", () => {
  it("sorts oldest first", () => {
    const list = [makeEntry({ id: "a", start: 3 }), makeEntry({ id: "b", start: 1 })];
    expect(list.sort(byStartAsc).map((e) => e.id)).toEqual(["b", "a"]);
  });
});

describe("durationMs / totalMs", () => {
  it("measure entries and clamp malformed ones to 0", () => {
    expect(durationMs({ start: 100, end: 250 })).toBe(150);
    expect(durationMs({ start: 250, end: 100 })).toBe(0);
    expect(totalMs([{ start: 0, end: 10 }, { start: 5, end: 25 }, { start: 9, end: 1 }])).toBe(30);
    expect(totalMs([])).toBe(0);
  });
});

describe("groupBy", () => {
  it("keeps first-seen key order and item order", () => {
    const groups = groupBy(["b1", "a1", "b2", "c1", "a2"], (s) => s[0]);
    expect([...groups.entries()]).toEqual([
      ["b", ["b1", "b2"]],
      ["a", ["a1", "a2"]],
      ["c", ["c1"]],
    ]);
  });
});

describe("upsertEntries", () => {
  const a = makeEntry({ id: "a", title: "A", start: 100 });
  const b = makeEntry({ id: "b", title: "B", start: 200 });

  it("replaces by id and adds new entries, newest first", () => {
    const editedA = { ...a, title: "A2" };
    const c = makeEntry({ id: "c", start: 150 });
    const next = upsertEntries([a, b], [editedA, c]);
    expect(next.map((e) => [e.id, e.title])).toEqual([
      ["b", "B"],
      ["c", c.title],
      ["a", "A2"],
    ]);
  });

  it("re-sorts when an edit moves an entry's start", () => {
    const next = upsertEntries([b, a], [{ ...a, start: 300 }]);
    expect(next.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("does not mutate the input list", () => {
    const list = [a, b];
    upsertEntries(list, [makeEntry({ id: "c" })]);
    expect(list).toEqual([a, b]);
  });

  it("lets the last duplicate in `changed` win", () => {
    const next = upsertEntries([], [{ ...a, title: "first" }, { ...a, title: "second" }]);
    expect(next.map((e) => e.title)).toEqual(["second"]);
  });
});
