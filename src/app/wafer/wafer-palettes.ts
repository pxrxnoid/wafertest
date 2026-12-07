export type WaferPaletteId = "die" | "holo" | "magenta" | "ice" | "wafer" | "mono" | "electric" | "blueYellow";

export const waferPaletteOptions: readonly { label: string; value: WaferPaletteId }[] = [
  { label: "Die shot", value: "die" },
  { label: "Holographic", value: "holo" },
  { label: "Magenta", value: "magenta" },
  { label: "Ice", value: "ice" },
  { label: "Wafer", value: "wafer" },
  { label: "Mono", value: "mono" },
  { label: "Electric", value: "electric" },
  { label: "Blue and yellow", value: "blueYellow" },
];

// Cyclic ramps sampled by the iridescence phase. First and last stops connect.
const paletteStops: Record<WaferPaletteId, readonly string[]> = {
  die: ["#6C4DFF", "#4C7BFF", "#46D2FF", "#9DFFD8", "#FFB347", "#FF7A3D", "#C64BFF"],
  holo: ["#FF4FD8", "#FFB35C", "#F4FF6A", "#5CFFB0", "#4FC3FF", "#8A6BFF"],
  ice: ["#D9A7FF", "#8FB4FF", "#C7E3FF", "#FF9BE6", "#6F8DFF", "#B6F0FF"],
  magenta: ["#FF2E88", "#FF5FB8", "#C03CFF", "#6A4BFF", "#FF86C8", "#FF4F6E"],
  wafer: ["#FF7BD5", "#9A8CFF", "#6AD7FF", "#FFD0F0", "#C070FF", "#7CF2E0"],
  mono: ["#FFFFFF", "#BDBDBD", "#7A7A7A", "#E6E6E6", "#9A9A9A", "#5C5C5C"],
  electric: ["#13C3FA", "#4A7DFF", "#C8C8CC", "#E8B521", "#4A7DFF", "#13C3FA"],
  blueYellow: ["#0A1BFF", "#4FD6FF", "#EEEEEE", "#FFF88F", "#4FD6FF", "#5F5F63"],
};

/** Representative colors for the palette picker tile. */
export function waferPaletteSwatch(palette: WaferPaletteId): readonly string[] {
  return paletteStops[palette].slice(0, 4);
}

export const WAFER_COLOR_BUCKETS = 24;

type Rgb = readonly [number, number, number];

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return `#${rgb
    .map((channel) =>
      Math.round(Math.min(1, Math.max(0, channel + m)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function isWaferPaletteId(value: unknown): value is WaferPaletteId {
  return typeof value === "string" && value in paletteStops;
}

/** Hue-shifted HSL ramp, sampled into fixed buckets so geometry can batch by color. */
export type WaferRamp = readonly (readonly [number, number, number])[];

export function buildWaferRamp(palette: WaferPaletteId, hueShift: number): WaferRamp {
  const stops = paletteStops[palette].map(hexToRgb);
  const ramp: [number, number, number][] = [];
  for (let index = 0; index < WAFER_COLOR_BUCKETS; index += 1) {
    const position = (index / WAFER_COLOR_BUCKETS) * stops.length;
    const from = Math.floor(position) % stops.length;
    const to = (from + 1) % stops.length;
    const [h, s, l] = rgbToHsl(mixRgb(stops[from]!, stops[to]!, position - Math.floor(position)));
    ramp.push([h + hueShift, s, l]);
  }
  return ramp;
}

/** Color for a bucket with a per-section lightness multiplier. */
export function waferRampColor(
  ramp: WaferRamp,
  bucket: number,
  lightness: number,
): string {
  const [h, s, l] = ramp[((bucket % ramp.length) + ramp.length) % ramp.length]!;
  return hslToHex(h, Math.min(1, s * 1.05), Math.min(0.9, Math.max(0.08, l * lightness)));
}
