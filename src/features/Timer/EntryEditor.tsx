import { useMemo, useState } from "react";
import type { Settings, WorkEntry } from "../../types";
import { buildTagPool, buildTitleHistory } from "../../lib/suggestions";
import { fmtDuration, fromInputDateTime, toInputDateTime } from "../../lib/time";
import { TitleCombobox } from "./TitleCombobox";

export type EditorDraft = {
  mode: "new" | "edit";
  entry: WorkEntry;
  autoStopped?: boolean;
};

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
  const [newTag, setNewTag] = useState("");
  const [error, setError] = useState("");

  const history = useMemo(() => buildTitleHistory(entries), [entries]);
  const tagPool = useMemo(() => buildTagPool(entries), [entries]);

  const toggleTag = (tag: string) => {
    setTags((current) => {
      const exists = current.some((t) => t.toLowerCase() === tag.toLowerCase());
      if (exists) {
        return current.filter((t) => t.toLowerCase() !== tag.toLowerCase());
      }
      return [...current, tag];
    });
  };

  const addTag = () => {
    const clean = newTag.trim().replace(/\s+/g, " ");
    if (!clean) return;
    if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setNewTag("");
      return;
    }
    setTags((current) => [...current, clean]);
    setNewTag("");
  };

  const handleSave = () => {
    const trimmed = title.trim().replace(/\s+/g, " ");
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
    <div className="overlay" role="dialog" aria-modal="true">
      <div className="sheet">
        <div className="sheet-handle" />
        <div className="sheet-head">
          <h3>{draft.mode === "new" ? "What were you working on?" : "Edit entry"}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {draft.autoStopped && (
          <div className="hint">
            Timer auto-stopped after 8 hours. Adjust the end time if it actually ended earlier.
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
                  className={`chip${category.toLowerCase() === option.toLowerCase() ? " on" : ""}`}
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
                  className={`chip${tags.some((t) => t.toLowerCase() === item.tag.toLowerCase()) ? " on" : ""}`}
                  onClick={() => toggleTag(item.tag)}
                >
                  {item.tag}
                </button>
              ))}
            </div>
          )}
          <div className="inline-add">
            <input
              className="input"
              type="text"
              value={newTag}
              placeholder="New tag"
              onChange={(event) => setNewTag(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addTag();
                }
              }}
            />
            <button type="button" className="btn ghost small" onClick={addTag}>
              Add
            </button>
          </div>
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
      </div>
    </div>
  );
}
