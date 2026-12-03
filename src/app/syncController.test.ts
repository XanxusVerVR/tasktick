import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings, WorkEntry } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import type { SyncResult } from "../lib/sync";
import { createStore } from "./store";
import { createSyncController, type Remote } from "./syncController";
import { makeEntry } from "../test/fixtures";
import { deferred, fakePersistence, flush } from "../test/fakes";

const USER = "user-1";
const T0 = 1_800_000_000_000;
const SERVER = 1_900_000_000_000;

/** Echo the local data back as confirmed, like a sync with nothing remote. */
function echoSync(entries: WorkEntry[], settings: Settings): SyncResult {
  return {
    entries: entries.map((e) => ({ ...e, pending: false })),
    settings: { ...settings, pending: false },
    sync: { lastSyncedAt: Date.now(), pending: 0 },
  };
}

function setup(options: { user?: string | null; ready?: boolean } = {}) {
  const store = createStore(fakePersistence());
  const remote = {
    syncAll: vi.fn<Remote["syncAll"]>(async (_uid, entries, settings) => echoSync(entries, settings)),
    pushEntry: vi.fn<Remote["pushEntry"]>(async () => SERVER),
    pushSettings: vi.fn<Remote["pushSettings"]>(async () => SERVER),
  };
  const controller = createSyncController(store, remote, { settingsDelayMs: 800 });
  if (options.ready ?? true) controller.setReady();
  if (options.user !== null) controller.setUser(options.user ?? USER);
  return { store, remote, controller };
}

const entriesOf = (store: ReturnType<typeof createStore>) => store.getState().entries;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("runSync", () => {
  it("does nothing until ready and signed in", async () => {
    for (const opts of [{ ready: false }, { user: null }]) {
      const { controller, remote } = setup(opts);
      await controller.runSync();
      expect(remote.syncAll).not.toHaveBeenCalled();
    }
  });

  it("syncs the current state and commits the result", async () => {
    const { store, controller, remote } = setup();
    const entry = makeEntry({ id: "a", pending: true });
    store.hydrate({ entries: [entry], settings: DEFAULT_SETTINGS, sync: { pending: 1 } });

    await controller.runSync();

    expect(remote.syncAll).toHaveBeenCalledWith(USER, [entry], DEFAULT_SETTINGS);
    expect(store.getState().entries[0].pending).toBe(false);
    expect(store.getState().sync).toEqual({ lastSyncedAt: T0, pending: 0 });
  });

  it("flags syncing while in flight and ignores overlapping calls", async () => {
    const { store, controller, remote } = setup();
    const gate = deferred<SyncResult>();
    remote.syncAll.mockImplementationOnce(() => gate.promise);

    const first = controller.runSync();
    expect(store.getState().syncing).toBe(true);
    await controller.runSync();
    expect(remote.syncAll).toHaveBeenCalledTimes(1);

    gate.resolve(echoSync([], DEFAULT_SETTINGS));
    await first;
    expect(store.getState().syncing).toBe(false);
  });

  it("clears the syncing flag even if the sync throws", async () => {
    const { store, controller, remote } = setup();
    remote.syncAll.mockRejectedValueOnce(new Error("boom"));
    await expect(controller.runSync()).rejects.toThrow("boom");
    expect(store.getState().syncing).toBe(false);
  });

  it("keeps an entry saved while the sync was in flight", async () => {
    const { store, controller, remote } = setup();
    const gate = deferred<SyncResult>();
    remote.syncAll.mockImplementationOnce(() => gate.promise);
    remote.pushEntry.mockImplementationOnce(() => new Promise(() => {})); // never confirms

    const syncing = controller.runSync();
    const created = makeEntry({ id: "new", pending: true });
    void controller.saveEntry(created); // its upload never confirms
    await flush();
    gate.resolve(echoSync([], DEFAULT_SETTINGS));
    await syncing;

    expect(entriesOf(store).map((e) => e.id)).toEqual(["new"]);
    expect(store.getState().sync.pending).toBe(1);
  });

  it("syncIfStale skips a sync within the window", async () => {
    const { controller, remote } = setup();
    await controller.runSync();

    vi.setSystemTime(T0 + 30_000);
    controller.syncIfStale(60_000);
    await flush();
    expect(remote.syncAll).toHaveBeenCalledTimes(1);

    vi.setSystemTime(T0 + 61_000);
    controller.syncIfStale(60_000);
    await flush();
    expect(remote.syncAll).toHaveBeenCalledTimes(2);
  });
});

describe("saveEntry / deleteEntry", () => {
  it("commits locally, uploads, then marks the entry confirmed", async () => {
    const { store, controller, remote } = setup();
    const entry = makeEntry({ id: "a", updatedAt: T0, pending: true });

    await controller.saveEntry(entry);

    expect(remote.pushEntry).toHaveBeenCalledWith(USER, entry);
    expect(entriesOf(store)).toEqual([{ ...entry, updatedAt: SERVER, pending: false }]);
    expect(store.getState().sync.pending).toBe(0);
  });

  it("keeps the entry pending when signed out", async () => {
    const { store, controller, remote } = setup({ user: null });
    await controller.saveEntry(makeEntry({ pending: true }));
    expect(remote.pushEntry).not.toHaveBeenCalled();
    expect(store.getState().sync.pending).toBe(1);
  });

  it("records an upload error and keeps the entry pending", async () => {
    const { store, controller, remote } = setup();
    remote.pushEntry.mockRejectedValueOnce(new Error("offline"));

    await controller.saveEntry(makeEntry({ pending: true }));

    expect(store.getState().sync).toMatchObject({ pending: 1, error: "offline" });
  });

  it("clears the error once a later upload leaves nothing pending", async () => {
    const { store, controller, remote } = setup();
    const entry = makeEntry({ id: "a", pending: true });
    remote.pushEntry.mockRejectedValueOnce(new Error("offline"));
    await controller.saveEntry(entry);

    await controller.saveEntry({ ...entry, title: "retry", updatedAt: T0 + 1 });

    expect(store.getState().sync).toEqual({ pending: 0 });
  });

  // Regression: sync state used to be rebuilt from a render-time snapshot,
  // so an upload finishing after a full sync rolled back lastSyncedAt.
  it("does not roll back lastSyncedAt when an upload finishes after a sync", async () => {
    const { store, controller, remote } = setup();
    const upload = deferred<number | null>();
    remote.pushEntry.mockImplementationOnce(() => upload.promise);

    const saving = controller.saveEntry(makeEntry({ id: "a", updatedAt: T0, pending: true }));
    await flush();
    vi.setSystemTime(T0 + 5_000);
    await controller.runSync();
    upload.resolve(SERVER);
    await saving;

    expect(store.getState().sync.lastSyncedAt).toBe(T0 + 5_000);
  });

  it("does not confirm a newer edit made while the older one was uploading", async () => {
    const { store, controller, remote } = setup();
    const firstUpload = deferred<number | null>();
    const secondUpload = deferred<number | null>();
    remote.pushEntry
      .mockImplementationOnce(() => firstUpload.promise)
      .mockImplementationOnce(() => secondUpload.promise);
    const v1 = makeEntry({ id: "a", title: "v1", updatedAt: T0, pending: true });
    const v2 = { ...v1, title: "v2", updatedAt: T0 + 1 };

    const saving1 = controller.saveEntry(v1);
    await flush();
    const saving2 = controller.saveEntry(v2);
    await flush();
    firstUpload.resolve(SERVER);
    await saving1;

    expect(entriesOf(store)).toEqual([v2]); // still pending, still v2

    secondUpload.resolve(SERVER + 1);
    await saving2;
    expect(entriesOf(store)).toEqual([{ ...v2, updatedAt: SERVER + 1, pending: false }]);
  });

  it("deleteEntry soft-deletes and uploads the tombstone", async () => {
    const { store, controller, remote } = setup();
    const entry = makeEntry({ id: "a", updatedAt: 1 });
    store.hydrate({ entries: [entry], settings: DEFAULT_SETTINGS, sync: { pending: 0 } });

    await controller.deleteEntry(entry);

    expect(remote.pushEntry).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({ id: "a", deleted: true, updatedAt: T0, pending: true })
    );
    expect(entriesOf(store)[0]).toMatchObject({ deleted: true, pending: false });
  });
});

describe("saveEntries", () => {
  it("commits every stretch and starts one sync", async () => {
    const { store, controller, remote } = setup();
    await controller.saveEntries([
      makeEntry({ id: "s1", pending: true }),
      makeEntry({ id: "s2", pending: true }),
    ]);
    expect(remote.pushEntry).not.toHaveBeenCalled();
    expect(remote.syncAll).toHaveBeenCalledTimes(1);
    await flush();
    expect(entriesOf(store).map((e) => e.id).sort()).toEqual(["s1", "s2"]);
  });

  it("uploads a single entry like saveEntry", async () => {
    const { controller, remote } = setup();
    await controller.saveEntries([makeEntry({ id: "one", pending: true })]);
    expect(remote.pushEntry).toHaveBeenCalledTimes(1);
    expect(remote.syncAll).not.toHaveBeenCalled();
  });
});

describe("importEntries", () => {
  it("merges by id and starts a full sync", async () => {
    const { store, controller, remote } = setup();
    const existing = makeEntry({ id: "a", title: "old" });
    store.hydrate({ entries: [existing], settings: DEFAULT_SETTINGS, sync: { pending: 0 } });

    await controller.importEntries([
      { ...existing, title: "imported", pending: true },
      makeEntry({ id: "b", pending: true }),
    ]);

    expect(remote.syncAll).toHaveBeenCalledTimes(1);
    const [, sent] = remote.syncAll.mock.calls[0];
    expect(sent.map((e) => [e.id, e.title])).toEqual(
      expect.arrayContaining([["a", "imported"], ["b", "Work"]])
    );
  });
});

describe("updateSettings", () => {
  it("commits immediately and pushes once after a quiet period", async () => {
    const { store, controller, remote } = setup();

    await controller.updateSettings({ theme: "light" });
    expect(store.getState().settings).toMatchObject({ theme: "light", pending: true, updatedAt: T0 });
    vi.setSystemTime(T0 + 100);
    await controller.updateSettings({ includeTags: true });
    expect(remote.pushSettings).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(800);

    expect(remote.pushSettings).toHaveBeenCalledTimes(1);
    expect(remote.pushSettings.mock.calls[0][1]).toMatchObject({ theme: "light", includeTags: true });
    expect(store.getState().settings).toMatchObject({ updatedAt: SERVER, pending: false });
    expect(store.getState().sync.pending).toBe(0);
  });

  it("does not push when signed out", async () => {
    const { controller, remote } = setup({ user: null });
    await controller.updateSettings({ theme: "light" });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(remote.pushSettings).not.toHaveBeenCalled();
  });

  it("leaves settings pending if they change during the upload", async () => {
    const { store, controller, remote } = setup();
    const upload = deferred<number | null>();
    remote.pushSettings.mockImplementationOnce(() => upload.promise);

    await controller.updateSettings({ theme: "light" });
    await vi.advanceTimersByTimeAsync(800);
    vi.setSystemTime(T0 + 900);
    await controller.updateSettings({ includeNotes: true });
    upload.resolve(SERVER);
    await flush();

    expect(store.getState().settings).toMatchObject({
      theme: "light",
      includeNotes: true,
      pending: true,
      updatedAt: T0 + 900,
    });
  });

  it("records an upload error", async () => {
    const { store, controller, remote } = setup();
    remote.pushSettings.mockRejectedValueOnce(new Error("offline"));
    await controller.updateSettings({ theme: "light" });
    await vi.advanceTimersByTimeAsync(800);
    expect(store.getState().sync).toMatchObject({ pending: 1, error: "offline" });
  });

  it("dispose cancels a scheduled push", async () => {
    const { controller, remote } = setup();
    await controller.updateSettings({ theme: "light" });
    controller.dispose();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(remote.pushSettings).not.toHaveBeenCalled();
  });
});

describe("Realtime changes", () => {
  const local = makeEntry({ id: "a", title: "local", updatedAt: 100 });

  function withLocal() {
    const ctx = setup();
    ctx.store.hydrate({ entries: [local], settings: DEFAULT_SETTINGS, sync: { pending: 0 } });
    return ctx;
  }

  it("applies a newer remote entry and adds unknown ones", async () => {
    const { store, controller } = withLocal();
    await controller.applyRemoteEntry({ ...local, title: "remote", updatedAt: 200 });
    await controller.applyRemoteEntry(makeEntry({ id: "b", start: local.start + 1 }));
    expect(entriesOf(store).map((e) => [e.id, e.title])).toEqual([
      ["b", "Work"],
      ["a", "remote"],
    ]);
  });

  it("ignores an older remote entry", async () => {
    const { store, controller } = withLocal();
    await controller.applyRemoteEntry({ ...local, title: "stale", updatedAt: 50 });
    expect(entriesOf(store)).toEqual([local]);
  });

  it("removes a hard-deleted entry and ignores unknown ids", async () => {
    const { store, controller } = withLocal();
    const before = store.getState();
    await controller.applyRemoteDelete("missing");
    expect(store.getState()).toBe(before);
    await controller.applyRemoteDelete("a");
    expect(entriesOf(store)).toEqual([]);
  });

  it("applies newer remote settings but keeps pending local ones on a tie", async () => {
    const { store, controller } = setup();
    store.hydrate({
      entries: [],
      settings: { ...DEFAULT_SETTINGS, updatedAt: 100, pending: true },
      sync: { pending: 1 },
    });

    await controller.applyRemoteSettings({ ...DEFAULT_SETTINGS, theme: "light", updatedAt: 100 });
    expect(store.getState().settings.theme).toBe("dark");

    await controller.applyRemoteSettings({ ...DEFAULT_SETTINGS, theme: "light", updatedAt: 200 });
    expect(store.getState().settings).toMatchObject({ theme: "light", updatedAt: 200 });
    expect(store.getState().sync.pending).toBe(0);
  });
});
