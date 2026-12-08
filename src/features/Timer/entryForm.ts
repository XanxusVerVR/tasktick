import type { EditorDraft, EntryDetails, Segment, WorkEntry } from "../../types";
import { cleanDetails } from "../../lib/details";
import { fromInputDateTime } from "../../lib/time";
import { cleanLabel } from "../../lib/text";

/** What the editor's fields hold, as typed. */
export type EntryForm = {
  title: string;
  category: string;
  tags: string[];
  note: string;
  details: EntryDetails;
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
      details: cleanDetails(form.details),
      start,
      end,
      updatedAt: now,
      deleted: false,
      pending: true,
    },
  };
}

export type EntriesFormResult = { ok: true; entries: WorkEntry[] } | { ok: false; error: string };

/**
 * For a paused-and-resumed timer: one new entry per active stretch, each with
 * the form's details and its own real start and end. The form's time inputs
 * are not used. `segmentNotes`, when given, replaces the shared note.
 */
export function buildSegmentEntries(
  segments: Segment[],
  form: Omit<EntryForm, "startInput" | "endInput"> & { segmentNotes?: string[] },
  now: number = Date.now(),
  newId: () => string = () => crypto.randomUUID()
): EntriesFormResult {
  const category = cleanLabel(form.category);
  if (!category) return { ok: false, error: "Category is required." };
  const title = cleanLabel(form.title);
  const noteFor = (index: number) =>
    (form.segmentNotes ? form.segmentNotes[index] : form.note)?.trim() || undefined;
  const details = cleanDetails(form.details);
  return {
    ok: true,
    entries: segments.map((segment, index) => ({
      id: newId(),
      title,
      category,
      tags: form.tags,
      note: noteFor(index),
      details,
      start: segment.start,
      end: segment.end,
      updatedAt: now,
      deleted: false,
      pending: true,
    })),
  };
}

/**
 * Continue `source`: the same work name, category, tags, note and details on
 * the stopped timer's time, one new entry per active stretch. Notes on the
 * draft itself win; the source's note is copied only when there are none.
 */
export function buildContinuedEntries(
  source: WorkEntry,
  draft: EditorDraft,
  now: number = Date.now(),
  newId: () => string = () => crypto.randomUUID()
): EntriesFormResult {
  const spans = draft.segments ?? [{ start: draft.entry.start, end: draft.entry.end }];
  if (spans.some((span) => span.end <= span.start)) {
    return { ok: false, error: "End must be after start." };
  }
  // Cleaned like a regular save, so imported or older entries copy tidily.
  const title = cleanLabel(source.title);
  const category = cleanLabel(source.category ?? "") || undefined;
  const ownNotes = spans.map(
    (_, index) =>
      (draft.segmentNotes ? draft.segmentNotes[index] : draft.entry.note)?.trim() || undefined
  );
  const hasOwnNotes = ownNotes.some(Boolean);
  const sourceNote = source.note?.trim() || undefined;
  const details = cleanDetails(source.details);
  return {
    ok: true,
    entries: spans.map((span, index) => ({
      id: newId(),
      title,
      category,
      tags: [...source.tags],
      note: hasOwnNotes ? ownNotes[index] : sourceNote,
      details,
      start: span.start,
      end: span.end,
      updatedAt: now,
      deleted: false,
      pending: true,
    })),
  };
}
