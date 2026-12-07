import {
  createRandom,
  hash01,
  hashString,
  num,
  waferUnitSize,
  type WaferModel,
  type WaferSection,
  type WaferShape,
} from "./wafer-model";

/**
 * Matrix mode: stacks of translucent rectangles whose edges step inward, crossed by
 * translucent row/column bands and thin lines — like overlapping Figma layout guides.
 * Overlaps darken naturally because every layer is its own semi-transparent shape.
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

/** Light → dark ramps; layer i of a stack uses ramp[i]. */
const ramps: Record<Exclude<MatrixPaletteId, "plaid">, readonly string[]> = {
  blue: ["#BBDDEE", "#8DC3E0", "#5CA4D2", "#3486C2", "#1F66AC", "#134A92", "#0C3278", "#062260"],
  cyan: ["#D2F2FB", "#9FE4F7", "#5ED3F6", "#22BCEB", "#0E9BD0", "#0A78AE", "#0A5A8C", "#08406A"],
  electric: ["#E3E5EC", "#C8C8CC", "#A2B6F2", "#6E92FF", "#4A7DFF", "#2342F0", "#0A1BC8", "#060E70"],
  gold: ["#FFFAD0", "#FFF3A0", "#F6DA6A", "#E8B521", "#CC9A16", "#A47A10", "#76570B", "#463306"],
  mono: ["#EDEDED", "#D2D2D2", "#B2B2B2", "#8E8E8E", "#6C6C6C", "#4C4C4C", "#303030", "#161616"],
};

/** Plaid: each stack takes one hue and darkens by alpha only. */
const plaidHues = ["#00B83A", "#FF4FCB", "#FF3D17", "#B29E72", "#C98A00", "#6FDCA4", "#E6406C"];

export function matrixPaletteSwatch(palette: MatrixPaletteId): readonly string[] {
  if (palette === "plaid") return plaidHues.slice(0, 4);
  const ramp = ramps[palette];
  return [ramp[0]!, ramp[2]!, ramp[4]!, ramp[7]!];
}

export function isMatrixPaletteId(value: unknown): value is MatrixPaletteId {
  return typeof value === "string" && matrixPaletteOptions.some((option) => option.value === value);
}

export function isMatrixDirectionId(value: unknown): value is MatrixDirectionId {
  return value === "horizontal" || value === "vertical" || value === "cross";
}

export type MatrixParams = Readonly<{
  density: number;
  direction: MatrixDirectionId;
  gap: number;
  height: number;
  lines: number;
  opacity: number;
  palette: MatrixPaletteId;
  scale: number;
  seed: number;
  steps: number;
  width: number;
}>;

type Rect = { h: number; w: number; x: number; y: number };
type Sides = { b: boolean; l: boolean; r: boolean; t: boolean };

function rectPath(r: Rect): string {
  return `M${num(r.x)} ${num(r.y)}h${num(r.w)}v${num(r.h)}h${num(-r.w)}z`;
}

/** Golden-ratio split into large zones; zones are where stacks live. */
function splitZones(rect: Rect, depth: number, key: string, seed: number, minSize: number, gap: number, out: { key: string; rect: Rect }[]): void {
  const random = createRandom(hashString(`m${seed}:${key}`));
  const canW = rect.w >= minSize * 2 + gap;
  const canH = rect.h >= minSize * 2 + gap;
  if (depth > 6 || (!canW && !canH) || (depth >= 1 && random() < 0.28 + depth * 0.12)) {
    out.push({ key, rect });
    return;
  }
  let alongW = rect.w >= rect.h ? random() < 0.75 : random() < 0.25;
  if (alongW && !canW) alongW = false;
  if (!alongW && !canH) alongW = true;
  const length = (alongW ? rect.w : rect.h) - gap;
  const ratio = random() < 0.5 ? 0.618 : 0.382;
  const first = Math.max(minSize, Math.min(length - minSize, Math.round(length * ratio)));
  const a: Rect = alongW ? { ...rect, w: first } : { ...rect, h: first };
  const b: Rect = alongW
    ? { ...rect, w: length - first, x: rect.x + first + gap }
    : { ...rect, h: length - first, y: rect.y + first + gap };
  splitZones(a, depth + 1, `${key}a`, seed, minSize, gap, out);
  splitZones(b, depth + 1, `${key}b`, seed, minSize, gap, out);
}

type StackSpec = Readonly<{
  colorAt: (layer: number) => string;
  horizontal: boolean;
  rect: Rect;
  sides: Sides;
}>;

function drawStack(
  shapes: WaferShape[],
  spec: StackSpec,
  params: MatrixParams,
  step: number,
  rowSize: number,
  visible: () => boolean,
): number {
  const { rect, sides } = spec;
  const alpha = params.opacity / 100;
  let elements = 0;
  // 1. Nested layers stepping inward on the open sides.
  for (let i = 0; i < params.steps; i += 1) {
    const inset = i * step;
    const r: Rect = {
      h: rect.h - (sides.t ? inset : 0) - (sides.b ? inset : 0),
      w: rect.w - (sides.l ? inset : 0) - (sides.r ? inset : 0),
      x: rect.x + (sides.l ? inset : 0),
      y: rect.y + (sides.t ? inset : 0),
    };
    if (r.w <= step * 0.5 || r.h <= step * 0.5) break;
    shapes.push({ d: rectPath(r), fill: spec.colorAt(i), opacity: alpha, stroke: null, strokeWidth: 0 });
    elements += 1;
  }

  // 2. Translucent bands and thin guide lines across the whole stack.
  const along = spec.horizontal ? rect.h : rect.w;
  const rows = Math.max(1, Math.round(along / rowSize));
  const pitch = along / rows;
  const line = Math.max(1.5, step * 0.12);
  let bands = "";
  let lines = "";
  for (let k = 0; k < rows; k += 1) {
    const start = k * pitch;
    if (k % 2 === 0) {
      const band = pitch * 0.5;
      bands += spec.horizontal
        ? rectPath({ h: band, w: rect.w, x: rect.x, y: rect.y + start + pitch * 0.25 })
        : rectPath({ h: rect.h, w: band, x: rect.x + start + pitch * 0.25, y: rect.y });
      elements += 1;
    }
    if (k > 0 && visible()) {
      lines += spec.horizontal
        ? rectPath({ h: line, w: rect.w, x: rect.x, y: rect.y + start - line / 2 })
        : rectPath({ h: rect.h, w: line, x: rect.x + start - line / 2, y: rect.y });
      elements += 1;
    }
  }
  const dark = spec.colorAt(params.steps - 1);
  if (bands) shapes.push({ d: bands, fill: dark, opacity: alpha * 0.22, stroke: null, strokeWidth: 0 });
  if (lines && params.lines > 0) {
    shapes.push({ d: lines, fill: dark, opacity: Math.min(1, (params.lines / 100) * 0.85), stroke: null, strokeWidth: 0 });
  }
  return elements;
}

export function buildMatrixModel(params: MatrixParams): WaferModel {
  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const gap = Math.max(0, Math.min(params.gap, Math.min(width, height) / 4));
  const step = waferUnitSize(params.scale) * 3.6;
  const rowSize = step * 2.4;
  const density = params.density / 100;
  const board: Rect = { h: height - gap * 2, w: width - gap * 2, x: gap, y: gap };
  const sections: WaferSection[] = [];
  let elements = 0;
  if (board.w < step * 2 || board.h < step * 2) return { elementCount: 0, height, sections, width };

  const zones: { key: string; rect: Rect }[] = [];
  splitZones(board, 0, "m", params.seed, step * (params.steps * 2 + 2), gap, zones);

  const colorFor = (index: number, key: string): ((layer: number) => string) => {
    if (params.palette === "plaid") {
      const hue = plaidHues[Math.floor(hash01(hashString(key), params.seed + index) * plaidHues.length)]!;
      return () => hue;
    }
    const ramp = ramps[params.palette];
    return (layer) => {
      const t = params.steps <= 1 ? 1 : layer / (params.steps - 1);
      return ramp[Math.min(ramp.length - 1, Math.round(t * (ramp.length - 1)))]!;
    };
  };

  zones.forEach((zone, index) => {
    const random = createRandom(hashString(`mz${params.seed}:${zone.key}`));
    const keyHash = hashString(zone.key) ^ params.seed;
    if (hash01(keyHash, 7) > Math.max(0.35, density)) return;
    let element = 0;
    const visible = () => {
      element += 1;
      return hash01(keyHash, element) < density;
    };
    const z = zone.rect;
    const horizontal =
      params.direction === "horizontal" ? true : params.direction === "vertical" ? false : random() < 0.5;
    const shapes: WaferShape[] = [];

    // Main stack covers most of the zone; a companion stack overlaps it, offset by whole steps,
    // which produces the darker overlap and the second set of stepped edges.
    const split = 0.55 + random() * 0.3;
    const offset = step * (1 + Math.floor(random() * Math.max(1, params.steps)));
    const sidesMain: Sides = horizontal
      ? { b: false, l: random() < 0.8, r: random() < 0.8, t: random() < 0.25 }
      : { b: random() < 0.25, l: false, r: false, t: random() < 0.8 };
    if (!horizontal) sidesMain.b = sidesMain.b || random() < 0.6;
    const main: Rect = horizontal
      ? { h: z.h * split, w: z.w, x: z.x, y: z.y }
      : { h: z.h, w: z.w * split, x: z.x, y: z.y };
    elements += drawStack(shapes, { colorAt: colorFor(index, zone.key), horizontal, rect: main, sides: sidesMain }, params, step, rowSize, visible);

    if (random() < 0.85) {
      const crossDir = params.direction === "cross" ? !horizontal : horizontal;
      const companion: Rect = horizontal
        ? { h: z.h, w: Math.max(step, z.w - offset), x: z.x + offset, y: z.y }
        : { h: Math.max(step, z.h - offset), w: z.w, x: z.x, y: z.y + offset };
      const sidesCompanion: Sides = horizontal
        ? { b: true, l: false, r: random() < 0.7, t: false }
        : { b: random() < 0.7, l: false, r: true, t: false };
      elements += drawStack(
        shapes,
        { colorAt: colorFor(index + 101, `${zone.key}c`), horizontal: crossDir, rect: companion, sides: sidesCompanion },
        params,
        step,
        rowSize,
        visible,
      );
    }
    sections.push({ elementCount: shapes.length, id: `matrix-${zone.key}`, shapes });
  });

  return { elementCount: elements, height, sections, width };
}
