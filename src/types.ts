/** The extra details an entry can carry; each holds any number of values. */
export const DETAIL_FIELDS = [
  { key: "location", label: "Location" },
  { key: "environment", label: "Environment" },
  { key: "client", label: "Client" },
  { key: "people", label: "People" },
  { key: "app", label: "App" },
  { key: "mode", label: "Mode" },
] as const;

export type DetailKey = (typeof DETAIL_FIELDS)[number]["key"];

/** Only fields with at least one value are kept. */
export type EntryDetails = Partial<Record<DetailKey, string[]>>;

export type WorkEntry = {
  id: string;
  title: string;
  category?: string;
  tags: string[];
  start: number;
  end: number;
  note?: string;
  details?: EntryDetails;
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

/** A stretch of active (unpaused) time, in real wall-clock time. */
export type Segment = { start: number; end: number };

/** A note taken while the timer runs; `at` is when it was written. */
export type TimerNote = { at: number; text: string };

/**
 * The running timer. `startedAt` is the original start; `segments` are the
 * finished active stretches, oldest first, and `resumedAt` is when the
 * current one began (null while paused). Paused gaps are never recorded as
 * work: stopping saves one entry per active stretch.
 */
export type Running = {
  startedAt: number;
  segments: Segment[];
  resumedAt: number | null;
  /** oldest first */
  notes?: TimerNote[];
  /** Text typed but not added yet; `at` is the last keystroke. */
  noteDraft?: TimerNote;
};

export type TimerNotesPatch = Pick<Running, "notes" | "noteDraft">;

/** What the entry editor sheet is opened with. */
export type EditorDraft = {
  mode: "new" | "edit";
  entry: WorkEntry;
  /** "limit": 8 hours of active time; "paused": paused for 8 hours. */
  autoStopped?: "limit" | "paused";
  /**
   * A paused-and-resumed timer: save one entry per stretch, sharing the
   * form's details. `entry.start`/`end` span the first to the last.
   */
  segments?: Segment[];
  /** Notes taken on a paused-and-resumed timer, one text per `segments` item. */
  segmentNotes?: string[];
  /** Opened by stopping the timer: offers Continue. */
  fromTimer?: true;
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
