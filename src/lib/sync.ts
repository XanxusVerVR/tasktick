import type { Settings, SyncState, WorkEntry } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { supabase } from "./supabase";
import { retentionCutoffMs } from "./time";
import { byStartDesc } from "./entries";
import { cleanDetails } from "./details";

type Client = NonNullable<typeof supabase>;

export type EntryRow = {
  id: string;
  title: string;
  category: string | null;
  tags: string[] | null;
  start_at: string;
  end_at: string;
  note: string | null;
  /** absent on rows from before the column existed */
  details?: unknown;
  updated_at: string;
  deleted: boolean;
};

export type SettingsRow = {
  data: Partial<Settings> | null;
  updated_at: string;
};

export function rowToEntry(row: EntryRow): WorkEntry {
  return {
    id: row.id,
    title: row.title,
    category: row.category ?? undefined,
    tags: row.tags ?? [],
    start: Date.parse(row.start_at),
    end: Date.parse(row.end_at),
    note: row.note ?? undefined,
    details: cleanDetails(row.details),
    updatedAt: Date.parse(row.updated_at),
    deleted: row.deleted,
    pending: false,
  };
}

function entryToRow(entry: WorkEntry, userId: string) {
  return {
    id: entry.id,
    user_id: userId,
    title: entry.title,
    category: entry.category ?? null,
    tags: entry.tags,
    start_at: new Date(entry.start).toISOString(),
    end_at: new Date(entry.end).toISOString(),
    note: entry.note ?? null,
    details: entry.details ?? {},
    deleted: Boolean(entry.deleted),
  };
}

function settingsToData(settings: Settings) {
  return {
    categoryName: settings.categoryName,
    categoryOptions: settings.categoryOptions,
    theme: settings.theme,
    mergeByCategory: settings.mergeByCategory,
    includeNotes: settings.includeNotes,
    includeTags: settings.includeTags,
    settingsVersion: settings.settingsVersion ?? 2,
  };
}

/** Settings saved by the previous version always stored mergeByCategory false. */
function migrateSettings(data: Partial<Settings>): Settings {
  const version = data.settingsVersion ?? 1;
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    mergeByCategory:
      version < 2
        ? true
        : data.mergeByCategory ?? DEFAULT_SETTINGS.mergeByCategory,
    settingsVersion: 2,
  };
}

export function dataToSettings(data: Partial<Settings> | null, updatedAt: number): Settings {
  return {
    ...migrateSettings(data ?? {}),
    updatedAt,
    pending: false,
  };
}

export type SyncResult = {
  entries: WorkEntry[];
  settings: Settings;
  sync: SyncState;
};

export function countPending(entries: WorkEntry[], settings: Settings): number {
  return (
    entries.filter((entry) => entry.pending).length + (settings.pending ? 1 : 0)
  );
}

type Versioned = { updatedAt?: number; pending?: boolean };

/**
 * Should a live (Realtime) remote change be ignored in favour of the local copy?
 * A pending local edit also wins a tie, since the server hasn't seen it yet.
 */
export function keepLocal(local: Versioned, remote: Versioned): boolean {
  const localTime = local.updatedAt ?? 0;
  const remoteTime = remote.updatedAt ?? 0;
  return local.pending ? localTime >= remoteTime : localTime > remoteTime;
}

async function upsertSettings(
  client: Client,
  userId: string,
  settings: Settings
): Promise<number> {
  const { data, error } = await client
    .from("settings")
    .upsert(
      { user_id: userId, data: settingsToData(settings) },
      { onConflict: "user_id" }
    )
    .select("updated_at")
    .single();
  if (error) throw error;
  return Date.parse(data.updated_at as string);
}

function failure(
  entries: WorkEntry[],
  settings: Settings,
  error: string
): SyncResult {
  return {
    entries,
    settings,
    sync: {
      lastSyncedAt: undefined,
      pending: countPending(entries, settings),
      error,
    },
  };
}

export async function syncAll(
  userId: string,
  localEntries: WorkEntry[],
  localSettings: Settings
): Promise<SyncResult> {
  if (!supabase) return failure(localEntries, localSettings, "Supabase not configured");

  try {
    const cutoff = retentionCutoffMs();
    const { error: pruneError } = await supabase
      .from("entries")
      .delete()
      .eq("user_id", userId)
      .lt("start_at", new Date(cutoff).toISOString());
    if (pruneError) throw pruneError;

    const keptLocal = localEntries.filter((entry) => entry.start >= cutoff);
    const { data: remoteRows, error: pullError } = await supabase
      .from("entries")
      .select("id,title,category,tags,start_at,end_at,note,details,updated_at,deleted")
      .eq("user_id", userId);
    if (pullError) throw pullError;

    const remoteEntries = (remoteRows ?? []).map((row) =>
      rowToEntry(row as EntryRow)
    );
    const remoteById = new Map(remoteEntries.map((entry) => [entry.id, entry]));
    const localById = new Map(keptLocal.map((entry) => [entry.id, entry]));

    let merged: WorkEntry[] = [];
    const toPush: WorkEntry[] = [];

    for (const remote of remoteEntries) {
      const local = localById.get(remote.id);
      if (!local || remote.updatedAt > local.updatedAt) {
        merged.push(remote);
      } else {
        merged.push(local);
        if (local.updatedAt > remote.updatedAt) toPush.push(local);
      }
    }
    for (const local of keptLocal) {
      if (!remoteById.has(local.id)) {
        merged.push(local);
        toPush.push(local);
      }
    }

    if (toPush.length > 0) {
      const { data: pushed, error: pushError } = await supabase
        .from("entries")
        .upsert(toPush.map((entry) => entryToRow(entry, userId)), {
          onConflict: "id",
        })
        .select("id,updated_at");
      if (pushError) throw pushError;
      const pushedById = new Map(
        (pushed ?? []).map((row) => [
          row.id as string,
          Date.parse(row.updated_at as string),
        ])
      );
      // Copy rather than mutate: these may be the caller's (React state) objects.
      merged = merged.map((entry) => {
        const serverTime = pushedById.get(entry.id);
        return serverTime === undefined
          ? entry
          : { ...entry, updatedAt: serverTime, pending: false };
      });
    }

    merged.sort(byStartDesc);

    const { data: settingsRow, error: settingsPullError } = await supabase
      .from("settings")
      .select("data,updated_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (settingsPullError) throw settingsPullError;

    const row = settingsRow as SettingsRow | null;
    const remoteTime = row ? Date.parse(row.updated_at) : null;
    const localTime = localSettings.updatedAt ?? 0;
    let nextSettings = localSettings;
    if (row && remoteTime !== null && remoteTime > localTime) {
      nextSettings = dataToSettings(row.data, remoteTime);
    } else if (remoteTime === null || localTime > remoteTime || localSettings.pending) {
      nextSettings = {
        ...localSettings,
        updatedAt: await upsertSettings(supabase, userId, localSettings),
        pending: false,
      };
    }

    return {
      entries: merged,
      settings: nextSettings,
      sync: {
        lastSyncedAt: Date.now(),
        pending: countPending(merged, nextSettings),
      },
    };
  } catch (error) {
    return failure(
      localEntries,
      localSettings,
      error instanceof Error ? error.message : "Sync failed"
    );
  }
}

export async function pushEntry(
  userId: string,
  entry: WorkEntry
): Promise<number | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("entries")
    .upsert(entryToRow(entry, userId), { onConflict: "id" })
    .select("updated_at")
    .single();
  if (error) throw error;
  return Date.parse(data.updated_at as string);
}

export async function pushSettings(
  userId: string,
  settings: Settings
): Promise<number | null> {
  if (!supabase) return null;
  return upsertSettings(supabase, userId, settings);
}

export type ReconcileInput = {
  /** what was handed to syncAll */
  snapshotEntries: WorkEntry[];
  snapshotSettings: Settings;
  /** local state now, after syncAll resolved (may include edits made meanwhile) */
  currentEntries: WorkEntry[];
  currentSettings: Settings;
  result: SyncResult;
};

/**
 * Fold a finished syncAll result into the current local state. Anything
 * edited locally while the sync was in flight wins if it is still pending
 * or at least as new as the synced copy.
 */
export function reconcileSync(input: ReconcileInput): {
  entries: WorkEntry[];
  settings: Settings;
} {
  const { snapshotEntries, snapshotSettings, currentEntries, currentSettings, result } =
    input;

  const snapshotById = new Map(snapshotEntries.map((e) => [e.id, e]));
  const mergedById = new Map(result.entries.map((e) => [e.id, e]));
  for (const local of currentEntries) {
    const before = snapshotById.get(local.id);
    const changedDuringSync =
      !before ||
      before.updatedAt !== local.updatedAt ||
      before.pending !== local.pending ||
      before.deleted !== local.deleted;
    if (!changedDuringSync) continue;
    const synced = mergedById.get(local.id);
    if (local.pending || !synced || local.updatedAt >= synced.updatedAt) {
      mergedById.set(local.id, local);
    }
  }

  const settingsChangedDuringSync =
    currentSettings.updatedAt !== snapshotSettings.updatedAt ||
    currentSettings.pending !== snapshotSettings.pending;
  const settings =
    settingsChangedDuringSync &&
    (currentSettings.pending ||
      (currentSettings.updatedAt ?? 0) >= (result.settings.updatedAt ?? 0))
      ? currentSettings
      : result.settings;

  return { entries: [...mergedById.values()].sort(byStartDesc), settings };
}
