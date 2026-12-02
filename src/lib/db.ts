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
  const stored = await get<Partial<Settings>>(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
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

export function loadRunning(): Running | null {
  try {
    const raw = localStorage.getItem(RUNNING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Running;
    return typeof parsed.startedAt === "number" ? parsed : null;
  } catch {
    return null;
  }
}

export function persistRunning(running: Running | null): void {
  try {
    if (running) localStorage.setItem(RUNNING_KEY, JSON.stringify(running));
    else localStorage.removeItem(RUNNING_KEY);
  } catch {
    // storage may be unavailable (private mode); timer still works in memory
  }
}

export function loadReadOnly(): boolean {
  try {
    return localStorage.getItem(READ_ONLY_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistReadOnly(value: boolean): void {
  try {
    if (value) localStorage.setItem(READ_ONLY_KEY, "1");
    else localStorage.removeItem(READ_ONLY_KEY);
  } catch {
    // ignore
  }
}

export function applyTheme(theme: "dark" | "light"): void {
  document.documentElement.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "light" ? "#EEF1F6" : "#0B0F17");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}
