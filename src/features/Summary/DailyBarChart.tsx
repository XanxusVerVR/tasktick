import { useRef } from "react";
import {
  Chart as ChartJS,
  BarController,
  LineController,
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  type ChartData,
  type Plugin,
  type TooltipItem,
} from "chart.js";
import { Chart } from "react-chartjs-2";
import type { Bucket } from "../../lib/period";
import { fmtDuration, fmtHours } from "../../lib/time";
import { entryCountLabel } from "../../lib/summary";

ChartJS.register(
  BarController,
  LineController,
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend
);

/** Bars for the totals plus a trend line over them. */
type MixedType = "bar" | "line";

type Props = {
  buckets: Bucket[];
  valuesMs: number[];
  counts: number[];
  theme: "dark" | "light";
  onSelect: (index: number) => void;
};

export function DailyBarChart({ buckets, valuesMs, counts, theme, onSelect }: Props) {
  const chartRef = useRef<ChartJS<MixedType>>(null);
  const muted = theme === "dark" ? "#9CA3AF" : "#6B7280";
  const grid = theme === "dark" ? "#262C36" : "#E5E7EB";


  const valueLabels: Plugin<MixedType> = {
    id: "tasktick-value-labels",
    afterDatasetsDraw(chart) {
      if (buckets.length > 15) return;
      const meta = chart.getDatasetMeta(0);
      const ctx = chart.ctx;
      ctx.save();
      ctx.fillStyle = muted;
      ctx.font = "10px -apple-system, Helvetica, Arial, sans-serif";
      ctx.textAlign = "center";
      meta.data.forEach((bar, index) => {
        const text = fmtHours(valuesMs[index] ?? 0);
        ctx.fillText(text, bar.x, bar.y - 6);
      });
      ctx.restore();
    },
  };

  const data: ChartData<MixedType, number[], string> = {
    labels: buckets.map((bucket) => bucket.label),
    datasets: [
      {
        type: "bar",
        label: "Hours",
        data: valuesMs.map((ms) => Number(fmtHours(ms))),
        backgroundColor: theme === "dark" ? "#60A5FA" : "#3B82F6",
        borderRadius: 4,
        maxBarThickness: 22,
      },
      {
        type: "line",
        label: "Trend",
        data: valuesMs.map((ms) => Number(fmtHours(ms))),
        borderColor: "#F59E0B",
        backgroundColor: "#F59E0B",
        tension: 0.3,
        pointRadius: 2,
        pointBackgroundColor: "#F59E0B",
        borderWidth: 2,
        fill: false,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index" as const, intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: theme === "dark" ? "#262C36" : "#111827",
        titleColor: "#F9FAFB",
        bodyColor: "#F9FAFB",
        filter: (item: TooltipItem<MixedType>) => item.datasetIndex === 0,
        callbacks: {
          title: (items: TooltipItem<MixedType>[]) => {
            const index = items[0]?.dataIndex ?? 0;
            const bucket = buckets[index];
            return bucket ? bucket.label : "";
          },
          label: (ctx: TooltipItem<MixedType>) => {
            const index = ctx.dataIndex;
            return [
              `${fmtDuration(valuesMs[index] ?? 0)}`,
              entryCountLabel(counts[index] ?? 0),
            ];
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: muted, font: { size: 10 }, maxRotation: 0, autoSkip: true },
      },
      y: {
        beginAtZero: true,
        grid: { color: grid },
        ticks: {
          color: muted,
          font: { size: 10 },
          callback: (value: string | number) => `${value}h`,
        },
      },
    },
  };

  return (
    <div className="bar-canvas">
      <Chart
        ref={chartRef}
        type="bar"
        data={data}
        options={options}
        plugins={[valueLabels]}
        onClick={(event) => {
          const chart = chartRef.current;
          if (!chart) return;
          const points = chart.getElementsAtEventForMode(
            event.nativeEvent as unknown as Event,
            "nearest",
            { intersect: true },
            true
          );
          if (points.length > 0) onSelect(points[0].index);
        }}
      />
    </div>
  );
}
