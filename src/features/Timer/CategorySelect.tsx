import { useState } from "react";
import { InlineAdd } from "../../components/InlineAdd";
import { sameText } from "../../lib/text";

type Props = {
  value: string;
  options: string[];
  onChange: (value: string) => void;
};

/** The option value that switches to typing a new category. */
const NEW_CATEGORY = "\u0000new";

/**
 * Category picker. A native select keeps it usable on iOS; options are
 * ordered by the caller, most recently used first. "New category…" opens a
 * text field for a category that is not in the list yet.
 */
export function CategorySelect({ value, options, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const list = value && !options.includes(value) ? [value, ...options] : options;

  const add = (category: string) => {
    // Reuse the existing spelling when the typed name is already an option.
    onChange(list.find((option) => sameText(option, category)) ?? category);
    setAdding(false);
  };

  return (
    <>
      <select
        className="input"
        value={adding ? NEW_CATEGORY : value}
        aria-label="Category"
        onChange={(event) => {
          const next = event.target.value;
          // Clear the value while typing, so saving before "Add" is refused
          // rather than keeping the previously selected category.
          setAdding(next === NEW_CATEGORY);
          onChange(next === NEW_CATEGORY ? "" : next);
        }}
      >
        <option value="">Select category</option>
        {list.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
        <option value={NEW_CATEGORY}>New category…</option>
      </select>
      {adding && <InlineAdd placeholder="New category" onAdd={add} />}
    </>
  );
}
