import type { Settings, SyncState, WorkEntry } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { supabase } from "./supabase";
import { retentionCutoffMs } from "./time";

export type EntryRow = {
  id: string;
  title: string;
  category: string | null;
  tags: string[] | null;
  start_at: string;
  end_at: string;
  note: string | null;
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
  };
}

export function dataToSettings(data: Partial<Settings> | null, updatedAt: number): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(data ?? {}),
    updatedAt,
    pending: false,
  };
}

export type SyncResult = {
  entries: WorkEntry[];
  settings: Settings;
  sync: SyncState;
};

function pendingCount(entries: WorkEntry[], settings: Settings): number {
  return (
    entries.filter((entry) => entry.pending).length + (settings.pending ? 1 : 0)
  );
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
      pending: pendingCount(entries, settings),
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
      .select("id,title,category,tags,start_at,end_at,note,updated_at,deleted")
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

    merged.sort((a, b) => b.start - a.start);

    const { data: settingsRow, error: settingsPullError } = await supabase
      .from("settings")
      .select("data,updated_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (settingsPullError) throw settingsPullError;

    let nextSettings = localSettings;
    if (settingsRow) {
      const row = settingsRow as SettingsRow;
      const remoteTime = Date.parse(row.updated_at);
      if (remoteTime > (localSettings.updatedAt ?? 0)) {
        nextSettings = dataToSettings(row.data, remoteTime);
      } else if (
        (localSettings.updatedAt ?? 0) > remoteTime ||
        localSettings.pending
      ) {
        const { data: pushedSettings, error: settingsPushError } = await supabase
          .from("settings")
          .upsert(
            { user_id: userId, data: settingsToData(localSettings) },
            { onConflict: "user_id" }
          )
          .select("updated_at")
          .single();
        if (settingsPushError) throw settingsPushError;
        nextSettings = {
          ...localSettings,
          updatedAt: Date.parse(pushedSettings.updated_at as string),
          pending: false,
        };
      }
    } else {
      const { data: pushedSettings, error: settingsPushError } = await supabase
        .from("settings")
        .upsert(
          { user_id: userId, data: settingsToData(localSettings) },
          { onConflict: "user_id" }
        )
        .select("updated_at")
        .single();
      if (settingsPushError) throw settingsPushError;
      nextSettings = {
        ...localSettings,
        updatedAt: Date.parse(pushedSettings.updated_at as string),
        pending: false,
      };
    }

    return {
      entries: merged,
      settings: nextSettings,
      sync: {
        lastSyncedAt: Date.now(),
        pending: pendingCount(merged, nextSettings),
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
  const { data, error } = await supabase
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
