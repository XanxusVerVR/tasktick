import { useMemo, useState } from "react";
import type { EditorDraft, Settings, WorkEntry } from "../../types";
import { buildTagPool, buildTitleHistory } from "../../lib/suggestions";
import {
  AUTO_STOP_HOURS,
  fmtDuration,
  fromInputDateTime,
  toInputDateTime,
} from "../../lib/time";
import { cleanLabel, includesText, sameText } from "../../lib/text";
import { InlineAdd } from "../../components/InlineAdd";
import { Sheet } from "../../components/Sheet";
import { TitleCombobox } from "./TitleCombobox";

type Props = {
  draft: EditorDraft;
  entries: WorkEntry[];
  settings: Settings;
  onSave: (entry: WorkEntry) => void;
  onDelete?: (entry: WorkEntry) => void;
  onClose: () => void;
};

export function EntryEditor({
  draft,
  entries,
  settings,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const initial = draft.entry;
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState(initial.category ?? "");
  const [tags, setTags] = useState<string[]>(initial.tags ?? []);
  const [note, setNote] = useState(initial.note ?? "");
  const [startInput, setStartInput] = useState(toInputDateTime(initial.start));
  const [endInput, setEndInput] = useState(toInputDateTime(initial.end));
  const [error, setError] = useState("");

  const history = useMemo(() => buildTitleHistory(entries), [entries]);
  const tagPool = useMemo(() => buildTagPool(entries), [entries]);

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

  const handleSave = () => {
    const trimmed = cleanLabel(title);
    if (!trimmed) {
      setError("Work name is required.");
      return;
    }
    const start = fromInputDateTime(startInput);
    const end = fromInputDateTime(endInput);
    if (
      start === null ||
      end === null ||
      !Number.isFinite(start) ||
      !Number.isFinite(end)
    ) {
      setError("Start and end times are required.");
      return;
    }
    if (end <= start) {
      setError("End must be after start.");
      return;
    }
    onSave({
      ...initial,
      id: draft.mode === "new" ? crypto.randomUUID() : initial.id,
      title: trimmed,
      category: category.trim() || undefined,
      tags,
      note: note.trim() || undefined,
      start,
      end,
      updatedAt: Date.now(),
      deleted: false,
      pending: true,
    });
  };

  return (
    <Sheet
      title={draft.mode === "new" ? "What were you working on?" : "Edit entry"}
      onClose={onClose}
    >
      {draft.autoStopped && (
        <div className="hint">
          Timer auto-stopped after {AUTO_STOP_HOURS} hours. Adjust the end time if it actually ended earlier.
        </div>
      )}

      <div className="field">
        <label>Work name</label>
        <TitleCombobox
          value={title}
          onChange={setTitle}
          history={history}
          onPick={(suggestion) => {
            setCategory(suggestion.lastCategory);
          }}
          autoFocus={draft.mode === "new"}
        />
      </div>

      <div className="field">
        <label>{settings.categoryName} (optional)</label>
        <input
          className="input"
          type="text"
          value={category}
          placeholder={settings.categoryName}
          onChange={(event) => setCategory(event.target.value)}
        />
        {settings.categoryOptions.length > 0 && (
          <div className="chips">
            {settings.categoryOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`chip${sameText(category, option) ? " on" : ""}`}
                onClick={() => setCategory(option)}
              >
                {option}
              </button>
            ))}
          </div>
        )}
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
        <textarea
          className="textarea"
          rows={3}
          value={note}
          placeholder="Anything worth remembering"
          onChange={(event) => setNote(event.target.value)}
        />
      </div>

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
