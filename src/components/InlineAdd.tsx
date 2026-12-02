import { useState } from "react";
import { cleanLabel } from "../lib/text";

type Props = {
  placeholder: string;
  /** called with the cleaned, non-empty value; the input is then cleared */
  onAdd: (value: string) => void;
};

/** A text field with an Add button; Enter also adds. */
export function InlineAdd({ placeholder, onAdd }: Props) {
  const [value, setValue] = useState("");

  const add = () => {
    const clean = cleanLabel(value);
    if (!clean) return;
    onAdd(clean);
    setValue("");
  };

  return (
    <div className="inline-add">
      <input
        className="input"
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add();
          }
        }}
      />
      <button type="button" className="btn ghost small" onClick={add}>
        Add
      </button>
    </div>
  );
}
