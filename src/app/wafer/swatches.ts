/** Palette tile for the image picker: colored squares on black, as an inline SVG data URI. */
export function paletteSwatchSrc(colors: readonly string[]): string {
  const cells = colors.slice(0, 6);
  const cols = cells.length <= 4 ? 2 : 3;
  const rows = Math.ceil(cells.length / cols);
  const w = 120;
  const h = 90;
  const pad = 8;
  const gap = 6;
  const cw = (w - pad * 2 - gap * (cols - 1)) / cols;
  const ch = (h - pad * 2 - gap * (rows - 1)) / rows;
  const rects = cells
    .map((color, index) => {
      const x = pad + (index % cols) * (cw + gap);
      const y = pad + Math.floor(index / cols) * (ch + gap);
      return `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="3" fill="${color}"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#000"/>${rects}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
