import { describe, expect, it } from "vitest";
import { CHART_PALETTE, colorForLabel } from "./chartColors";

describe("colorForLabel", () => {
  it("always gives the same label the same palette colour", () => {
    for (const label of ["Docs", "Client A", "", "很長的工作名稱 · 專案"]) {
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
