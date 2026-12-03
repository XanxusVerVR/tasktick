import { DETAIL_FIELDS, type DetailKey, type EntryDetails } from "../types";
import { cleanLabel, includesText, sameText } from "./text";

/**
 * Details as stored: known fields only, each a list of cleaned, distinct
 * (ignoring case) values; empty fields are dropped. Undefined when nothing
 * is left. Accepts anything, since it also reads the server and backups.
 */
export function cleanDetails(raw: unknown): EntryDetails | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const details: EntryDetails = {};
  for (const { key } of DETAIL_FIELDS) {
    const values = source[key];
    if (!Array.isArray(values)) continue;
    const clean: string[] = [];
    for (const value of values) {
      if (typeof value !== "string") continue;
      const label = cleanLabel(value);
      if (label && !includesText(clean, label)) clean.push(label);
    }
    if (clean.length > 0) details[key] = clean;
  }
  return Object.keys(details).length > 0 ? details : undefined;
}

/** Select or unselect one value of a field, ignoring case. */
export function toggleDetail(details: EntryDetails, key: DetailKey, value: string): EntryDetails {
  const current = details[key] ?? [];
  const next = includesText(current, value)
    ? current.filter((item) => !sameText(item, value))
    : [...current, value];
  const { [key]: _, ...rest } = details;
  return next.length > 0 ? { ...rest, [key]: next } : rest;
}
