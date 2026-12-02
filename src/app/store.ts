import type { Settings, SyncState, WorkEntry } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { countPending } from "../lib/sync";

export type StoreState = {
  entries: WorkEntry[];
  settings: Settings;
  sync: SyncState;
  /** a full sync is in flight */
  syncing: boolean;
};

/** Where committed state is written; injected so tests can use fakes. */
export type Persistence = {
  saveEntries(entries: WorkEntry[]): Promise<void>;
  saveSettings(settings: Settings): Promise<void>;
  saveSync(sync: SyncState): Promise<void>;
  applyTheme(theme: Settings["theme"]): void;
};

/**
 * The app's local data. Plain TypeScript (no React) so the logic built on
 * it can be unit-tested; React reads it via useSyncExternalStore.
 * Every read goes through getState(), so async code never sees a stale
 * render-time snapshot.
 */
export function createStore(persist: Persistence) {
  let state: StoreState = {
    entries: [],
    settings: DEFAULT_SETTINGS,
    sync: { pending: 0 },
    syncing: false,
  };
  const listeners = new Set<() => void>();

  const set = (patch: Partial<StoreState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  const commitSync = async (sync: SyncState) => {
    set({ sync });
    await persist.saveSync(sync);
  };

  return {
    getState: () => state,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Load already-persisted state at startup (does not write it back). */
    hydrate(initial: Pick<StoreState, "entries" | "settings" | "sync">) {
      set(initial);
      persist.applyTheme(initial.settings.theme);
    },

    async commitEntries(entries: WorkEntry[]) {
      set({ entries });
      await persist.saveEntries(entries);
    },

    async commitSettings(settings: Settings) {
      set({ settings });
      await persist.saveSettings(settings);
      persist.applyTheme(settings.theme);
    },

    commitSync,

    /** Recount pending; an upload error is cleared once nothing is pending. */
    async refreshPending(error?: string) {
      const pending = countPending(state.entries, state.settings);
      const next: SyncState = { ...state.sync, pending };
      if (error) next.error = error;
      else if (pending === 0) delete next.error;
      await commitSync(next);
    },

    setSyncing(syncing: boolean) {
      set({ syncing });
    },
  };
}

export type Store = ReturnType<typeof createStore>;
