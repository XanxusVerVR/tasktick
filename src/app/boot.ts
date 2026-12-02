import {
  applyTheme,
  loadEntries,
  loadSettings,
  loadSyncState,
  persistEntries,
  persistSettings,
  persistSyncState,
} from "../lib/db";
import { retentionCutoffMs } from "../lib/time";
import type { Persistence } from "./store";

/** The real persistence: IndexedDB plus the theme on <html>. */
export const browserPersistence: Persistence = {
  saveEntries: persistEntries,
  saveSettings: persistSettings,
  saveSync: persistSyncState,
  applyTheme,
};

/** Read the local cache, dropping (and re-saving without) entries past retention. */
export async function loadLocalState() {
  const [stored, settings, sync] = await Promise.all([
    loadEntries(),
    loadSettings(),
    loadSyncState(),
  ]);
  const cutoff = retentionCutoffMs();
  const entries = stored.filter((entry) => entry.start >= cutoff);
  if (entries.length !== stored.length) await persistEntries(entries);
  return { entries, settings, sync };
}
