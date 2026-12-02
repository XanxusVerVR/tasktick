import type { WorkEntry } from "../types";
import { durationMs } from "../lib/entries";
import { fmtDateTime, fmtDuration, fmtTime } from "../lib/time";

const MAX_TAGS = 3;

type Props = {
  entry: WorkEntry;
  /** show the start date, not just the time */
  showDate?: boolean;
  /** hide tags and the note marker */
  compact?: boolean;
  /** makes the row a button; without it the row is static */
  onClick?: (entry: WorkEntry) => void;
  disabled?: boolean;
};

export function EntryRow({ entry, showDate = false, compact = false, onClick, disabled }: Props) {
  const content = (
    <>
      <div className="entry-main">
        <div className="entry-title">{entry.title}</div>
        <div className="entry-meta">
          {showDate ? fmtDateTime(entry.start) : fmtTime(entry.start)}–{fmtTime(entry.end)}
          {entry.category ? ` · ${entry.category}` : ""}
        </div>
        {!compact && entry.tags.length > 0 && (
          <div className="chips small-chips">
            {entry.tags.slice(0, MAX_TAGS).map((tag) => (
              <span key={tag} className="chip gray">
                {tag}
              </span>
            ))}
            {entry.tags.length > MAX_TAGS && (
              <span className="chip gray">+{entry.tags.length - MAX_TAGS}</span>
            )}
          </div>
        )}
      </div>
      <div className="entry-right">
        <span className="dur">{fmtDuration(durationMs(entry))}</span>
        {!compact && entry.note && (
          <span className="note-icon" title="Has a note">
            📝
          </span>
        )}
      </div>
    </>
  );

  if (!onClick) return <div className="entry-row static">{content}</div>;
  return (
    <button
      type="button"
      className="entry-row"
      onClick={() => onClick(entry)}
      disabled={disabled}
    >
      {content}
    </button>
  );
}
