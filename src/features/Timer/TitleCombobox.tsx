import { useEffect, useRef, useState } from "react";
import type { TitleSuggestion } from "../../lib/suggestions";
import { filterSuggestions } from "../../lib/suggestions";

type Props = {
  value: string;
  onChange: (value: string) => void;
  history: TitleSuggestion[];
  onPick: (suggestion: TitleSuggestion) => void;
  autoFocus?: boolean;
};

export function TitleCombobox({
  value,
  onChange,
  history,
  onPick,
  autoFocus,
}: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const list = filterSuggestions(history, value, 10);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const choose = (suggestion: TitleSuggestion) => {
    onChange(suggestion.title);
    onPick(suggestion);
    setOpen(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || list.length === 0) {
      if (event.key === "ArrowDown") {
        setOpen(true);
        event.preventDefault();
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => (current + 1) % list.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => (current - 1 + list.length) % list.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(list[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="combobox">
      <input
        ref={inputRef}
        className="input"
        type="text"
        value={value}
        placeholder="Work name"
        onChange={(event) => {
          onChange(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => {
          setActive(0);
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={handleKeyDown}
        autoComplete="off"
        autoCapitalize="off"
      />
      {open && list.length > 0 && (
        <div className="suggest" role="listbox">
          {list.map((item, index) => (
            <button
              key={`${item.title}-${index}`}
              type="button"
              role="option"
              aria-selected={index === active}
              className={`suggest-row${index === active ? " hit" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}
              onMouseEnter={() => setActive(index)}
            >
              <span className="suggest-title">{item.title}</span>
              <span className="suggest-meta">
                {item.lastCategory ? `${item.lastCategory} · ` : ""}
                {item.count}×
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
