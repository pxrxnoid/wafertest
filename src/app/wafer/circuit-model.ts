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
import { drawBusStyle, drawSchematicStyle } from "./circuit-styles";

export type CircuitPaletteId = "mono" | "blueYellow" | "electric" | "gold" | "cyan" | "cobalt";
export type CircuitStyleId = "board" | "bus" | "schematic";

export const circuitPaletteOptions: readonly { label: string; value: CircuitPaletteId }[] = [
  { label: "Mono", value: "mono" },
  { label: "Blue and yellow", value: "blueYellow" },
  { label: "Electric", value: "electric" },
  { label: "Gold", value: "gold" },
  { label: "Cyan", value: "cyan" },
  { label: "Cobalt", value: "cobalt" },
];

export const circuitStyleOptions: readonly { label: string; value: CircuitStyleId }[] = [
  { label: "Board", value: "board" },
  { label: "Bus", value: "bus" },
  { label: "Schematic", value: "schematic" },
];

type Role =
  | "pad"
  | "padAlt"
  | "silk"
  | "ring"
  | "via"
  | "viaDark"
  | "body"
  | "pour"
  | "pourAlt"
  | "grid"
  | "dot"
  | "outline";

type CircuitPalette = Readonly<Record<Role, string> & { swatch: readonly string[]; traces: readonly string[] }>;

const palettes: Record<CircuitPaletteId, CircuitPalette> = {
  blueYellow: {
    body: "#0A1BFF",
    dot: "#EEEEEE",
    grid: "#5F5F63",
    outline: "#FFF88F",
    pad: "#FFF88F",
    padAlt: "#4FD6FF",
    pour: "#0A1BFF",
    pourAlt: "#5F5F63",
    ring: "#EEEEEE",
    silk: "#FFF88F",
    swatch: ["#EEEEEE", "#4FD6FF", "#0A1BFF", "#FFF88F"],
    traces: ["#4FD6FF", "#0A1BFF", "#FFF88F", "#EEEEEE", "#4FD6FF"],
    via: "#4FD6FF",
    viaDark: "#5F5F63",
  },
  cobalt: {
    body: "#0A1BFF",
    dot: "#4FD6FF",
    grid: "#1B2A66",
    outline: "#4A7DFF",
    pad: "#4FD6FF",
    padAlt: "#4A7DFF",
    pour: "#4A7DFF",
    pourAlt: "#0A1BFF",
    ring: "#4FD6FF",
    silk: "#4A7DFF",
    swatch: ["#B8961E", "#E8B521", "#4A7DFF", "#4FD6FF"],
    traces: ["#B8961E", "#E8B521", "#C9A43A", "#9C7F1A"],
    via: "#4FD6FF",
    viaDark: "#0A1BFF",
  },
  cyan: {
    body: "#13C3FA",
    dot: "#EEEEEE",
    grid: "#0E4F66",
    outline: "#4FD6FF",
    pad: "#EEEEEE",
    padAlt: "#4FD6FF",
    pour: "#13C3FA",
    pourAlt: "#0E4F66",
    ring: "#EEEEEE",
    silk: "#C8C8CC",
    swatch: ["#EEEEEE", "#4FD6FF", "#13C3FA", "#C8C8CC"],
    traces: ["#4FD6FF", "#13C3FA", "#EEEEEE", "#C8C8CC"],
    via: "#13C3FA",
    viaDark: "#0E4F66",
  },
  electric: {
    body: "#4A7DFF",
    dot: "#C8C8CC",
    grid: "#1B2A66",
    outline: "#13C3FA",
    pad: "#E8B521",
    padAlt: "#13C3FA",
    pour: "#4A7DFF",
    pourAlt: "#1B2A66",
    ring: "#C8C8CC",
    silk: "#E8B521",
    swatch: ["#C8C8CC", "#13C3FA", "#4A7DFF", "#E8B521"],
    traces: ["#13C3FA", "#4A7DFF", "#E8B521", "#C8C8CC"],
    via: "#13C3FA",
    viaDark: "#1B2A66",
  },
  gold: {
    body: "#E8B521",
    dot: "#FFF88F",
    grid: "#3A3210",
    outline: "#E8B521",
    pad: "#FFF88F",
    padAlt: "#E8B521",
    pour: "#8C7A2A",
    pourAlt: "#3A3210",
    ring: "#FFF88F",
    silk: "#E8B521",
    swatch: ["#FFF88F", "#E8B521", "#B8961E", "#6B5A12"],
    traces: ["#E8B521", "#B8961E", "#FFF88F", "#8C7A2A"],
    via: "#E8B521",
    viaDark: "#6B5A12",
  },
  mono: {
    body: "#9A9A9A",
    dot: "#FFFFFF",
    grid: "#3A3A3A",
    outline: "#BDBDBD",
    pad: "#FFFFFF",
    padAlt: "#D0D0D0",
    pour: "#4A4A4A",
    pourAlt: "#2A2A2A",
    ring: "#FFFFFF",
    silk: "#E6E6E6",
    swatch: ["#FFFFFF", "#BDBDBD", "#7A7A7A", "#3A3A3A"],
    traces: ["#FFFFFF", "#CFCFCF", "#9E9E9E", "#7A7A7A", "#B8B8B8"],
    via: "#8A8A8A",
    viaDark: "#4A4A4A",
  },
};

export function circuitPaletteSwatch(palette: CircuitPaletteId): readonly string[] {
  return palettes[palette].swatch;
}

export function isCircuitStyleId(value: unknown): value is CircuitStyleId {
  return value === "board" || value === "bus" || value === "schematic";
}

export function isCircuitPaletteId(value: unknown): value is CircuitPaletteId {
  return typeof value === "string" && value in palettes;
}

export type CircuitParams = Readonly<{
  copper: number;
  density: number;
  gap: number;
  grid: boolean;
  height: number;
  palette: CircuitPaletteId;
  scale: number;
  seed: number;
  style: CircuitStyleId;
  traces: number;
  width: number;
}>;

type Rect = { h: number; w: number; x: number; y: number };
type Pt = readonly [number, number];

/** Batches path fragments that share one fill/stroke style. */
class Ink {
  private readonly groups = new Map<string, { parts: string[]; shape: Omit<WaferShape, "d"> }>();
  count = 0;

  private push(key: string, shape: Omit<WaferShape, "d">, d: string): void {
    let group = this.groups.get(key);
    if (!group) {
      group = { parts: [], shape };
      this.groups.set(key, group);
    }
    group.parts.push(d);
    this.count += 1;
  }

  fill(color: string, d: string, opacity = 1): void {
    this.push(`f|${color}|${opacity}`, { fill: color, opacity, stroke: null, strokeWidth: 0 }, d);
  }

  stroke(color: string, width: number, d: string, opacity = 1): void {
    const w = Math.round(width * 100) / 100;
    this.push(`s|${color}|${w}|${opacity}`, { fill: null, opacity, stroke: color, strokeWidth: w }, d);
  }

  shapes(): WaferShape[] {
    return [...this.groups.values()].map(({ parts, shape }) => ({ ...shape, d: parts.join("") }));
  }
}

function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}z`;
}

function circlePath(cx: number, cy: number, r: number): string {
  return `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(r * 2)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-r * 2)} 0z`;
}

function polyPath(points: readonly Pt[], close: boolean): string {
  const [first, ...rest] = points;
  if (!first) return "";
  return `M${num(first[0])} ${num(first[1])}${rest.map(([x, y]) => `L${num(x)} ${num(y)}`).join("")}${close ? "z" : ""}`;
}

/** Rectangle rotated by `angle` radians around its center. */
function rotatedRect(cx: number, cy: number, w: number, h: number, angle: number): string {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const corners: Pt[] = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x, y]) => [cx + x! * c - y! * s, cy + x! * s + y! * c] as const);
  return polyPath(corners, true);
}

function octagon(r: Rect, chamfer: number): string {
  const c = Math.min(chamfer, r.w / 3, r.h / 3);
  return polyPath(
    [
      [r.x + c, r.y],
      [r.x + r.w - c, r.y],
      [r.x + r.w, r.y + c],
      [r.x + r.w, r.y + r.h - c],
      [r.x + r.w - c, r.y + r.h],
      [r.x + c, r.y + r.h],
      [r.x, r.y + r.h - c],
      [r.x, r.y + c],
    ],
    true,
  );
}

/** Orthogonal route with a 45° chamfer at the bend, like PCB routing. */
function route(a: Pt, b: Pt, horizontalFirst: boolean, chamfer: number): Pt[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const c = Math.min(Math.abs(dx), Math.abs(dy), chamfer);
  if (horizontalFirst) {
    return [a, [b[0] - sx * c, a[1]], [b[0], a[1] + sy * c], b];
  }
  return [a, [a[0], b[1] - sy * c], [a[0] + sx * c, b[1]], b];
}

/** Long sweep: straight run, then a true 45° diagonal to the target. */
function sweep(a: Pt, b: Pt): Pt[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const diag = Math.min(Math.abs(dx), Math.abs(dy));
  if (Math.abs(dx) > Math.abs(dy)) {
    const mid: Pt = [b[0] - Math.sign(dx) * diag, a[1]];
    return [a, mid, b];
  }
  const mid: Pt = [a[0], b[1] - Math.sign(dy) * diag];
  return [a, mid, b];
}

function nearest(pins: readonly Pt[], from: Pt, random: () => number): Pt {
  let best = pins[0]!;
  let bestScore = Infinity;
  for (let i = 0; i < 24; i += 1) {
    const candidate = pins[Math.floor(random() * pins.length)]!;
    if (candidate === from) continue;
    const score = Math.hypot(candidate[0] - from[0], candidate[1] - from[1]);
    if (score < bestScore && score > 1) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function splitZones(
  rect: Rect,
  depth: number,
  key: string,
  seed: number,
  unit: number,
  gap: number,
  out: { key: string; rect: Rect }[],
  minUnits = 7,
  targetUnits: readonly [number, number] = [14, 48],
): void {
  const random = createRandom(hashString(`c${seed}:${key}`));
  const minSize = unit * minUnits;
  const canW = rect.w >= minSize * 2 + gap;
  const canH = rect.h >= minSize * 2 + gap;
  const target = (targetUnits[0] + random() * (targetUnits[1] - targetUnits[0])) * unit;
  if (
    depth > 12 ||
    out.length > 400 ||
    (!canW && !canH) ||
    (rect.w <= target && rect.h <= target * 1.2) ||
    (depth >= 3 && random() < 0.15)
  ) {
    out.push({ key, rect });
    return;
  }
  let alongW = rect.w >= rect.h ? random() < 0.85 : random() < 0.15;
  if (alongW && !canW) alongW = false;
  if (!alongW && !canH) alongW = true;
  const length = (alongW ? rect.w : rect.h) - gap;
  const ratio = random() < 0.7 ? (random() < 0.5 ? 0.618 : 0.382) : 0.5;
  const first = Math.max(minSize, Math.min(length - minSize, Math.round(length * ratio)));
  const second = length - first;
  const a: Rect = alongW ? { ...rect, w: first } : { ...rect, h: first };
  const b: Rect = alongW
    ? { ...rect, w: second, x: rect.x + first + gap }
    : { ...rect, h: second, y: rect.y + first + gap };
  splitZones(a, depth + 1, `${key}a`, seed, unit, gap, out, minUnits, targetUnits);
  splitZones(b, depth + 1, `${key}b`, seed, unit, gap, out, minUnits, targetUnits);
}

type ModuleKind =
  | "ic"
  | "bga"
  | "header"
  | "passives"
  | "vias"
  | "circles"
  | "dotcross"
  | "dashes"
  | "hatch"
  | "qfn";

const moduleKinds: readonly ModuleKind[] = [
  "ic",
  "ic",
  "bga",
  "header",
  "header",
  "passives",
  "passives",
  "passives",
  "vias",
  "circles",
  "dotcross",
  "dashes",
  "hatch",
  "qfn",
  "qfn",
];

type Ctx = Readonly<{
  density: number;
  ink: Ink;
  pal: CircuitPalette;
  pins: Pt[];
  random: () => number;
  u: number;
  visible: () => boolean;
}>;

function drawIc(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const side = Math.min(z.w, z.h) * (0.5 + random() * 0.2);
  const cx = z.x + z.w / 2;
  const cy = z.y + z.h / 2;
  const rotated = random() < 0.35;
  const angle = rotated ? Math.PI / 4 : 0;
  const bodySide = rotated ? side / Math.SQRT2 : side;
  ink.fill(pal.body, rotatedRect(cx, cy, bodySide, bodySide, angle), 0.9);
  // Inner dot lattice on the die.
  const inner = bodySide * 0.8;
  const step = u * 0.9;
  const count = Math.floor(inner / step);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      if (!ctx.visible() || random() < 0.4) continue;
      const lx = -inner / 2 + (i + 0.5) * step;
      const ly = -inner / 2 + (j + 0.5) * step;
      ink.fill(pal.pourAlt, rectPath(cx + lx * c - ly * s - u * 0.2, cy + lx * s + ly * c - u * 0.2, u * 0.4, u * 0.4), 0.8);
    }
  }
  // Pins on all four sides.
  const pinPitch = u * 0.9;
  const pins = Math.max(2, Math.floor((bodySide * 0.9) / pinPitch));
  const pinColors = [pal.pad, pal.traces[0]!, pal.ring];
  for (let side4 = 0; side4 < 4; side4 += 1) {
    for (let p = 0; p < pins; p += 1) {
      if (!ctx.visible()) continue;
      const t = -bodySide * 0.45 + (p + 0.5) * ((bodySide * 0.9) / pins);
      const out = bodySide / 2 + u * 0.7;
      let lx: number;
      let ly: number;
      let w: number;
      let h: number;
      if (side4 === 0) [lx, ly, w, h] = [t, -out, u * 0.4, u * 1.2];
      else if (side4 === 1) [lx, ly, w, h] = [out, t, u * 1.2, u * 0.4];
      else if (side4 === 2) [lx, ly, w, h] = [t, out, u * 0.4, u * 1.2];
      else [lx, ly, w, h] = [-out, t, u * 1.2, u * 0.4];
      const px = cx + lx * c - ly * s;
      const py = cy + lx * s + ly * c;
      ink.fill(pinColors[(p + side4) % 3 === 0 ? 0 : (p % 5 === 0 ? 1 : 0)]!, rotatedRect(px, py, w, h, angle));
      if (p % 3 === 0) ctx.pins.push([px, py]);
    }
  }
  ink.fill(pal.ring, circlePath(cx - (bodySide / 2 - u * 1.4) * c + (bodySide / 2 - u * 1.4) * s, cy - (bodySide / 2 - u * 1.4) * s - (bodySide / 2 - u * 1.4) * c, u * 0.5));
  // Silkscreen outline.
  ink.stroke(pal.silk, u * 0.15, rotatedRect(cx, cy, bodySide + u * 3.4, bodySide + u * 3.4, angle), 0.8);
}

function drawQfn(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const size = u * (5 + Math.floor(random() * 4));
  const cols = Math.max(1, Math.floor(z.w / (size * 1.9)));
  const rows = Math.max(1, Math.floor(z.h / (size * 1.9)));
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!ctx.visible()) continue;
      const cx = z.x + ((c + 0.5) * z.w) / cols;
      const cy = z.y + ((r + 0.5) * z.h) / rows;
      const center = random() < 0.5 ? pal.via : pal.pad;
      ink.fill(center, rectPath(cx - size * 0.3, cy - size * 0.3, size * 0.6, size * 0.6));
      ink.stroke(pal.silk, u * 0.15, rectPath(cx - size / 2 - u * 0.6, cy - size / 2 - u * 0.6, size + u * 1.2, size + u * 1.2), 0.8);
      const n = Math.max(2, Math.floor(size / (u * 0.9)));
      for (let i = 0; i < n; i += 1) {
        const t = -size / 2 + (i + 0.5) * (size / n);
        ink.fill(pal.pad, rectPath(cx + t - u * 0.15, cy - size / 2 - u * 0.2, u * 0.3, u * 0.7));
        ink.fill(pal.pad, rectPath(cx + t - u * 0.15, cy + size / 2 - u * 0.5, u * 0.3, u * 0.7));
        ink.fill(pal.pad, rectPath(cx - size / 2 - u * 0.2, cy + t - u * 0.15, u * 0.7, u * 0.3));
        ink.fill(pal.pad, rectPath(cx + size / 2 - u * 0.5, cy + t - u * 0.15, u * 0.7, u * 0.3));
      }
      ctx.pins.push([cx + size / 2 + u * 0.6, cy], [cx, cy - size / 2 - u * 0.6]);
    }
  }
}

function drawBga(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const pitch = u * (random() < 0.5 ? 0.9 : 1.3);
  const cols = Math.floor(z.w / pitch);
  const rows = Math.floor(z.h / pitch);
  const blockSeed = random() * 1000;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      // Blocky clustered voids, like the dense area in the reference.
      const cluster = hash01(Math.floor(c / 4) + 31 * Math.floor(r / 4), blockSeed);
      if (cluster < 0.22 || !ctx.visible()) continue;
      const x = z.x + c * pitch;
      const y = z.y + r * pitch;
      const roll = hash01(c * 7919 + r, blockSeed + 3);
      const color = roll < 0.6 ? pal.dot : roll < 0.75 ? pal.pad : roll < 0.88 ? pal.body : pal.via;
      if (roll < 0.45) ink.fill(color, rectPath(x, y, pitch * 0.55, pitch * 0.4));
      else ink.fill(color, rectPath(x, y, pitch * 0.4, pitch * 0.55));
    }
  }
  ink.stroke(pal.ring, u * 0.12, rectPath(z.x - u, z.y - u, z.w + u * 2, z.h + u * 2), 0.7);
}

function drawHeader(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const horizontal = z.w >= z.h;
  const pitch = u * (2.2 + random() * 0.8);
  const lineCount = Math.max(1, Math.min(3, Math.floor((horizontal ? z.h : z.w) / pitch)));
  const along = Math.floor((horizontal ? z.w : z.h) / pitch);
  const style = random();
  for (let l = 0; l < lineCount; l += 1) {
    for (let i = 0; i < along; i += 1) {
      if (!ctx.visible()) continue;
      const a = (i + 0.5) * pitch;
      const b = (l + 0.5) * pitch;
      const cx = horizontal ? z.x + a : z.x + b;
      const cy = horizontal ? z.y + b : z.y + a;
      if (style < 0.5) {
        ink.stroke(pal.silk, u * 0.15, rectPath(cx - pitch * 0.42, cy - pitch * 0.42, pitch * 0.84, pitch * 0.84), 0.85);
        ink.fill(pal.pad, circlePath(cx, cy, pitch * 0.26));
        ink.fill(pal.ring, circlePath(cx, cy, pitch * 0.09));
      } else {
        ink.fill(pal.via, circlePath(cx, cy, pitch * 0.34));
        ink.fill(pal.pad, circlePath(cx, cy, pitch * 0.1));
      }
      if (i % 2 === 0) ctx.pins.push([cx, cy]);
    }
  }
}

function drawPassives(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const pw = u * (2.4 + random() * 1.6);
  const ph = u * (1.4 + random() * 0.6);
  const cols = Math.max(1, Math.floor(z.w / (pw * 1.5)));
  const rows = Math.max(1, Math.floor(z.h / (ph * 1.8)));
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!ctx.visible()) continue;
      const cx = z.x + ((c + 0.5) * z.w) / cols;
      const cy = z.y + ((r + 0.5) * z.h) / rows;
      const vertical = hash01(c * 13 + r, ph) < 0.35;
      const w = vertical ? ph : pw;
      const h = vertical ? pw : ph;
      const padColor = hash01(c + r * 7, pw) < 0.7 ? pal.pad : pal.padAlt;
      ink.stroke(pal.silk, u * 0.12, rectPath(cx - w / 2, cy - h / 2, w, h), 0.75);
      if (vertical) {
        ink.fill(padColor, rectPath(cx - w * 0.35, cy - h * 0.45, w * 0.7, h * 0.28));
        ink.fill(padColor, rectPath(cx - w * 0.35, cy + h * 0.17, w * 0.7, h * 0.28));
      } else {
        ink.fill(padColor, rectPath(cx - w * 0.45, cy - h * 0.35, w * 0.28, h * 0.7));
        ink.fill(padColor, rectPath(cx + w * 0.17, cy - h * 0.35, w * 0.28, h * 0.7));
      }
      if (hash01(c, r + 99) < 0.12) ctx.pins.push([cx, cy]);
    }
  }
}

function drawVias(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const count = Math.max(1, Math.floor((z.w * z.h) / (u * u * 60)));
  for (let i = 0; i < count; i += 1) {
    if (!ctx.visible()) continue;
    const r = u * (1 + random() * 1.4);
    const cx = z.x + r + random() * Math.max(0, z.w - r * 2);
    const cy = z.y + r + random() * Math.max(0, z.h - r * 2);
    const kind = random();
    if (kind < 0.3) {
      ink.fill(pal.padAlt, circlePath(cx, cy, r));
      ink.stroke(pal.silk, u * 0.18, `M${num(cx - r * 0.6)} ${num(cy)}h${num(r * 1.2)}M${num(cx)} ${num(cy - r * 0.6)}v${num(r * 1.2)}`);
      ink.stroke(pal.silk, u * 0.14, circlePath(cx, cy, r * 0.35));
    } else if (kind < 0.55) {
      ink.fill(pal.via, circlePath(cx, cy, r));
      ink.fill(pal.pad, circlePath(cx, cy, r * 0.22));
    } else if (kind < 0.8) {
      ink.stroke(pal.silk, u * 0.15, circlePath(cx, cy, r));
      const d = r * 0.7;
      ink.stroke(pal.silk, u * 0.15, `M${num(cx - d)} ${num(cy - d)}L${num(cx + d)} ${num(cy + d)}M${num(cx + d)} ${num(cy - d)}L${num(cx - d)} ${num(cy + d)}`);
    } else {
      ink.stroke(pal.ring, u * 0.16, circlePath(cx, cy, r));
      ink.stroke(pal.ring, u * 0.16, circlePath(cx, cy, r * 0.6));
    }
    ctx.pins.push([cx, cy]);
  }
}

function drawCircles(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const horizontal = z.w >= z.h;
  const r = (horizontal ? z.h : z.w) * (0.28 + random() * 0.15);
  const step = r * (1.2 + random() * 0.7);
  const n = Math.max(1, Math.floor(((horizontal ? z.w : z.h) - r * 2) / step) + 1);
  const colors = [pal.silk, pal.outline, pal.ring, pal.traces[1]!];
  for (let i = 0; i < n; i += 1) {
    if (!ctx.visible()) continue;
    const cx = horizontal ? z.x + r + i * step : z.x + z.w / 2;
    const cy = horizontal ? z.y + z.h / 2 : z.y + r + i * step;
    ink.stroke(colors[i % colors.length]!, u * 0.15, circlePath(cx, cy, r));
    if (i % 2 === 0) {
      ink.fill(pal.padAlt, circlePath(cx, cy, u * 1.3));
      ink.stroke(pal.silk, u * 0.18, `M${num(cx - u)} ${num(cy)}h${num(u * 2)}M${num(cx)} ${num(cy - u)}v${num(u * 2)}`);
    } else {
      ink.stroke(pal.ring, u * 0.15, circlePath(cx, cy, u * 0.8));
    }
    ctx.pins.push([cx, cy]);
  }
}

function drawDotCross(ctx: Ctx, z: Rect): void {
  const { ink, pal, u } = ctx;
  const cx = z.x + z.w / 2;
  const cy = z.y + z.h / 2;
  const arm = Math.floor(Math.min(z.w, z.h) / (u * 3.2));
  const color = pal.traces[1]!;
  for (let i = -arm; i <= arm; i += 1) {
    for (const [x, y] of [
      [cx + i * u * 1.5, cy],
      [cx, cy + i * u * 1.5],
    ] as const) {
      if (i === 0 && x !== cx) continue;
      if (!ctx.visible()) continue;
      ink.stroke(color, u * 0.16, circlePath(x, y, u * 0.5));
    }
  }
  // Small rings in the quadrants.
  for (let q = 0; q < 4; q += 1) {
    if (!ctx.visible()) continue;
    const sx = q % 2 === 0 ? -1 : 1;
    const sy = q < 2 ? -1 : 1;
    ink.stroke(pal.ring, u * 0.14, circlePath(cx + sx * z.w * 0.3, cy + sy * z.h * 0.3, u * 0.7));
  }
}

function drawDashes(ctx: Ctx, z: Rect): void {
  const { ink, pal, u, random } = ctx;
  const horizontal = z.w >= z.h;
  const rows = Math.max(1, Math.floor((horizontal ? z.h : z.w) / (u * 3)));
  for (let row = 0; row < rows; row += 1) {
    const offset = (row + 0.5) * ((horizontal ? z.h : z.w) / rows);
    const size = u * (0.8 + random() * 0.8);
    const pitch = size * 2;
    const n = Math.floor((horizontal ? z.w : z.h) / pitch);
    const diamond = random() < 0.4;
    const color = row % 2 === 0 ? pal.pad : pal.traces[row % pal.traces.length]!;
    for (let i = 0; i < n; i += 1) {
      if (!ctx.visible()) continue;
      const a = (i + 0.5) * pitch;
      const cx = horizontal ? z.x + a : z.x + offset;
      const cy = horizontal ? z.y + offset : z.y + a;
      if (diamond) ink.fill(color, rotatedRect(cx, cy, size, size, Math.PI / 4));
      else ink.fill(color, rectPath(cx - size / 2, cy - size / 2, size, size * (0.6 + (i % 3) * 0.2)));
    }
  }
}

function drawHatch(ctx: Ctx, z: Rect): void {
  const { ink, pal, u } = ctx;
  const step = u * 2.2;
  let d = "";
  // Diagonal X hatch clipped to the zone by construction.
  for (let k = -z.h; k < z.w; k += step) {
    const x1 = z.x + Math.max(0, k);
    const y1 = z.y + Math.max(0, -k);
    const len = Math.min(z.w - Math.max(0, k), z.h - Math.max(0, -k));
    if (len <= 0 || !ctx.visible()) continue;
    d += `M${num(x1)} ${num(y1)}l${num(len)} ${num(len)}`;
    const xr = z.x + z.w - Math.max(0, k);
    d += `M${num(xr)} ${num(y1)}l${num(-len)} ${num(len)}`;
  }
  ink.stroke(pal.grid, u * 0.2, d, 0.95);
  // Zigzag lines across.
  const zig = u * 1.5;
  let zd = "";
  const rows = Math.max(1, Math.floor(z.h / (u * 6)));
  for (let r = 0; r < rows; r += 1) {
    const y = z.y + (r + 0.5) * (z.h / rows);
    zd += `M${num(z.x)} ${num(y)}`;
    for (let x = z.x, i = 0; x < z.x + z.w - zig; x += zig, i += 1) {
      zd += `L${num(x + zig)} ${num(y + (i % 2 === 0 ? zig : 0))}`;
    }
  }
  ink.stroke(pal.outline, u * 0.14, zd, 0.6);
}

const drawers: Record<ModuleKind, (ctx: Ctx, z: Rect) => void> = {
  bga: drawBga,
  circles: drawCircles,
  dashes: drawDashes,
  dotcross: drawDotCross,
  hatch: drawHatch,
  header: drawHeader,
  ic: drawIc,
  passives: drawPassives,
  qfn: drawQfn,
  vias: drawVias,
};

export function buildCircuitModel(params: CircuitParams): WaferModel {
  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const u = waferUnitSize(params.scale) * 1.05;
  const gap = Math.max(0, Math.min(params.gap, Math.min(width, height) / 4));
  const pal = palettes[params.palette];
  const density = params.density / 100;
  const random = createRandom(hashString(`circuit:${params.seed}`));
  const sections: WaferSection[] = [];
  let elements = 0;

  // 1. Background grid: white dots plus faint blue crosses.
  if (params.grid) {
    const ink = new Ink();
    const pitch = u * 4;
    let crosses = "";
    for (let y = pitch / 2, row = 0; y < height; y += pitch, row += 1) {
      for (let x = pitch / 2, col = 0; x < width; x += pitch, col += 1) {
        ink.fill(pal.dot, rectPath(x - u * 0.12, y - u * 0.12, u * 0.24, u * 0.24), 0.75);
        if (row % 2 === 0 && col % 2 === 0) {
          crosses += `M${num(x - u * 0.9)} ${num(y)}h${num(u * 1.8)}M${num(x)} ${num(y - u * 0.9)}v${num(u * 1.8)}`;
        }
      }
    }
    ink.stroke(pal.grid, u * 0.18, crosses, 0.9);
    elements += ink.count;
    sections.push({ elementCount: ink.count, id: "grid", shapes: ink.shapes() });
  }

  const board: Rect = { h: height - gap * 2, w: width - gap * 2, x: gap, y: gap };
  if (board.w < u * 10 || board.h < u * 10) {
    return { elementCount: elements, height, sections, width };
  }

  if (params.style !== "board") {
    const back = new Ink();
    const traces = new Ink();
    const parts = new Ink();
    const input = {
      board,
      copper: params.copper,
      density,
      gap,
      inks: { back, parts, traces },
      pal,
      seed: params.seed,
      splitZones: (rect: Rect, minUnits: number, targetUnits: readonly [number, number], zoneGap: number) => {
        const out: { key: string; rect: Rect }[] = [];
        splitZones(rect, 0, params.style, params.seed, u, Math.max(gap * 0.5, zoneGap), out, minUnits, targetUnits);
        return out;
      },
      traces: params.traces,
      u,
    };
    if (params.style === "bus") drawBusStyle(input);
    else drawSchematicStyle(input);
    for (const [id, ink] of [["copper", back], ["traces", traces], ["components", parts]] as const) {
      elements += ink.count;
      sections.push({ elementCount: ink.count, id, shapes: ink.shapes() });
    }
    return { elementCount: elements, height, sections, width };
  }

  const zones: { key: string; rect: Rect }[] = [];
  const inner: Rect = { h: board.h - u * 8, w: board.w - u * 8, x: board.x + u * 4, y: board.y + u * 4 };
  splitZones(inner, 0, "z", params.seed, u, Math.max(gap, u * 3), zones);

  // 2. Copper pours under some zones.
  const pourInk = new Ink();
  zones.forEach((zone, index) => {
    const roll = hash01(hashString(zone.key), params.seed);
    if (roll >= (params.copper / 100) * 0.7) return;
    const grow = u * 1.5;
    const r = { h: zone.rect.h + grow * 2, w: zone.rect.w + grow * 2, x: zone.rect.x - grow, y: zone.rect.y - grow };
    pourInk.fill(index % 3 === 0 ? pal.pourAlt : pal.pour, octagon(r, u * 5), 0.45);
  });
  elements += pourInk.count;
  sections.push({ elementCount: pourInk.count, id: "copper", shapes: pourInk.shapes() });

  // 3. Components per zone.
  const pins: Pt[] = [];
  const parts = new Ink();
  zones.forEach((zone) => {
    const zoneRandom = createRandom(hashString(`c${params.seed}:m:${zone.key}`));
    const kind = moduleKinds[Math.floor(zoneRandom() * moduleKinds.length)]!;
    let element = 0;
    const zoneHash = hashString(zone.key) ^ params.seed;
    const ctx: Ctx = {
      density,
      ink: parts,
      pal,
      pins,
      random: zoneRandom,
      u,
      visible: () => {
        element += 1;
        return hash01(zoneHash, element) < density;
      },
    };
    drawers[kind](ctx, zone.rect);
  });

  // 4. Traces: orthogonal/45° buses between component pins.
  const traceInk = new Ink();
  const traceCount = Math.round((params.traces / 100) * Math.min(900, pins.length * 0.9 + zones.length));
  for (let t = 0; t < traceCount && pins.length >= 2; t += 1) {
    const a = pins[Math.floor(random() * pins.length)]!;
    const long = random() < 0.12;
    const b = long ? pins[Math.floor(random() * pins.length)]! : nearest(pins, a, random);
    if (a === b) continue;
    const color = pal.traces[Math.floor(random() * pal.traces.length)]!;
    const bus = random() < 0.4 ? 2 + Math.floor(random() * 7) : 1;
    const power = bus === 1 && random() < 0.08;
    const widthPx = u * (power ? 0.7 : 0.18);
    const horizontalFirst = random() < 0.5;
    const spacing = u * 0.6;
    let d = "";
    for (let k = 0; k < bus; k += 1) {
      const off = (k - (bus - 1) / 2) * spacing;
      const start: Pt = horizontalFirst ? [a[0], a[1] + off] : [a[0] + off, a[1]];
      const end: Pt = horizontalFirst ? [b[0], b[1] + off] : [b[0] + off, b[1]];
      d += polyPath(long ? sweep(start, end) : route(start, end, horizontalFirst, u * (2 + random() * 6) + Math.abs(off)), false);
    }
    traceInk.stroke(color, widthPx, d, 0.95);
    if (random() < 0.4) traceInk.stroke(pal.ring, u * 0.12, circlePath(b[0], b[1], u * 0.45));
  }
  // Short fan-out stubs from pins.
  for (let i = 0; i < pins.length; i += 1) {
    if (random() > params.traces / 100) continue;
    const [x, y] = pins[i]!;
    const len = u * (1.5 + random() * 4);
    const dir = Math.floor(random() * 8) * (Math.PI / 4);
    const ex = x + Math.cos(dir) * len;
    const ey = y + Math.sin(dir) * len;
    traceInk.stroke(pal.traces[i % pal.traces.length]!, u * 0.16, `M${num(x)} ${num(y)}L${num(ex)} ${num(ey)}`, 0.9);
    if (random() < 0.5) traceInk.fill(pal.ring, circlePath(ex, ey, u * 0.22));
  }
  elements += traceInk.count;
  sections.push({ elementCount: traceInk.count, id: "traces", shapes: traceInk.shapes() });
  elements += parts.count;
  sections.push({ elementCount: parts.count, id: "components", shapes: parts.shapes() });

  // 5. Board outline (dashed), mounting holes and corner pads — part of the Grid & outline switch.
  if (!params.grid) return { elementCount: elements, height, sections, width };
  const edge = new Ink();
  const dash = u * 1.2;
  let dashD = "";
  const perimeter: [Pt, Pt][] = [
    [[board.x, board.y], [board.x + board.w, board.y]],
    [[board.x + board.w, board.y], [board.x + board.w, board.y + board.h]],
    [[board.x + board.w, board.y + board.h], [board.x, board.y + board.h]],
    [[board.x, board.y + board.h], [board.x, board.y]],
  ];
  for (const [p0, p1] of perimeter) {
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const ux = (p1[0] - p0[0]) / len;
    const uy = (p1[1] - p0[1]) / len;
    for (let s = 0; s < len; s += dash * 2) {
      const e = Math.min(len, s + dash);
      dashD += `M${num(p0[0] + ux * s)} ${num(p0[1] + uy * s)}L${num(p0[0] + ux * e)} ${num(p0[1] + uy * e)}`;
    }
  }
  edge.stroke(pal.outline, u * 0.2, dashD);
  for (const [cx, cy, angle] of [
    [board.x + u * 2.5, board.y + u * 2.5, -Math.PI / 4],
    [board.x + board.w - u * 2.5, board.y + u * 2.5, Math.PI / 4],
    [board.x + board.w - u * 2.5, board.y + board.h - u * 2.5, -Math.PI / 4],
    [board.x + u * 2.5, board.y + board.h - u * 2.5, Math.PI / 4],
  ] as const) {
    edge.stroke(pal.via, u * 0.4, circlePath(cx, cy, u * 1.3));
    edge.fill(pal.pad, rotatedRect(cx + (angle > 0 ? -1 : 1) * u * 0.0, cy, u * 1.2, u * 0.5, angle));
  }
  elements += edge.count;
  sections.push({ elementCount: edge.count, id: "outline", shapes: edge.shapes() });

  return { elementCount: elements, height, sections, width };
}
