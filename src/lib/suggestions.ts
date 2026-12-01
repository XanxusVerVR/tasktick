import type { WorkEntry } from "../types";
import { DAY_MS } from "./time";
import { normKey } from "./summary";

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
