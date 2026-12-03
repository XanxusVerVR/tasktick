import { useState } from "react";
import { DETAIL_FIELDS, type DetailKey, type EntryDetails } from "../../types";
import type { DetailProfile } from "../../lib/suggestions";
import { toggleDetail } from "../../lib/details";
import { includesText, sameText } from "../../lib/text";
import { InlineAdd } from "../../components/InlineAdd";

type Props = {
  details: EntryDetails;
  profile: DetailProfile;
  onChange: (details: EntryDetails) => void;
};

/**
 * One row of tap-to-toggle values per field the category uses, plus any
 * field that already has a value; the rest wait behind "More fields".
 * Every field takes any number of values.
 */
export function DetailFields({ details, profile, onChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  // Fields whose "+" was tapped; a field with nothing to pick types right away.
  const [adding, setAdding] = useState<DetailKey[]>([]);
  const visible = DETAIL_FIELDS.filter(
    ({ key }) => expanded || profile.shown.includes(key) || (details[key]?.length ?? 0) > 0
  );

  const add = (key: DetailKey, raw: string) => {
    if (includesText(details[key] ?? [], raw)) return;
    // Reuse the known spelling when the typed value is already an option.
    const value = profile.options[key].find((option) => sameText(option, raw)) ?? raw;
    onChange(toggleDetail(details, key, value));
  };

  return (
    <>
      {visible.map(({ key, label }) => {
        const selected = details[key] ?? [];
        const values = [
          ...profile.options[key],
          ...selected.filter((value) => !includesText(profile.options[key], value)),
        ];
        return (
          <div key={key} className="field detail-field">
            <label>{label}</label>
            {values.length > 0 && (
              <div className="chips">
                {values.map((value) => {
                  const on = includesText(selected, value);
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`chip detail-chip${on ? " on" : ""}`}
                      aria-pressed={on}
                      aria-label={`${label}: ${value}`}
                      onClick={() => onChange(toggleDetail(details, key, value))}
                    >
                      {value}
                    </button>
                  );
                })}
                {!adding.includes(key) && (
                  <button
                    type="button"
                    className="chip gray detail-chip"
                    aria-label={`Add ${label.toLowerCase()}`}
                    onClick={() => setAdding((current) => [...current, key])}
                  >
                    +
                  </button>
                )}
              </div>
            )}
            {(values.length === 0 || adding.includes(key)) && (
              <InlineAdd placeholder={`New ${label.toLowerCase()}`} onAdd={(value) => add(key, value)} />
            )}
          </div>
        );
      })}
      {visible.length < DETAIL_FIELDS.length && (
        <button type="button" className="btn ghost small more-fields" onClick={() => setExpanded(true)}>
          More fields
        </button>
      )}
    </>
  );
}
