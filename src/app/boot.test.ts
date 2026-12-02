import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../types";
import { fromGmt8 } from "../lib/time";
import { makeEntry } from "../test/fixtures";

const db = vi.hoisted(() => ({
  loadEntries: vi.fn(),
  loadSettings: vi.fn(),
  loadSyncState: vi.fn(),
  persistEntries: vi.fn(async () => {}),
  persistSettings: vi.fn(async () => {}),
  persistSyncState: vi.fn(async () => {}),
  applyTheme: vi.fn(),
}));
vi.mock("../lib/db", () => db);

import { browserPersistence, loadLocalState } from "./boot";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(fromGmt8(2026, 12, 3, 12));
  db.loadSettings.mockResolvedValue(DEFAULT_SETTINGS);
  db.loadSyncState.mockResolvedValue({ pending: 0 });
  db.persistEntries.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("loadLocalState", () => {
  it("returns the cached state untouched when nothing is past retention", async () => {
    const entries = [makeEntry({ start: fromGmt8(2026, 12, 1) })];
    db.loadEntries.mockResolvedValue(entries);
    db.loadSyncState.mockResolvedValue({ pending: 1, lastSyncedAt: 9 });

    expect(await loadLocalState()).toEqual({
      entries,
      settings: DEFAULT_SETTINGS,
      sync: { pending: 1, lastSyncedAt: 9 },
    });
    expect(db.persistEntries).not.toHaveBeenCalled();
  });

  it("drops entries older than two years and saves the trimmed list", async () => {
    const old = makeEntry({ id: "old", start: fromGmt8(2024, 12, 2, 23) });
    const kept = makeEntry({ id: "kept", start: fromGmt8(2024, 12, 3) });
    db.loadEntries.mockResolvedValue([old, kept]);

    const state = await loadLocalState();

    expect(state.entries.map((e) => e.id)).toEqual(["kept"]);
    expect(db.persistEntries).toHaveBeenCalledWith([kept]);
  });
});

describe("browserPersistence", () => {
  it("writes through to the db module", () => {
    expect(browserPersistence).toEqual({
      saveEntries: db.persistEntries,
      saveSettings: db.persistSettings,
      saveSync: db.persistSyncState,
      applyTheme: db.applyTheme,
    });
  });
});
