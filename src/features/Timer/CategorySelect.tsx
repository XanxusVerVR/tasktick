type Props = {
  value: string;
  options: string[];
  onChange: (value: string) => void;
};

/**
 * Category picker. A native select keeps it usable on iOS; options are
 * ordered by the caller, most recently used first.
 */
export function CategorySelect({ value, options, onChange }: Props) {
  const list = value && !options.includes(value) ? [value, ...options] : options;

  return (
    <select
      className="input"
      value={value}
      aria-label="Category"
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Select category</option>
      {list.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}
