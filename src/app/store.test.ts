import { describe, expect, it, vi } from "vitest";
import { createStore } from "./store";
import { DEFAULT_SETTINGS } from "../types";
import { makeEntry } from "../test/fixtures";
import { fakePersistence } from "../test/fakes";

function setup() {
  const persist = fakePersistence();
  return { persist, store: createStore(persist) };
}

describe("createStore", () => {
  it("starts empty with default settings", () => {
    expect(setup().store.getState()).toEqual({
      entries: [],
      settings: DEFAULT_SETTINGS,
      sync: { pending: 0 },
      syncing: false,
    });
  });

  it("returns the same state object until something changes", () => {
    const { store } = setup();
    const first = store.getState();
    expect(store.getState()).toBe(first);
    store.setSyncing(true);
    expect(store.getState()).not.toBe(first);
  });

  it("notifies subscribers on every change and stops after unsubscribe", async () => {
    const { store } = setup();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    await store.commitEntries([makeEntry()]);
    store.setSyncing(true);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    store.setSyncing(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("hydrate sets state and theme without writing back", () => {
    const { store, persist } = setup();
    const entries = [makeEntry()];
    const settings = { ...DEFAULT_SETTINGS, theme: "light" as const };
    store.hydrate({ entries, settings, sync: { pending: 3, lastSyncedAt: 5 } });
    expect(store.getState()).toMatchObject({ entries, settings, sync: { pending: 3, lastSyncedAt: 5 } });
    expect(persist.applyTheme).toHaveBeenCalledWith("light");
    expect(persist.saveEntries).not.toHaveBeenCalled();
    expect(persist.saveSettings).not.toHaveBeenCalled();
  });

  it("commits persist and settings commits apply the theme", async () => {
    const { store, persist } = setup();
    const entries = [makeEntry()];
    const settings = { ...DEFAULT_SETTINGS, theme: "light" as const };
    await store.commitEntries(entries);
    await store.commitSettings(settings);
    await store.commitSync({ pending: 1 });
    expect(persist.saveEntries).toHaveBeenCalledWith(entries);
    expect(persist.saveSettings).toHaveBeenCalledWith(settings);
    expect(persist.applyTheme).toHaveBeenCalledWith("light");
    expect(persist.saveSync).toHaveBeenCalledWith({ pending: 1 });
  });
});

describe("refreshPending", () => {
  it("recounts pending and keeps lastSyncedAt", async () => {
    const { store } = setup();
    store.hydrate({
      entries: [makeEntry({ pending: true })],
      settings: { ...DEFAULT_SETTINGS, pending: true },
      sync: { pending: 0, lastSyncedAt: 42 },
    });
    await store.refreshPending();
    expect(store.getState().sync).toEqual({ pending: 2, lastSyncedAt: 42 });
  });

  it("records an error", async () => {
    const { store } = setup();
    await store.refreshPending("offline");
    expect(store.getState().sync.error).toBe("offline");
  });

  it("keeps an old error while something is still pending", async () => {
    const { store } = setup();
    store.hydrate({
      entries: [makeEntry({ pending: true })],
      settings: DEFAULT_SETTINGS,
      sync: { pending: 1, error: "offline" },
    });
    await store.refreshPending();
    expect(store.getState().sync.error).toBe("offline");
  });

  it("clears the error once nothing is pending", async () => {
    const { store } = setup();
    store.hydrate({ entries: [], settings: DEFAULT_SETTINGS, sync: { pending: 1, error: "offline" } });
    await store.refreshPending();
    expect(store.getState().sync).toEqual({ pending: 0 });
  });
});
