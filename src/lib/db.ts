import { get, set } from "idb-keyval";
import type { Running, Settings, SyncState, WorkEntry } from "../types";
import { DEFAULT_SETTINGS } from "../types";

const ENTRIES_KEY = "tasktick:entries";
const SETTINGS_KEY = "tasktick:settings";
const SYNC_KEY = "tasktick:sync";
const RUNNING_KEY = "tasktick-running";
const THEME_KEY = "tasktick-theme";
const READ_ONLY_KEY = "tasktick-readonly";

export async function loadEntries(): Promise<WorkEntry[]> {
  return ((await get<WorkEntry[]>(ENTRIES_KEY)) ?? []).filter(
    (entry) => entry && typeof entry.id === "string"
  );
}

export async function persistEntries(entries: WorkEntry[]): Promise<void> {
  await set(ENTRIES_KEY, entries);
}

export async function loadSettings(): Promise<Settings> {
  const stored = (await get<Partial<Settings>>(SETTINGS_KEY)) ?? {};
  // Old settings always had mergeByCategory false; v2 defaults to category.
  const version = stored.settingsVersion ?? 1;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    mergeByCategory:
      version < 2
        ? true
        : stored.mergeByCategory ?? DEFAULT_SETTINGS.mergeByCategory,
    settingsVersion: 2,
  };
}

export async function persistSettings(settings: Settings): Promise<void> {
  await set(SETTINGS_KEY, settings);
}

export async function loadSyncState(): Promise<SyncState> {
  return (await get<SyncState>(SYNC_KEY)) ?? { pending: 0 };
}

export async function persistSyncState(state: SyncState): Promise<void> {
  await set(SYNC_KEY, state);
}

/**
 * localStorage can throw (private mode, quota, disabled storage).
 * These small device-local flags then just don't persist; the app keeps working.
 */
const local = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null): void {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // ignore: see above
    }
  },
};

export function loadRunning(): Running | null {
  const raw = local.get(RUNNING_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Running> & { paused?: boolean };
    if (typeof parsed.startedAt !== "number") return null;
    // Timers stored by the previous version have no pause fields: treat them
    // as one uninterrupted segment starting at `startedAt`.
    const elapsedMs =
      typeof parsed.elapsedMs === "number" && Number.isFinite(parsed.elapsedMs)
        ? parsed.elapsedMs
        : 0;
    const resumedAt =
      parsed.resumedAt === null || parsed.paused === true
        ? null
        : typeof parsed.resumedAt === "number"
          ? parsed.resumedAt
          : parsed.startedAt;
    return { startedAt: parsed.startedAt, elapsedMs, resumedAt };
  } catch {
    return null;
  }
}

export function persistRunning(running: Running | null): void {
  local.set(RUNNING_KEY, running ? JSON.stringify(running) : null);
}

export function loadReadOnly(): boolean {
  return local.get(READ_ONLY_KEY) === "1";
}

export function persistReadOnly(value: boolean): void {
  local.set(READ_ONLY_KEY, value ? "1" : null);
}

export function applyTheme(theme: "dark" | "light"): void {
  document.documentElement.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "light" ? "#EEF1F6" : "#0B0F17");
  local.set(THEME_KEY, theme);
}
