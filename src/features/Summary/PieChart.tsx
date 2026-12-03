import { useRef } from "react";
import {
  Chart as ChartJS,
  ArcElement,
  DoughnutController,
  Tooltip,
  Legend,
  type TooltipItem,
} from "chart.js";
import { Doughnut } from "react-chartjs-2";
import { entryCountLabel, type SummaryRow } from "../../lib/summary";
import { fmtDuration } from "../../lib/time";
import { colorsForLabels } from "./chartColors";

ChartJS.register(ArcElement, DoughnutController, Tooltip, Legend);

type Props = {
  rows: SummaryRow[];
  theme: "dark" | "light";
  onSelect: (row: SummaryRow) => void;
};

export function PieChart({ rows, theme, onSelect }: Props) {
  const chartRef = useRef<ChartJS<"doughnut">>(null);
  const colors = colorsForLabels(rows.map((row) => row.label));

  const data = {
    labels: rows.map((row) => row.label),
    datasets: [
      {
        data: rows.map((row) => Math.round(row.ms / 60000)),
        backgroundColor: colors,
        borderColor: theme === "dark" ? "#151A23" : "#FFFFFF",
        borderWidth: 2,
        hoverOffset: 6,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: true,
    cutout: "64%",
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: theme === "dark" ? "#262C36" : "#111827",
        titleColor: "#F9FAFB",
        bodyColor: "#F9FAFB",
        callbacks: {
          label: (ctx: TooltipItem<"doughnut">) => {
            const row = rows[ctx.dataIndex];
            return `${fmtDuration(row.ms)} (${entryCountLabel(row.count)})`;
          },
        },
      },
    },
  };

  return (
    <div className="pie-wrap">
      <div className="pie-canvas">
        <Doughnut
          ref={chartRef}
          data={data}
          options={options}
          onClick={(event) => {
            const chart = chartRef.current;
            if (!chart) return;
            const points = chart.getElementsAtEventForMode(
              event.nativeEvent as unknown as Event,
              "nearest",
              { intersect: true },
              true
            );
            if (points.length > 0) onSelect(rows[points[0].index]);
          }}
        />
      </div>
      <div className="legend">
        {rows.map((row, index) => (
          <button
            key={row.key}
            type="button"
            className="legend-row"
            onClick={() => onSelect(row)}
          >
            <span className="dot" style={{ background: colors[index] }} />
            <span className="legend-label">{row.label}</span>
            <span className="legend-val">{fmtDuration(row.ms)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
