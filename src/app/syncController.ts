import type { Settings, WorkEntry } from "../types";
import type { pushEntry, pushSettings, syncAll } from "../lib/sync";
import { countPending, keepLocal, reconcileSync } from "../lib/sync";
import { upsertEntries } from "../lib/entries";
import type { Store } from "./store";

/** The server calls, injected so tests can use fakes. */
export type Remote = {
  syncAll: typeof syncAll;
  pushEntry: typeof pushEntry;
  pushSettings: typeof pushSettings;
};

export type SyncControllerOptions = {
  /** settings edits are batched and pushed after this quiet period */
  settingsDelayMs?: number;
};

const message = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/**
 * Everything that changes local data and keeps it in step with the server:
 * full syncs, per-edit uploads, and applying Realtime changes.
 * Nothing talks to the server until setReady() (local data loaded) and
 * setUser() (signed in).
 */
export function createSyncController(
  store: Store,
  remote: Remote,
  options: SyncControllerOptions = {}
) {
  const settingsDelayMs = options.settingsDelayMs ?? 800;
  let userId: string | null = null;
  let ready = false;
  let inFlight = false;
  let lastSyncedAt = 0;
  let settingsTimer: ReturnType<typeof setTimeout> | undefined;

  async function runSync() {
    if (!userId || !ready || inFlight) return;
    const uid = userId;
    inFlight = true;
    store.setSyncing(true);
    try {
      const before = store.getState();
      const result = await remote.syncAll(uid, before.entries, before.settings);
      const now = store.getState();
      const { entries, settings } = reconcileSync({
        snapshotEntries: before.entries,
        snapshotSettings: before.settings,
        currentEntries: now.entries,
        currentSettings: now.settings,
        result,
      });
      await store.commitEntries(entries);
      await store.commitSettings(settings);
      await store.commitSync({ ...result.sync, pending: countPending(entries, settings) });
      lastSyncedAt = Date.now();
    } finally {
      inFlight = false;
      store.setSyncing(false);
    }
  }

  /** Commit a local entry change, then upload just that entry. */
  async function commitAndPush(next: WorkEntry[], changed: WorkEntry) {
    await store.commitEntries(next);
    await store.refreshPending();
    if (!userId) return;
    try {
      const serverTime = await remote.pushEntry(userId, changed);
      if (serverTime === null) return;
      // Only confirm the version we uploaded; a newer local edit stays pending.
      const confirmed = store.getState().entries.map((entry) =>
        entry.id === changed.id && entry.updatedAt === changed.updatedAt
          ? { ...entry, updatedAt: serverTime, pending: false }
          : entry
      );
      await store.commitEntries(confirmed);
      await store.refreshPending();
    } catch (error) {
      await store.refreshPending(message(error, "Upload failed"));
    }
  }

  async function pushSettingsNow(uid: string) {
    const uploaded = store.getState().settings;
    try {
      const serverTime = await remote.pushSettings(uid, uploaded);
      if (serverTime === null) return;
      // Settings edited while uploading stay pending for the next push.
      if (store.getState().settings.updatedAt !== uploaded.updatedAt) return;
      await store.commitSettings({ ...uploaded, updatedAt: serverTime, pending: false });
      await store.refreshPending();
    } catch (error) {
      await store.refreshPending(message(error, "Settings upload failed"));
    }
  }

  return {
    setUser(id: string | null) {
      userId = id;
    },

    setReady() {
      ready = true;
    },

    runSync,

    /** Sync unless the last successful-or-failed sync is recent. */
    syncIfStale(maxAgeMs: number) {
      if (Date.now() - lastSyncedAt > maxAgeMs) void runSync();
    },

    saveEntry(entry: WorkEntry) {
      return commitAndPush(upsertEntries(store.getState().entries, [entry]), entry);
    },

    /** Save several new entries at once (a paused timer's stretches). */
    async saveEntries(entries: WorkEntry[]) {
      if (entries.length === 1) return commitAndPush(upsertEntries(store.getState().entries, entries), entries[0]);
      await store.commitEntries(upsertEntries(store.getState().entries, entries));
      await store.refreshPending();
      void runSync();
    },

    deleteEntry(entry: WorkEntry) {
      const deleted: WorkEntry = { ...entry, deleted: true, updatedAt: Date.now(), pending: true };
      const next = store.getState().entries.map((e) => (e.id === entry.id ? deleted : e));
      return commitAndPush(next, deleted);
    },

    async importEntries(imported: WorkEntry[]) {
      await store.commitEntries(upsertEntries(store.getState().entries, imported));
      await store.refreshPending();
      void runSync();
    },

    async updateSettings(patch: Partial<Settings>) {
      const next: Settings = {
        ...store.getState().settings,
        ...patch,
        updatedAt: Date.now(),
        pending: true,
      };
      await store.commitSettings(next);
      await store.refreshPending();
      if (!userId) return;
      const uid = userId;
      clearTimeout(settingsTimer);
      settingsTimer = setTimeout(() => void pushSettingsNow(uid), settingsDelayMs);
    },

    async applyRemoteEntry(entry: WorkEntry) {
      const { entries } = store.getState();
      const local = entries.find((e) => e.id === entry.id);
      if (local && keepLocal(local, entry)) return;
      await store.commitEntries(upsertEntries(entries, [entry]));
      await store.refreshPending();
    },

    async applyRemoteDelete(id: string) {
      const { entries } = store.getState();
      if (!entries.some((e) => e.id === id)) return;
      await store.commitEntries(entries.filter((e) => e.id !== id));
      await store.refreshPending();
    },

    async applyRemoteSettings(settings: Settings) {
      if (keepLocal(store.getState().settings, settings)) return;
      await store.commitSettings(settings);
      await store.refreshPending();
    },

    dispose() {
      clearTimeout(settingsTimer);
    },
  };
}

export type SyncController = ReturnType<typeof createSyncController>;
