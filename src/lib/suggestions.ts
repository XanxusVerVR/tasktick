import { DETAIL_FIELDS, type DetailKey, type EntryDetails, type WorkEntry } from "../types";
import { DAY_MS, dayKeyOf } from "./time";
import { byStartDesc } from "./entries";
import { normKey } from "./text";

export type TitleSuggestion = {
  title: string;
  count: number;
  /** uses in the last 30 days; drives ranking, not the displayed total */
  recentCount: number;
  lastCategory: string;
  lastUsedAt: number;
};

export function buildTitleHistory(
  entries: WorkEntry[],
  now = Date.now()
): TitleSuggestion[] {
  const recentFrom = now - 30 * DAY_MS;
  const map = new Map<string, TitleSuggestion>();
  for (const entry of entries) {
    if (entry.deleted || !entry.title.trim()) continue;
    const key = normKey(entry.title);
    const current = map.get(key) ?? {
      title: entry.title.trim(),
      count: 0,
      recentCount: 0,
      lastCategory: "",
      lastUsedAt: 0,
    };
    current.count += 1;
    if (entry.start >= recentFrom) current.recentCount += 1;
    if (entry.start >= current.lastUsedAt) {
      current.lastUsedAt = entry.start;
      current.title = entry.title.trim();
      current.lastCategory = entry.category?.trim() ?? "";
    }
    map.set(key, current);
  }
  return [...map.values()].sort(
    (a, b) =>
      b.recentCount - a.recentCount ||
      b.count - a.count ||
      b.lastUsedAt - a.lastUsedAt
  );
}

export function filterSuggestions(
  history: TitleSuggestion[],
  query: string,
  limit = 10
): TitleSuggestion[] {
  const q = normKey(query);
  if (!q) return history.slice(0, limit);
  const scored = history
    .map((item) => {
      const key = normKey(item.title);
      let score = 3;
      if (key === q) score = 0;
      else if (key.startsWith(q)) score = 1;
      else if (key.includes(q)) score = 2;
      return { item, score };
    })
    .filter(({ score }) => score < 3)
    .sort(
      (a, b) =>
        a.score - b.score ||
        b.item.recentCount - a.item.recentCount ||
        b.item.count - a.item.count ||
        b.item.lastUsedAt - a.item.lastUsedAt
    );
  return scored.slice(0, limit).map(({ item }) => item);
}

export type TagSuggestion = { tag: string; count: number };

export type CategorySuggestion = {
  category: string;
  count: number;
  lastUsedAt: number;
};

/** Categories seen in entries, newest use first. */
export function buildCategoryHistory(entries: WorkEntry[]): CategorySuggestion[] {
  const map = new Map<string, CategorySuggestion>();
  for (const entry of entries) {
    if (entry.deleted) continue;
    const category = entry.category?.trim();
    if (!category) continue;
    const key = normKey(category);
    const current = map.get(key) ?? { category, count: 0, lastUsedAt: 0 };
    current.count += 1;
    if (entry.start >= current.lastUsedAt) {
      current.lastUsedAt = entry.start;
      current.category = category;
    }
    map.set(key, current);
  }
  return [...map.values()].sort(
    (a, b) =>
      b.lastUsedAt - a.lastUsedAt ||
      b.count - a.count ||
      a.category.localeCompare(b.category)
  );
}

/**
 * The category dropdown's options: configured options plus categories from
 * history, with the most recently used at the top. Empty when there are
 * none; the dropdown then offers only "New category".
 */
export function buildCategoryOptions(entries: WorkEntry[], configured: string[]): string[] {
  const map = new Map<string, CategorySuggestion>();
  for (const raw of configured) {
    const category = raw.trim();
    if (!category) continue;
    map.set(normKey(category), { category, count: 0, lastUsedAt: 0 });
  }
  for (const item of buildCategoryHistory(entries)) {
    map.set(normKey(item.category), item);
  }
  return [...map.values()]
    .sort(
      (a, b) =>
        b.lastUsedAt - a.lastUsedAt ||
        b.count - a.count ||
        a.category.localeCompare(b.category)
    )
    .map((item) => item.category);
}

export function buildTagPool(entries: WorkEntry[]): TagSuggestion[] {
  const map = new Map<string, TagSuggestion>();
  for (const entry of entries) {
    if (entry.deleted) continue;
    for (const raw of entry.tags) {
      const tag = raw.trim();
      if (!tag) continue;
      const key = tag.toLowerCase();
      const current = map.get(key) ?? { tag, count: 0 };
      current.count += 1;
      map.set(key, current);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export type DetailProfile = {
  /** fields used in the category's recent entries, in DETAIL_FIELDS order */
  shown: DetailKey[];
  /** the category's newest details, to fill in a new entry */
  last: EntryDetails;
  /** values to offer per field: most used in the category, then anywhere */
  options: Record<DetailKey, string[]>;
};

/** Count values per field, keeping the newest spelling of each. */
function countValues(entries: readonly WorkEntry[], key: DetailKey): Map<string, { value: string; count: number }> {
  const map = new Map<string, { value: string; count: number }>();
  for (const entry of entries) {
    for (const raw of entry.details?.[key] ?? []) {
      const value = raw.trim();
      if (!value) continue;
      const norm = normKey(value);
      const current = map.get(norm) ?? { value, count: 0 };
      current.count += 1;
      map.set(norm, current);
    }
  }
  return map;
}

const byCount = (a: { value: string; count: number }, b: { value: string; count: number }) =>
  b.count - a.count || a.value.localeCompare(b.value);

/**
 * What the details part of the form learns from history: which fields the
 * category uses (its newest `window` entries), what it used last time, and
 * which values to offer.
 */
export function buildDetailProfile(
  entries: WorkEntry[],
  category: string,
  window = 20,
  limit = 12
): DetailProfile {
  const live = entries.filter((entry) => !entry.deleted).sort((a, b) => b.start - a.start);
  const key = normKey(category);
  const recent = key
    ? live.filter((entry) => normKey(entry.category) === key).slice(0, window)
    : [];

  const shown = DETAIL_FIELDS.map((field) => field.key).filter((field) =>
    recent.some((entry) => (entry.details?.[field]?.length ?? 0) > 0)
  );

  const options = {} as Record<DetailKey, string[]>;
  for (const { key: field } of DETAIL_FIELDS) {
    const local = [...countValues(recent, field).values()].sort(byCount);
    const seen = new Set(local.map((item) => normKey(item.value)));
    const global = [...countValues(live, field).values()]
      .filter((item) => !seen.has(normKey(item.value)))
      .sort(byCount);
    options[field] = [...local, ...global].slice(0, limit).map((item) => item.value);
  }

  return { shown, last: recent[0]?.details ?? {}, options };
}

/**
 * Entries to continue from on `dayKey` (GMT+8): one per work name and
 * category, the latest of each, newest first. Deleted and category-less
 * entries are left out, since every new entry needs a category.
 */
export function buildContinueOptions(entries: WorkEntry[], dayKey: string): WorkEntry[] {
  const latest = new Map<string, WorkEntry>();
  for (const entry of entries) {
    const category = normKey(entry.category);
    if (entry.deleted || !category || dayKeyOf(entry.start) !== dayKey) continue;
    const key = `${normKey(entry.title)}\u0000${category}`;
    const seen = latest.get(key);
    if (!seen || entry.start > seen.start) latest.set(key, entry);
  }
  return [...latest.values()].sort(byStartDesc);
}
