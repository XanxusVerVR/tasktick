type Props = {
  label: string;
  on: boolean;
  onToggle: (next: boolean) => void;
};

/** A labelled on/off switch. */
export function SwitchLine({ label, on, onToggle }: Props) {
  return (
    <div className="switchline">
      <span>{label}</span>
      <button
        type="button"
        className={`switch${on ? " on" : ""}`}
        aria-label={label}
        aria-pressed={on}
        onClick={() => onToggle(!on)}
      />
    </div>
  );
}
