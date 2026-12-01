import type { SummaryRow } from "../../lib/summary";
import { fmtDuration } from "../../lib/time";
import { colorForLabel } from "./chartColors";

type Props = {
  rows: SummaryRow[];
  onSelect: (row: SummaryRow) => void;
};

export function ItemRankingBar({ rows, onSelect }: Props) {
  const max = rows.reduce((m, row) => Math.max(m, row.ms), 1);

  return (
    <div className="rank">
      {rows.map((row) => (
        <button
          key={row.key}
          type="button"
          className="rank-row"
          onClick={() => onSelect(row)}
          title={`${row.label} — ${fmtDuration(row.ms)}`}
        >
          <span className="rank-name">{row.label}</span>
          <span className="rank-track">
            <span
              className="rank-fill"
              style={{
                width: `${Math.max(2, (row.ms / max) * 100)}%`,
                background: colorForLabel(row.label),
              }}
            />
          </span>
          <span className="rank-val">{fmtDuration(row.ms)}</span>
        </button>
      ))}
    </div>
  );
}
