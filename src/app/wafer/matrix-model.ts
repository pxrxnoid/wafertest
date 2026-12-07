import { num, type WaferModel, type WaferSection, type WaferShape } from "./wafer-model";

/**
 * Matrix mode: one gradient built from two overlapping stacks of semi-transparent layers.
 * Everything snaps to one shared grid (step size), so stepped edges, bands and guide lines
 * line up across the whole composition like overlapping Figma layout guides.
 */

export type MatrixPaletteId = "blue" | "cyan" | "electric" | "mono" | "gold" | "plaid";
export type MatrixDirectionId = "horizontal" | "vertical" | "cross";

export const matrixPaletteOptions: readonly { label: string; value: MatrixPaletteId }[] = [
  { label: "Blue", value: "blue" },
  { label: "Cyan", value: "cyan" },
  { label: "Electric", value: "electric" },
  { label: "Mono", value: "mono" },
  { label: "Gold", value: "gold" },
  { label: "Plaid", value: "plaid" },
];

export const matrixDirectionOptions: readonly { label: string; value: MatrixDirectionId }[] = [
  { label: "Rows", value: "horizontal" },
  { label: "Columns", value: "vertical" },
  { label: "Cross", value: "cross" },
];

/** Light → dark ramps; layer i of a stack uses ramp position i / (steps - 1). */
const ramps: Record<Exclude<MatrixPaletteId, "plaid">, readonly string[]> = {
  blue: ["#C6E2F0", "#7FB9DF", "#3F86C4", "#2160A6", "#123F86", "#0B2F70"],
  cyan: ["#D2F2FB", "#8EE0F6", "#36C6EE", "#0E9BD0", "#0A6E9E", "#084B70"],
  electric: ["#E3E5EC", "#A9B9EE", "#6E92FF", "#3A5CF5", "#0A1BC8", "#060E70"],
  gold: ["#FFF7C8", "#FBE48A", "#EDC24A", "#D19E18", "#9C7410", "#5E4508"],
  mono: ["#E6E6E6", "#B8B8B8", "#8A8A8A", "#5E5E5E", "#383838", "#161616"],
};

/** Plaid: each stack and the band set take one solid hue; darkening comes from overlap. */
const plaid = { bands: "#FF3D17", main: "#00B83A", second: "#FF4FCB", lines: "#1A1A1A" };

export function matrixPaletteSwatch(palette: MatrixPaletteId): readonly string[] {
  if (palette === "plaid") return [plaid.main, plaid.second, plaid.bands, "#B29E72"];
  const ramp = ramps[palette];
  return [ramp[0]!, ramp[2]!, ramp[3]!, ramp[5]!];
}

export function isMatrixPaletteId(value: unknown): value is MatrixPaletteId {
  return typeof value === "string" && matrixPaletteOptions.some((option) => option.value === value);
}

export function isMatrixDirectionId(value: unknown): value is MatrixDirectionId {
  return value === "horizontal" || value === "vertical" || value === "cross";
}

export type MatrixParams = Readonly<{
  direction: MatrixDirectionId;
  height: number;
  lines: number;
  offset: number;
  opacity: number;
  palette: MatrixPaletteId;
  size: number;
  spacing: number;
  stepSize: number;
  steps: number;
  width: number;
}>;

type Rect = { h: number; w: number; x: number; y: number };
type Sides = { b: number; l: number; r: number; t: number };

function rectPath(r: Rect): string {
  return `M${num(r.x)} ${num(r.y)}h${num(r.w)}v${num(r.h)}h${num(-r.w)}z`;
}

function shape(d: string, fill: string, opacity: number): WaferShape {
  return { d, fill, opacity, stroke: null, strokeWidth: 0 };
}

/** Layer rects of one stack; `sides` says on which edges each layer steps inward (1) or not (0). */
function stackLayers(outer: Rect, sides: Sides, steps: number, step: number): Rect[] {
  const layers: Rect[] = [];
  for (let i = 0; i < steps; i += 1) {
    const inset = i * step;
    const r: Rect = {
      h: outer.h - (sides.t + sides.b) * inset,
      w: outer.w - (sides.l + sides.r) * inset,
      x: outer.x + sides.l * inset,
      y: outer.y + sides.t * inset,
    };
    if (r.w < step || r.h < step) break;
    layers.push(r);
  }
  return layers;
}

export function buildMatrixModel(params: MatrixParams): WaferModel {
  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const steps = Math.max(1, Math.round(params.steps));
  const step = Math.max(2, params.stepSize);
  const pitch = step * Math.max(1, Math.round(params.spacing));
  const alpha = params.opacity / 100;
  const vertical = params.direction === "vertical";

  // Work in a "rows" frame and transpose for Columns, so both read the same way.
  const W = vertical ? height : width;
  const H = vertical ? width : height;
  const snap = (value: number): number => Math.max(step, Math.round(value / step) * step);
  const compW = snap(W * (params.size / 100));
  const compH = snap(H * (params.size / 100));
  const ox = Math.round((W - compW) / 2);
  const oy = Math.round((H - compH) / 2);
  const offset = Math.min(compW - step * (steps + 1), step * Math.max(0, Math.round(params.offset)));

  // Main stack: full width, upper part; steps on left and right.
  const mainH = snap(compH * 0.72);
  const main: Rect = { h: mainH, w: compW, x: ox, y: oy };
  // Second stack: shifted right by whole steps, full height; steps on right and bottom.
  const second: Rect = { h: compH, w: compW - Math.max(0, offset), x: ox + Math.max(0, offset), y: oy };

  const pal = params.palette;
  const rampColor = (layer: number): string => {
    if (pal === "plaid") return plaid.main;
    const ramp = ramps[pal];
    const t = steps <= 1 ? 1 : layer / (steps - 1);
    return ramp[Math.round(t * (ramp.length - 1))]!;
  };
  const secondColor = (layer: number): string => (pal === "plaid" ? plaid.second : rampColor(layer));
  const dark = pal === "plaid" ? plaid.lines : ramps[pal][ramps[pal].length - 1]!;
  const bandColor = pal === "plaid" ? plaid.bands : dark;

  const out: WaferShape[] = [];
  const t = (r: Rect): Rect => (vertical ? { h: r.w, w: r.h, x: r.y, y: r.x } : r);

  const mainLayers = stackLayers(main, { b: 0, l: 1, r: 1, t: 0 }, steps, step);
  const secondLayers = stackLayers(second, { b: 1, l: 0, r: 1, t: 0 }, steps, step);
  mainLayers.forEach((r, i) => out.push(shape(rectPath(t(r)), rampColor(i), alpha)));
  secondLayers.forEach((r, i) => out.push(shape(rectPath(t(r)), secondColor(i), alpha)));

  // Bands and guide lines on one global grid, clipped to each stack's outer edge.
  const lineW = Math.max(1.5, step * 0.09);
  let bands = "";
  let lines = "";
  let count = out.length;
  for (const outer of [main, second]) {
    for (let y = oy + pitch; y < outer.y + outer.h; y += pitch) {
      if (y <= outer.y) continue;
      const k = Math.round((y - oy) / pitch);
      if (k % 2 === 1 && y + step <= outer.y + outer.h) {
        bands += rectPath(t({ h: step, w: outer.w, x: outer.x, y }));
        count += 1;
      }
      lines += rectPath(t({ h: lineW, w: outer.w, x: outer.x, y: y - lineW / 2 }));
      count += 1;
    }
  }
  if (bands) out.push(shape(bands, bandColor, pal === "plaid" ? alpha * 0.55 : alpha * 0.28));

  if (params.direction === "cross") {
    // Perpendicular set on the same grid: columns across the full composition.
    let colBands = "";
    for (let x = ox + pitch, k = 1; x < ox + compW; x += pitch, k += 1) {
      if (k % 2 === 1 && x + step <= ox + compW) {
        colBands += rectPath({ h: compH, w: step, x, y: oy });
        count += 1;
      }
      lines += rectPath({ h: compH, w: lineW, x: x - lineW / 2, y: oy });
      count += 1;
    }
    if (colBands) out.push(shape(colBands, pal === "plaid" ? "#B29E72" : dark, pal === "plaid" ? alpha * 0.6 : alpha * 0.22));
  }
  if (lines && params.lines > 0) out.push(shape(lines, dark, Math.min(1, (params.lines / 100) * 0.8)));

  const sections: WaferSection[] = [{ elementCount: out.length, id: "matrix", shapes: out }];
  return { elementCount: count, height, sections, width };
}
