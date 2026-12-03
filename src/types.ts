export type WorkEntry = {
  id: string;
  title: string;
  category?: string;
  tags: string[];
  start: number;
  end: number;
  note?: string;
  updatedAt: number;
  deleted?: boolean;
  /** local-only: true when not yet confirmed by the server */
  pending?: boolean;
};

export type Settings = {
  categoryName: string;
  categoryOptions: string[];
  theme: "dark" | "light";
  mergeByCategory: boolean;
  includeNotes: boolean;
  includeTags: boolean;
  /** Settings format version; 2 made category the default presentation. */
  settingsVersion?: number;
  updatedAt?: number;
  pending?: boolean;
};

/**
 * The running timer. `startedAt` is the original start; `elapsedMs` is the
 * active time banked before the current segment, and `resumedAt` is when the
 * current segment began (null while paused).
 */
export type Running = {
  startedAt: number;
  elapsedMs: number;
  resumedAt: number | null;
};

/** What the entry editor sheet is opened with. */
export type EditorDraft = {
  mode: "new" | "edit";
  entry: WorkEntry;
  autoStopped?: boolean;
};

export type SyncState = {
  lastSyncedAt?: number;
  pending: number;
  error?: string;
};

export type PeriodType = "day" | "week" | "month" | "d90";

export type PeriodCursor = {
  day: string;
  week: string;
  month: string;
  d90: string;
};

export const DEFAULT_SETTINGS: Settings = {
  categoryName: "Project",
  categoryOptions: [],
  theme: "dark",
  mergeByCategory: true,
  includeNotes: false,
  includeTags: false,
  settingsVersion: 2,
};
