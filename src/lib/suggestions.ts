import type { WorkEntry } from "../types";
import { DAY_MS } from "./time";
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
 * history, with the most recently used at the top. Falls back to the
 * configured category name when there are none at all.
 */
export function buildCategoryOptions(
  entries: WorkEntry[],
  configured: string[],
  fallback?: string
): string[] {
  const map = new Map<string, CategorySuggestion>();
  for (const raw of configured) {
    const category = raw.trim();
    if (!category) continue;
    map.set(normKey(category), { category, count: 0, lastUsedAt: 0 });
  }
  for (const item of buildCategoryHistory(entries)) {
    map.set(normKey(item.category), {
      category: item.category,
      count: item.count,
      lastUsedAt: item.lastUsedAt,
    });
  }
  if (map.size === 0) {
    const fallbackCategory = (fallback ?? "").trim();
    if (fallbackCategory) {
      map.set(normKey(fallbackCategory), {
        category: fallbackCategory,
        count: 0,
        lastUsedAt: 0,
      });
    }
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
