/**
 * A wide, high-contrast palette: hues spaced evenly around the colour wheel,
 * with alternating lightness so neighbouring hues stay easy to tell apart.
 * There are more colours than any chart shows in one pie (10 rows + Other),
 * so every slice can get its own colour.
 */
export const CHART_PALETTE = Array.from({ length: 12 }, (_, i) => {
  const hue = (15 + i * 30) % 360;
  const light = i % 2 === 0 ? 40 : 68;
  const saturation = i % 2 === 0 ? 70 : 90;
  return `hsl(${hue} ${saturation}% ${light}%)`;
});

function hashLabel(label: string): number {
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function colorForLabel(label: string): string {
  return CHART_PALETTE[hashLabel(label) % CHART_PALETTE.length];
}

/**
 * One distinct colour per label for a single chart. A label keeps its hashed
 * colour when free; collisions probe five slots ahead (a large hue jump), so
 * no two slices in the same pie share a colour and neighbours differ widely.
 */
export function colorsForLabels(labels: string[]): string[] {
  const used = new Set<string>();
  return labels.map((label) => {
    let index = hashLabel(label) % CHART_PALETTE.length;
    for (let tries = 0; tries < CHART_PALETTE.length; tries += 1) {
      const color = CHART_PALETTE[index];
      if (!used.has(color)) {
        used.add(color);
        return color;
      }
      index = (index + 5) % CHART_PALETTE.length;
    }
    // More labels than palette colours: fall back to a generated hue, probing
    // until it is unique too.
    let hue = Math.round((hashLabel(label) * 137.5) % 360);
    for (let tries = 0; tries < 360; tries += 1) {
      const color = `hsl(${hue} 80% 50%)`;
      if (!used.has(color)) {
        used.add(color);
        return color;
      }
      hue = (hue + 47) % 360;
    }
    return `hsl(${hue} 80% 50%)`;
  });
}
