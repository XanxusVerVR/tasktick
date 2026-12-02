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
  updatedAt?: number;
  pending?: boolean;
};

export type Running = { startedAt: number };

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
  mergeByCategory: false,
  includeNotes: false,
  includeTags: false,
};
