// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../types";
import { makeEntry } from "../test/fixtures";

const idb = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (key: string) => idb.get(key),
  set: async (key: string, value: unknown) => {
    idb.set(key, value);
  },
}));

import {
  applyTheme,
  loadEntries,
  loadReadOnly,
  loadRunning,
  loadSettings,
  loadSyncState,
  persistEntries,
  persistReadOnly,
  persistRunning,
  persistSettings,
  persistSyncState,
} from "./db";

beforeEach(() => {
  idb.clear();
  localStorage.clear();
  document.head.innerHTML = '<meta name="theme-color" content="">';
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("IndexedDB-backed state", () => {
  it("round-trips entries, settings and sync state", async () => {
    const entries = [makeEntry({ id: "a" })];
    await persistEntries(entries);
    await persistSettings({ ...DEFAULT_SETTINGS, theme: "light" });
    await persistSyncState({ pending: 2, lastSyncedAt: 5 });
    expect(await loadEntries()).toEqual(entries);
    expect((await loadSettings()).theme).toBe("light");
    expect(await loadSyncState()).toEqual({ pending: 2, lastSyncedAt: 5 });
  });

  it("migrates old settings to the category-first default", async () => {
    idb.set("tasktick:settings", {
      categoryName: "Project",
      categoryOptions: [],
      theme: "dark",
      mergeByCategory: false,
      includeNotes: false,
      includeTags: false,
    });
    const settings = await loadSettings();
    expect(settings).toMatchObject({ mergeByCategory: true, settingsVersion: 2 });
  });

  it("keeps a category-first setting chosen on the new version", async () => {
    idb.set("tasktick:settings", {
      ...DEFAULT_SETTINGS,
      mergeByCategory: false,
      settingsVersion: 2,
    });
    expect((await loadSettings()).mergeByCategory).toBe(false);
  });

  it("returns empty defaults when nothing is stored", async () => {
    expect(await loadEntries()).toEqual([]);
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await loadSyncState()).toEqual({ pending: 0 });
  });

  it("drops corrupt entries", async () => {
    idb.set("tasktick:entries", [makeEntry({ id: "ok" }), null, { title: "no id" }, { id: 7 }]);
    expect((await loadEntries()).map((e) => e.id)).toEqual(["ok"]);
  });

  it("fills settings saved by an older version with new defaults", async () => {
    idb.set("tasktick:settings", { theme: "light" });
    expect(await loadSettings()).toEqual({ ...DEFAULT_SETTINGS, theme: "light" });
  });
});

describe("running timer", () => {
  it("round-trips and clears", () => {
    const running = { startedAt: 100, segments: [{ start: 100, end: 110 }], resumedAt: 120 };
    persistRunning(running);
    expect(loadRunning()).toEqual(running);
    persistRunning(null);
    expect(loadRunning()).toBeNull();
    expect(localStorage.getItem("tasktick-running")).toBeNull();
  });

  it("normalizes older shapes and paused timers", () => {
    // Before pausing existed: one running stretch from the start.
    localStorage.setItem("tasktick-running", JSON.stringify({ startedAt: 123 }));
    expect(loadRunning()).toEqual({ startedAt: 123, segments: [], resumedAt: 123 });
    // Total-only pause format: the banked time becomes one stretch.
    localStorage.setItem(
      "tasktick-running",
      JSON.stringify({ startedAt: 123, elapsedMs: 10, resumedAt: null })
    );
    expect(loadRunning()).toEqual({ startedAt: 123, segments: [{ start: 123, end: 133 }], resumedAt: null });
  });

  it("drops malformed or empty stretches", () => {
    localStorage.setItem(
      "tasktick-running",
      JSON.stringify({
        startedAt: 100,
        segments: [{ start: 100, end: 150 }, { start: 160, end: 160 }, { start: "x", end: 1 }, null],
        resumedAt: null,
      })
    );
    expect(loadRunning()).toEqual({ startedAt: 100, segments: [{ start: 100, end: 150 }], resumedAt: null });
  });

  it("ignores corrupt or wrongly shaped values", () => {
    localStorage.setItem("tasktick-running", "{not json");
    expect(loadRunning()).toBeNull();
    localStorage.setItem("tasktick-running", JSON.stringify({ startedAt: "soon" }));
    expect(loadRunning()).toBeNull();
  });
});

describe("read-only flag", () => {
  it("round-trips and clears", () => {
    expect(loadReadOnly()).toBe(false);
    persistReadOnly(true);
    expect(loadReadOnly()).toBe(true);
    persistReadOnly(false);
    expect(localStorage.getItem("tasktick-readonly")).toBeNull();
  });
});

describe("when localStorage is unavailable", () => {
  it("reads fall back and writes are ignored", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("denied");
    });

    expect(loadRunning()).toBeNull();
    expect(loadReadOnly()).toBe(false);
    expect(() => persistRunning({ startedAt: 1, segments: [], resumedAt: 1 })).not.toThrow();
    expect(() => persistRunning(null)).not.toThrow();
    expect(() => persistReadOnly(true)).not.toThrow();
    expect(() => applyTheme("light")).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("applyTheme", () => {
  it("sets the theme attribute, browser colour and remembered theme", () => {
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#EEF1F6");
    expect(localStorage.getItem("tasktick-theme")).toBe("light");

    applyTheme("dark");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#0B0F17");
  });

  it("works without a theme-color meta tag", () => {
    document.head.innerHTML = "";
    expect(() => applyTheme("dark")).not.toThrow();
  });
});

describe("running timer notes", () => {
  it("round-trip with the half-typed one", () => {
    const running = {
      startedAt: 100,
      segments: [],
      resumedAt: 100,
      notes: [{ at: 110, text: "a" }],
      noteDraft: { at: 120, text: "ha" },
    };
    persistRunning(running);
    expect(loadRunning()).toEqual(running);
  });

  it("drops malformed notes", () => {
    localStorage.setItem(
      "tasktick-running",
      JSON.stringify({
        startedAt: 100,
        segments: [],
        resumedAt: 100,
        notes: [{ at: 110, text: "a" }, { at: "x", text: "b" }, { at: 1 }, null],
        noteDraft: "oops",
      })
    );
    expect(loadRunning()).toEqual({ startedAt: 100, segments: [], resumedAt: 100, notes: [{ at: 110, text: "a" }] });
  });
});
