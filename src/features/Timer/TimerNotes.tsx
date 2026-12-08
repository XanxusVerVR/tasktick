import { useState, type KeyboardEvent } from "react";
import type { Running, TimerNotesPatch } from "../../types";
import { cleanLabel } from "../../lib/text";
import { noteTime } from "../../lib/timerNotes";

type Props = {
  running: Running;
  readOnly?: boolean;
  onChange: (patch: TimerNotesPatch) => void;
};

/**
 * Enter, but not the one that confirms an IME composition (e.g. Zhuyin).
 * Safari ends the composition first, leaving only keyCode 229 to tell.
 */
const isEnter = (event: KeyboardEvent) =>
  event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229;

/**
 * Timed notes taken while the timer runs. Every keystroke is kept on the
 * timer, so stopping, reloading or switching tabs never loses text.
 */
export function TimerNotes({ running, readOnly = false, onChange }: Props) {
  const notes = running.notes ?? [];
  const draft = running.noteDraft?.text ?? "";
  /** index of the note being edited */
  const [editing, setEditing] = useState<number | null>(null);

  const add = () => {
    const text = cleanLabel(draft);
    if (!text) return;
    onChange({ notes: [...notes, { at: Date.now(), text }], noteDraft: undefined });
  };

  const remove = (index: number) => {
    setEditing(null);
    onChange({ notes: notes.filter((_, i) => i !== index) });
  };

  const finishEdit = (index: number) => {
    if (cleanLabel(notes[index].text)) setEditing(null);
    else remove(index);
  };

  if (readOnly && notes.length === 0) return null;

  return (
    <div className="field timer-notes">
      <label htmlFor={readOnly ? undefined : "timer-note"}>Notes</label>
      {!readOnly && (
        <div className="inline-add">
          <input
            id="timer-note"
            className="input"
            type="text"
            aria-label="New note"
            placeholder="What's happening?"
            autoComplete="off"
            value={draft}
            onChange={(event) =>
              onChange({
                noteDraft: event.target.value ? { at: Date.now(), text: event.target.value } : undefined,
              })
            }
            onKeyDown={(event) => {
              if (isEnter(event)) add();
            }}
          />
          <button type="button" className="btn ghost small" onClick={add}>
            Add
          </button>
        </div>
      )}
      {notes.length > 0 && (
        <ul className="timer-note-list">
          {notes
            .map((note, index) => (
              <li key={index} className="timer-note">
                <time>{noteTime(note.at)}</time>
                {readOnly ? (
                  <span className="timer-note-text">{note.text}</span>
                ) : editing === index ? (
                  <input
                    className="input"
                    type="text"
                    aria-label="Edit note"
                    autoFocus
                    value={note.text}
                    onChange={(event) =>
                      onChange({
                        notes: notes.map((n, i) => (i === index ? { ...n, text: event.target.value } : n)),
                      })
                    }
                    onKeyDown={(event) => {
                      if (isEnter(event)) finishEdit(index);
                    }}
                    onBlur={() => finishEdit(index)}
                  />
                ) : (
                  <button type="button" className="timer-note-text" onClick={() => setEditing(index)}>
                    {note.text}
                  </button>
                )}
                {!readOnly && editing !== index && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete note: ${note.text}`}
                    onClick={() => remove(index)}
                  >
                    ×
                  </button>
                )}
              </li>
            ))
            .reverse()}
        </ul>
      )}
    </div>
  );
}
