/** Trim and collapse inner whitespace: how names, tags and options are stored. */
export function cleanLabel(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Comparison key: cleaned and lowercased; null/undefined become "". */
export function normKey(value: string | undefined | null): string {
  return cleanLabel(value ?? "").toLowerCase();
}

/** Case-insensitive equality, as used for tags and category options. */
export function sameText(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Does `list` contain `value`, ignoring case? */
export function includesText(list: readonly string[], value: string): boolean {
  return list.some((item) => sameText(item, value));
}
