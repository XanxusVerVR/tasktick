import { describe, expect, it } from "vitest";
import { CHART_PALETTE, colorForLabel, colorsForLabels } from "./chartColors";

describe("colorForLabel", () => {
  it("always gives the same label the same palette colour", () => {
    for (const label of ["Docs", "Consulting", "", "很長的工作名稱 · 專案"]) {
      expect(colorForLabel(label)).toBe(colorForLabel(label));
      expect(CHART_PALETTE).toContain(colorForLabel(label));
    }
  });

  it("spreads labels over the palette", () => {
    const labels = Array.from({ length: 200 }, (_, i) => `Task ${i}`);
    const used = new Set(labels.map(colorForLabel));
    expect(used.size).toBe(CHART_PALETTE.length);
  });
});

describe("colorsForLabels", () => {
  it("gives every slice in one chart a different colour", () => {
    const labels = Array.from({ length: 11 }, (_, i) => `Task ${i}`);
    const colors = colorsForLabels(labels);
    expect(new Set(colors).size).toBe(labels.length);
  });

  it("keeps each label's colour when it does not collide", () => {
    const colors = colorsForLabels(["Docs", "Consulting", "Internal"]);
    expect(colors[0]).toBe(colorForLabel("Docs"));
    expect(colors[1]).toBe(colorForLabel("Consulting"));
    expect(colors[2]).toBe(colorForLabel("Internal"));
  });

  it("still assigns unique colours beyond the palette size", () => {
    const labels = Array.from({ length: 24 }, (_, i) => `Task ${i}`);
    const colors = colorsForLabels(labels);
    expect(new Set(colors).size).toBe(labels.length);
  });

  it("has no duplicate palette colours and wide hue spacing", () => {
    expect(new Set(CHART_PALETTE).size).toBe(CHART_PALETTE.length);
    const hues = CHART_PALETTE.map((color) => Number(color.match(/hsl\(([\d.]+)/)?.[1]));
    for (let i = 1; i < hues.length; i += 1) {
      expect(hues[i] - hues[i - 1]).toBeGreaterThanOrEqual(29);
    }
  });
});
