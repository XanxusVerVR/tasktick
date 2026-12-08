import { useMemo, useState } from "react";
import type { EditorDraft, EntryDetails, Settings, WorkEntry } from "../../types";
import {
  buildCategoryOptions,
  buildContinueOptions,
  buildDetailProfile,
  buildTagPool,
  buildTitleHistory,
} from "../../lib/suggestions";
import {
  AUTO_STOP_HOURS,
  dayKeyOf,
  fmtDateTime,
  fmtDuration,
  fmtTime,
  fromInputDateTime,
  toInputDateTime,
} from "../../lib/time";
import { includesText, sameText } from "../../lib/text";
import { InlineAdd } from "../../components/InlineAdd";
import { Sheet } from "../../components/Sheet";
import { CategorySelect } from "./CategorySelect";
import { DetailFields } from "./DetailFields";
import { TitleCombobox } from "./TitleCombobox";
import { durationMs } from "../../lib/entries";
import { buildContinuedEntries, buildEntryFromForm, buildSegmentEntries } from "./entryForm";

type Props = {
  draft: EditorDraft;
  entries: WorkEntry[];
  settings: Settings;
  onSave: (entry: WorkEntry) => void;
  /** Saves a paused-and-resumed timer's entries, one per active stretch. */
  onSaveMany: (entries: WorkEntry[]) => void;
  onDelete?: (entry: WorkEntry) => void;
  onClose: () => void;
};

export function EntryEditor({
  draft,
  entries,
  settings,
  onSave,
  onSaveMany,
  onDelete,
  onClose,
}: Props) {
  const initial = draft.entry;
  const history = useMemo(() => buildTitleHistory(entries), [entries]);
  const tagPool = useMemo(() => buildTagPool(entries), [entries]);
  const categoryOptions = useMemo(
    () => buildCategoryOptions(entries, settings.categoryOptions),
    [entries, settings.categoryOptions]
  );

  const continueOptions = useMemo(
    () => (draft.fromTimer ? buildContinueOptions(entries, dayKeyOf(initial.start)) : []),
    [draft.fromTimer, entries, initial.start]
  );

  const [title, setTitle] = useState(initial.title);
  // New entries start on the most recent category; an existing entry keeps
  // what it has, so editing one without a category never invents one.
  const [category, setCategory] = useState(
    draft.mode === "new"
      ? initial.category ?? categoryOptions[0] ?? ""
      : initial.category ?? ""
  );
  const isNew = draft.mode === "new";
  const profile = useMemo(() => buildDetailProfile(entries, category), [entries, category]);
  // A new entry starts on what its category used last time; an edited one
  // keeps its own details.
  const [details, setDetails] = useState<EntryDetails>(
    () => initial.details ?? (isNew ? buildDetailProfile(entries, category).last : {})
  );
  // Once the details are changed by hand, picking another category keeps them.
  const [detailsTouched, setDetailsTouched] = useState(false);

  const changeCategory = (next: string) => {
    setCategory(next);
    if (isNew && !detailsTouched) setDetails(buildDetailProfile(entries, next).last);
  };

  const changeDetails = (next: EntryDetails) => {
    setDetails(next);
    setDetailsTouched(true);
  };

  const [tags, setTags] = useState<string[]>(initial.tags ?? []);
  const [note, setNote] = useState(initial.note ?? "");
  // Set when notes were taken on a paused-and-resumed timer: one per stretch.
  const [segmentNotes, setSegmentNotes] = useState(draft.segmentNotes);
  const [startInput, setStartInput] = useState(toInputDateTime(initial.start));
  const [endInput, setEndInput] = useState(toInputDateTime(initial.end));
  const [error, setError] = useState("");
  // Shown beside the Continue row, since a tap there never reaches Save.
  const [continueError, setContinueError] = useState("");

  const toggleTag = (tag: string) => {
    setTags((current) =>
      includesText(current, tag)
        ? current.filter((t) => !sameText(t, tag))
        : [...current, tag]
    );
  };

  const addTag = (tag: string) => {
    setTags((current) => (includesText(current, tag) ? current : [...current, tag]));
  };

  const segments = draft.segments;

  const continueFrom = (source: WorkEntry) => {
    // A single stretch uses the times as edited in the form; paused stretches
    // have no time inputs and keep their real times.
    let timed: EditorDraft = { ...draft, segmentNotes, entry: { ...draft.entry, note } };
    if (!segments) {
      const start = fromInputDateTime(startInput);
      const end = fromInputDateTime(endInput);
      if (start === null || end === null) {
        setContinueError("Start and end times are required.");
        return;
      }
      timed = { ...timed, entry: { ...timed.entry, start, end } };
    }
    const result = buildContinuedEntries(source, timed);
    if (result.ok) onSaveMany(result.entries);
    else setContinueError(result.error);
  };

  const handleSave = () => {
    if (segments) {
      const many = buildSegmentEntries(segments, { title, category, tags, note, segmentNotes, details });
      if (many.ok) onSaveMany(many.entries);
      else setError(many.error);
      return;
    }
    const result = buildEntryFromForm(draft, {
      title,
      category,
      tags,
      note,
      details,
      startInput,
      endInput,
    });
    if (result.ok) onSave(result.entry);
    else setError(result.error);
  };

  return (
    <Sheet
      title={draft.mode === "new" ? "What were you working on?" : "Edit entry"}
      onClose={onClose}
    >
      {draft.autoStopped === "limit" && (
        <div className="hint">
          Timer auto-stopped after {AUTO_STOP_HOURS} hours.
          {!segments && " Adjust the end time if it actually ended earlier."}
        </div>
      )}
      {draft.autoStopped === "paused" && (
        <div className="hint">
          Timer auto-stopped after being paused for {AUTO_STOP_HOURS} hours. Only the time before the pause is kept.
        </div>
      )}

      {continueOptions.length > 0 && (
        <div className="field">
          <label>Continue</label>
          <div className="chips">
            {continueOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                className="chip"
                onClick={() => continueFrom(option)}
              >
                {[option.title.trim(), option.category?.trim(), fmtDuration(durationMs(option))]
                  .filter(Boolean)
                  .join(" · ")}
              </button>
            ))}
          </div>
          {continueError && <div className="error">{continueError}</div>}
        </div>
      )}

      <div className="field">
        <label>{settings.categoryName?.trim() || "Category"} (required)</label>
        <CategorySelect
          value={category}
          options={categoryOptions}
          onChange={changeCategory}
        />
      </div>

      <DetailFields details={details} profile={profile} onChange={changeDetails} />

      <div className="field">
        <label>Work name (optional)</label>
        <TitleCombobox
          value={title}
          onChange={setTitle}
          history={history}
          onPick={(suggestion) => {
            changeCategory(suggestion.lastCategory);
          }}
          autoFocus={draft.mode === "new"}
        />
      </div>

      <div className="field">
        <label>Tags (optional)</label>
        {tags.length > 0 && (
          <div className="chips">
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="chip on"
                onClick={() => toggleTag(tag)}
              >
                {tag} ×
              </button>
            ))}
          </div>
        )}
        {tagPool.length > 0 && (
          <div className="chips">
            {tagPool.slice(0, 12).map((item) => (
              <button
                key={item.tag}
                type="button"
                className={`chip${includesText(tags, item.tag) ? " on" : ""}`}
                onClick={() => toggleTag(item.tag)}
              >
                {item.tag}
              </button>
            ))}
          </div>
        )}
        <InlineAdd placeholder="New tag" onAdd={addTag} />
      </div>

      <div className="field">
        <label>Note (optional)</label>
        {segments && segmentNotes ? (
          segments.map((segment, index) => {
            const range = `${fmtTime(segment.start)}–${fmtTime(segment.end)}`;
            return (
              <div key={segment.start} className="segment-note">
                <div className="muted small">{range}</div>
                <textarea
                  className="textarea"
                  rows={3}
                  aria-label={`Note for ${range}`}
                  value={segmentNotes[index]}
                  onChange={(event) =>
                    setSegmentNotes(segmentNotes.map((text, i) => (i === index ? event.target.value : text)))
                  }
                />
              </div>
            );
          })
        ) : (
          <textarea
            className="textarea"
            rows={3}
            value={note}
            placeholder="Anything worth remembering"
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </div>

      {segments ? (
        <div className="field">
          <label>Time (paused {segments.length - 1}×, saved as {segments.length} entries)</label>
          <ul className="segment-list">
            {segments.map((segment) => (
              <li key={segment.start}>
                {fmtDateTime(segment.start)}–{fmtTime(segment.end)} · {fmtDuration(segment.end - segment.start)}
              </li>
            ))}
          </ul>
          <div className="muted small">
            Duration: {fmtDuration(segments.reduce((sum, s) => sum + s.end - s.start, 0))}
          </div>
        </div>
      ) : (
        <>
          <div className="field-grid">
            <div className="field">
              <label>Start</label>
              <input
                className="input"
                type="datetime-local"
                step={1}
                value={startInput}
                onChange={(event) => setStartInput(event.target.value)}
              />
            </div>
            <div className="field">
              <label>End</label>
              <input
                className="input"
                type="datetime-local"
                step={1}
                value={endInput}
                onChange={(event) => setEndInput(event.target.value)}
              />
            </div>
          </div>

          <div className="muted small">
            Duration: {fmtDuration((fromInputDateTime(endInput) ?? 0) - (fromInputDateTime(startInput) ?? 0))}
          </div>
        </>
      )}

      {error && <div className="error">{error}</div>}

      <button type="button" className="btn primary" onClick={handleSave}>
        Save
      </button>
      {draft.mode === "edit" && onDelete && (
        <button
          type="button"
          className="btn danger"
          onClick={() => {
            if (confirm("Delete this entry?")) onDelete(initial);
          }}
        >
          Delete
        </button>
      )}
    </Sheet>
  );
}
