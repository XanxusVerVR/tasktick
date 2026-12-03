import type { EditorDraft, WorkEntry } from "../../types";
import { fromInputDateTime } from "../../lib/time";
import { cleanLabel } from "../../lib/text";

/** What the editor's fields hold, as typed. */
export type EntryForm = {
  title: string;
  category: string;
  tags: string[];
  note: string;
  /** datetime-local values, GMT+8 */
  startInput: string;
  endInput: string;
};

export type EntryFormResult = { ok: true; entry: WorkEntry } | { ok: false; error: string };

/**
 * Validate the form and build the entry to save. The work name is optional;
 * the category is required. New entries get a fresh id; every saved entry is
 * pending until the server confirms it.
 */
export function buildEntryFromForm(
  draft: EditorDraft,
  form: EntryForm,
  now: number = Date.now(),
  newId: () => string = () => crypto.randomUUID()
): EntryFormResult {
  const category = cleanLabel(form.category);
  if (!category) return { ok: false, error: "Category is required." };

  const title = cleanLabel(form.title);

  const start = fromInputDateTime(form.startInput);
  const end = fromInputDateTime(form.endInput);
  if (start === null || end === null) {
    return { ok: false, error: "Start and end times are required." };
  }
  if (end <= start) return { ok: false, error: "End must be after start." };

  return {
    ok: true,
    entry: {
      ...draft.entry,
      id: draft.mode === "new" ? newId() : draft.entry.id,
      title,
      category,
      tags: form.tags,
      note: form.note.trim() || undefined,
      start,
      end,
      updatedAt: now,
      deleted: false,
      pending: true,
    },
  };
}
