import {
  createRandom,
  hashString,
  num,
  type WaferModel,
  type WaferSection,
  type WaferShape,
} from "./wafer-model";

/**
 * Test mode: a solid center surrounded by (or covered with) one organized circuit scheme.
 * Every motif is authored once for half a side in local coordinates and mirrored to all sides:
 *   t = distance from the side's middle, d = distance away from the core edge.
 * At depth d a side may use |t| <= L + d, so neighbouring sides meet on the 45° corner diagonal.
 */

export type SchemeTypeId = "traces" | "leadframe" | "pads" | "resonator" | "loops" | "mix";
export type SchemePlacementId = "outside" | "top" | "both";
export type SchemeCenterId = "square" | "wide";

export const schemeTypeOptions: readonly { label: string; value: SchemeTypeId }[] = [
  { label: "Traces", value: "traces" },
  { label: "Lead frame", value: "leadframe" },
  { label: "Pads", value: "pads" },
  { label: "Resonator", value: "resonator" },
  { label: "Loops", value: "loops" },
  { label: "Mix", value: "mix" },
];
export const schemePlacementOptions: readonly { label: string; value: SchemePlacementId }[] = [
  { label: "Outside", value: "outside" },
  { label: "On top", value: "top" },
  { label: "Both", value: "both" },
];
export const schemeCenterOptions: readonly { label: string; value: SchemeCenterId }[] = [
  { label: "Square", value: "square" },
  { label: "16:9", value: "wide" },
];

function isOption<T extends string>(options: readonly { value: T }[], value: unknown): value is T {
  return options.some((option) => option.value === value);
}
export const isSchemeTypeId = (value: unknown): value is SchemeTypeId => isOption(schemeTypeOptions, value);
export const isSchemePlacementId = (value: unknown): value is SchemePlacementId =>
  isOption(schemePlacementOptions, value);
export const isSchemeCenterId = (value: unknown): value is SchemeCenterId => isOption(schemeCenterOptions, value);

export type SchemeParams = Readonly<{
  center: SchemeCenterId;
  centerColor: string;
  centerSize: number;
  height: number;
  insideColor: string;
  lines: number;
  outsideColor: string;
  placement: SchemePlacementId;
  seed: number;
  size: number;
  type: SchemeTypeId;
  weight: number;
  width: number;
}>;

type Pt = readonly [number, number];
type Random = () => number;
type SingleType = Exclude<SchemeTypeId, "mix">;

/* ---------- drawing surface ---------- */

/** One color; batches fills and strokes so exports stay small and easy to recolor. */
class Pen {
  private readonly fills: string[] = [];
  private readonly strokes = new Map<number, string[]>();
  count = 0;

  constructor(private readonly color: string) {}

  fill(d: string): void {
    this.fills.push(d);
    this.count += 1;
  }

  stroke(width: number, d: string): void {
    const key = Math.round(width * 100) / 100;
    const list = this.strokes.get(key);
    if (list) list.push(d);
    else this.strokes.set(key, [d]);
    this.count += 1;
  }

  shapes(): WaferShape[] {
    const strokes = [...this.strokes].map(([strokeWidth, parts]) => ({
      d: parts.join(""),
      fill: null,
      opacity: 1,
      stroke: this.color,
      strokeWidth,
    }));
    if (this.fills.length === 0) return strokes;
    return [...strokes, { d: this.fills.join(""), fill: this.color, opacity: 1, stroke: null, strokeWidth: 0 }];
  }
}

const KAPPA = 0.5523;

/** Polyline path; `radius` rounds every corner (used for serpentine resonators). */
function linePath(points: readonly Pt[], radius = 0, close = false): string {
  const at = (p: Pt): string => `${num(p[0])} ${num(p[1])}`;
  if (points.length < 2) return "";
  let d = `M${at(points[0]!)}`;
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i]!;
    const next = points[i + 1];
    if (!next || radius <= 0) {
      d += `L${at(p)}`;
      continue;
    }
    const prev = points[i - 1]!;
    const lenA = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    const lenB = Math.hypot(next[0] - p[0], next[1] - p[1]);
    const r = Math.min(radius, lenA / 2, lenB / 2);
    if (r < 0.01) {
      d += `L${at(p)}`;
      continue;
    }
    const toward = (q: Pt, len: number, distance: number): Pt => [
      p[0] + ((q[0] - p[0]) / len) * distance,
      p[1] + ((q[1] - p[1]) / len) * distance,
    ];
    d += `L${at(toward(prev, lenA, r))}C${at(toward(prev, lenA, r * (1 - KAPPA)))} ${at(toward(next, lenB, r * (1 - KAPPA)))} ${at(toward(next, lenB, r))}`;
  }
  return close ? `${d}z` : d;
}

function circlePath(cx: number, cy: number, r: number): string {
  return `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(r * 2)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-r * 2)} 0z`;
}

function rectPoints(cx: number, cy: number, w: number, h: number): Pt[] {
  return [
    [cx - w / 2, cy - h / 2],
    [cx + w / 2, cy - h / 2],
    [cx + w / 2, cy + h / 2],
    [cx - w / 2, cy + h / 2],
  ];
}

type Map2 = (t: number, d: number) => Pt;

/** Draws in side-local coordinates and repeats the mark through every mirror. */
class Side {
  constructor(
    /** Half length of the core edge this side sits on. */
    readonly L: number,
    private readonly maps: readonly Map2[],
    private readonly pen: Pen,
    private readonly lw: number,
  ) {}

  private mapsFor(t: number): readonly Map2[] {
    // Marks on the axis are their own mirror image; draw them once.
    return Math.abs(t) < 0.01 ? this.maps.filter((_, index) => index % 2 === 0) : this.maps;
  }

  line(points: readonly Pt[], width = this.lw, radius = 0): void {
    const onAxis = points.every(([t]) => Math.abs(t) < 0.01);
    for (const map of onAxis ? this.mapsFor(0) : this.maps) {
      this.pen.stroke(width, linePath(points.map(([t, d]) => map(t, d)), radius));
    }
  }

  outline(points: readonly Pt[], width = this.lw): void {
    for (const map of this.maps) this.pen.stroke(width, linePath(points.map(([t, d]) => map(t, d)), 0, true));
  }

  dot(t: number, d: number, r: number): void {
    for (const map of this.mapsFor(t)) this.pen.fill(circlePath(...map(t, d), r));
  }

  ring(t: number, d: number, r: number, width = this.lw): void {
    for (const map of this.mapsFor(t)) this.pen.stroke(width, circlePath(...map(t, d), r));
  }

  /** Axis-aligned box: `along` is its size on t, `deep` on d. */
  box(t: number, d: number, along: number, deep: number, filled = true): void {
    for (const map of this.mapsFor(t)) {
      const path = linePath(rectPoints(t, d, along, deep).map(([x, y]) => map(x, y)), 0, true);
      if (filled) this.pen.fill(path);
      else this.pen.stroke(this.lw, path);
    }
  }
}

type Frame = Readonly<{
  /** Corner reserve: motifs stay out of the outer 2c × 2c corner squares. */
  c: number;
  /** Depth available outside the core. */
  depth: number;
  lw: number;
  pitch: number;
  random: Random;
  /** [top/bottom, left/right]; a square core makes them identical. */
  sides: readonly Side[];
}>;

function chance(random: Random, probability: number): boolean {
  return random() < probability;
}

function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

function pinPositions(L: number, pitch: number): number[] {
  const count = Math.max(1, Math.floor((L - pitch * 0.35) / pitch));
  return Array.from({ length: count }, (_, i) => (i + 0.5) * pitch);
}

type Terminal = "dot" | "ring" | "square" | "bar";

/** Ends a line that arrives along d; returns where the line itself should stop. */
function drawTerminal(side: Side, kind: Terminal, t: number, d: number, r: number): number {
  if (kind === "dot") side.dot(t, d - r, r);
  else if (kind === "ring") {
    side.ring(t, d - r, r);
    return d - r * 2;
  } else if (kind === "square") side.box(t, d - r, r * 2, r * 2);
  else side.box(t, d - r * 1.8, r * 1.5, r * 3.6);
  return d - r;
}

/** Small package with legs on the two edges parallel to t. */
function drawPackage(side: Side, t: number, d: number, along: number, deep: number, filled: boolean, lw: number): void {
  side.box(t, d, along, deep, filled);
  const legs = Math.max(2, Math.min(6, Math.floor(along / (lw * 4))));
  const leg = Math.max(lw * 2, deep * 0.22);
  for (let i = 0; i < legs; i += 1) {
    const x = t - along / 2 + ((i + 0.5) * along) / legs;
    side.line([[x, d - deep / 2], [x, d - deep / 2 - leg]]);
    side.line([[x, d + deep / 2], [x, d + deep / 2 + leg]]);
  }
  if (!filled) side.dot(t, d, Math.min(along, deep) * 0.12);
}

/* ---------- circuit types ---------- */

/** Parallel bus from chip pins: groups fan apart with 45° bends and end in terminals. */
function drawTraces({ c, depth: D, lw, pitch: p, random, sides }: Frame): void {
  const groups = pick(random, [1, 2, 3, 3, 4]);
  const bend = D * (0.12 + random() * 0.1);
  const spread = 0.8 + random() * 0.2;
  const endStyle = pick(random, ["flat", "stairs", "vee", "alternate"] as const);
  const terminal = pick<Terminal>(random, ["dot", "ring", "square", "dot"]);
  const pinFilled = chance(random, 0.5);
  const pinDepth = Math.min(D * 0.09, p * 1.1);
  const parts = chance(random, 0.75);
  const partFilled = chance(random, 0.4);
  const r = Math.min(D * 0.08, Math.max(lw * 1.1, p * 0.27));

  for (const side of sides) {
    const pins = pinPositions(side.L, p);
    const n = pins.length;
    const maxShift = Math.max(0, Math.min(D * 0.58, side.L + D - c * 2 - p * 0.5 - pins[n - 1]!)) * spread;
    const stagger = Math.min(p * 0.414, (D * 0.2) / n);
    const groupOf = (i: number): number => Math.min(groups - 1, Math.floor((i * groups) / n));
    const startOf = (i: number): number => pinDepth + bend + (n - 1 - i) * stagger;
    const shiftOf = (g: number): number => {
      const wanted = groups === 1 ? maxShift * 0.6 : (g / (groups - 1)) * maxShift;
      const first = pins.findIndex((_, i) => groupOf(i) === g);
      // Leave room for the terminal so no line runs past the figure's edge.
      return Math.max(0, Math.min(wanted, D - startOf(Math.max(0, first)) - r * 3));
    };

    pins.forEach((t, i) => {
      const g = groupOf(i);
      const shift = shiftOf(g);
      const start = startOf(i);
      const first = pins.findIndex((_, j) => groupOf(j) === g);
      const size = pins.filter((_, j) => groupOf(j) === g).length;
      const local = i - first;
      const step = r * 2.6;
      const back =
        endStyle === "flat"
          ? 0
          : endStyle === "stairs"
            ? (local % 4) * step
            : endStyle === "alternate"
              ? (local % 2) * step * 1.2
              : Math.min(Math.abs(local - (size - 1) / 2), 4) * step;
      const end = Math.max(start + shift + r * 3, D - back);
      side.box(t, pinDepth / 2, p * 0.5, pinDepth, pinFilled);
      const stop = drawTerminal(side, terminal, t + shift, end, r);
      side.line([[t, pinDepth], [t, start], [t + shift, start + shift], [t + shift, stop]]);
    });

    // Components sit centred in the open wedges between neighbouring groups.
    if (!parts) continue;
    for (let g = 0; g + 1 < groups; g += 1) {
      const left = pins.filter((_, i) => groupOf(i) === g).pop();
      const rightIndex = pins.findIndex((_, i) => groupOf(i) === g + 1);
      if (left === undefined || rightIndex < 0) continue;
      const from = left + shiftOf(g) + p * 0.9;
      const to = pins[rightIndex]! + shiftOf(g + 1) - p * 0.9;
      const clearFrom = startOf(rightIndex) + shiftOf(g + 1);
      const along = Math.min(to - from, D * 0.3);
      const deep = Math.min((D - clearFrom) * 0.5, along * 0.7);
      if (along > p * 1.2 && deep > lw * 4) {
        drawPackage(side, (from + to) / 2, (clearFrom + D) / 2, along, deep, partFilled, lw);
      }
    }
  }
}

/** Lead frame: thick leads fan from the die to a ring of bars. */
function drawLeadframe({ c, depth: D, lw, pitch: p, random, sides }: Frame): void {
  const knee = 0.06 + random() * 0.1;
  const fanEnd = 0.48 + random() * 0.1;
  const barStyle = pick(random, ["solid", "outline", "line"] as const);
  const blobs = chance(random, 0.65);
  const rail = chance(random, 0.6);
  const split = chance(random, 0.35);
  const barWidth = 0.42 + random() * 0.18;

  for (const side of sides) {
    const pins = pinPositions(side.L, p);
    const n = pins.length;
    const outer = Math.min(p * 2.6, (side.L + D * fanEnd * 0.86) / n, (side.L + D - c * 2 - p * 0.3) / n);
    const lead = Math.min(Math.max(lw * 1.5, p * 0.3), p * 0.5);
    const barEnd = rail ? D * 0.93 : D;
    const barStart = D * (fanEnd + 0.15);
    pins.forEach((t, i) => {
      const x = (i + 0.5) * outer;
      const tip = D * (fanEnd + 0.07);
      side.line([[t, D * 0.03], [t, D * knee], [x, D * fanEnd], [x, tip]], lead);
      if (blobs) side.dot(x, tip, Math.min(outer * 0.34, lead * 1.05));
      const pieces: readonly Pt[] = split
        ? [[barStart, barStart + (barEnd - barStart) * 0.44], [barStart + (barEnd - barStart) * 0.56, barEnd]]
        : [[barStart, barEnd]];
      for (const [from, to] of pieces) {
        if (barStyle === "line") side.line([[x, from + lead / 2], [x, to - lead / 2]], Math.min(outer * 0.5, lead * 1.5));
        else side.box(x, (from + to) / 2, outer * barWidth, to - from, barStyle === "solid");
      }
    });
    if (rail) side.line([[0, D], [outer * n, D]], lw * 1.4);
  }
}

/** Rows of round pads joined to the die by straight runs and half-pitch jogs. */
function drawPads({ c, depth: D, lw, pitch, random, sides }: Frame): void {
  const q = pitch * 1.35;
  const rows = Math.max(2, Math.min(pick(random, [2, 3, 3, 4]), Math.floor((D * 0.8) / (q * 1.1))));
  const first = D * (0.2 + random() * 0.1);
  const r = Math.max(lw * 1.5, q * 0.25);
  const hollowRow = chance(random, 0.6) ? Math.floor(random() * rows) : -1;
  const squareEvery = pick(random, [0, 0, 4, 5]);
  const wrap = chance(random, 0.8);
  const depthOf = (row: number): number => first + ((D - r - first) * row) / (rows - 1);
  const gapTo = (row: number): number => (row === hollowRow ? r : 0);

  for (const side of sides) {
    for (let row = 0; row < rows; row += 1) {
      const d = depthOf(row);
      const last = row === rows - 1;
      const limit = last ? Math.min(side.L + d - q * 0.6, side.L + D - c * 2 - r - lw) : side.L - q * 0.2;
      const offset = row % 2 === 0 ? 0.5 : 0;
      for (let i = 0; (i + offset) * q <= limit; i += 1) {
        const t = (i + offset) * q;
        if (row === hollowRow) side.ring(t, d, r);
        else if (squareEvery && i % squareEvery === squareEvery - 1) side.box(t, d, r * 2, r * 2);
        else side.dot(t, d, r);

        const from = d - gapTo(row);
        if (t <= side.L - q * 0.2) {
          if (row <= 1) side.line([[t, 0], [t, from]]);
          else if (t < 0.01) side.line([[0, depthOf(row - 2) + gapTo(row - 2)], [0, from]]);
          else {
            const below = depthOf(row - 1) + gapTo(row - 1);
            const bend = below + (from - below - q / 2) / 2;
            side.line([[t - q / 2, below], [t - q / 2, bend], [t, bend + q / 2], [t, from]]);
          }
        } else if (wrap && last) {
          // 45° link around the corner; the neighbouring side draws the other half.
          const x = t - side.L;
          const middle = (x + d) / 2;
          if (middle < D - c * 2 - lw && x < d) {
            const inset = gapTo(row) * Math.SQRT1_2;
            side.line([[t + inset, d - inset], [side.L + middle, middle]]);
          }
        }
      }
    }
  }
}

/** Superconducting-chip look: serpentine resonators, couplers and flared launch pads. */
function drawResonator({ c, depth: D, lw, pitch: p, random, sides }: Frame): void {
  const along = chance(random, 0.5);
  const fingers = pick(random, along ? [4, 5, 6] : [5, 7]);
  const w = lw * 1.25;
  const launcherFilled = chance(random, 0.35);
  const coupler = pick(random, ["cross", "box", "ring"] as const);
  const axis = pick(random, ["chips", "line", "none"] as const);
  const diagonal = chance(random, 0.75);
  const d0 = D * 0.16;
  const d1 = D * 0.56;

  for (const side of sides) {
    const x0 = Math.max(p * 0.9, side.L * 0.2);
    const x1 = Math.min(side.L + D * 0.1, x0 + D * 0.62);
    const center = (x0 + x1) / 2;
    let exit = center;
    const points: Pt[] = [];
    let radius: number;
    if (along) {
      const step = (d1 - d0) / (fingers - 1);
      radius = step / 2;
      points.push([center, 0], [center, d0]);
      for (let j = 0; j < fingers; j += 1) {
        const x = j % 2 === 0 ? x1 : x0;
        points.push([x, d0 + j * step]);
        if (j < fingers - 1) points.push([x, d0 + (j + 1) * step]);
      }
      points.pop();
      points.push([center, d1], [center, D * 0.66]);
    } else {
      const step = (x1 - x0) / (fingers - 1);
      radius = step / 2;
      exit = x1;
      points.push([x0, 0]);
      for (let j = 0; j < fingers; j += 1) {
        const x = x0 + j * step;
        if (j > 0) points.push([x, j % 2 === 1 ? d1 : d0]);
        if (j < fingers - 1) points.push([x, j % 2 === 0 ? d1 : d0]);
      }
      points.push([x1, D * 0.66]);
    }
    side.line(points, w, radius);

    // Coupler between the resonator and its launch pad.
    const s = D * 0.045;
    const mid = D * 0.66 + s;
    if (coupler === "ring") side.ring(exit, mid, s);
    else side.box(exit, mid, s * 2, s * 2, coupler === "box");
    if (coupler === "cross") side.dot(exit, mid, s * 0.4);
    const neck = D * 0.84;
    side.line([[exit, mid + s], [exit, neck]], w);

    // Flared launch pad at the outer edge.
    const half = Math.min(D * 0.08, side.L + D - c * 2 - exit);
    const flare: Pt[] = [[exit - w * 0.6, neck], [exit + w * 0.6, neck], [exit + half, D * 0.92], [exit + half, D], [exit - half, D], [exit - half, D * 0.92]];
    side.outline(flare);
    if (launcherFilled) side.box(exit, D * 0.96, half * 2, D * 0.08);

    if (axis === "line") {
      side.line([[0, 0], [0, D * 0.9]], lw);
      side.dot(0, D * 0.9, s * 0.8);
      side.ring(0, D * 0.9, s * 1.5);
    } else if (axis === "chips") {
      const size = Math.min(s * 1.7, x0 * 0.8);
      for (let i = 0; i < 3; i += 1) side.box(0, D * 0.8 + (i - 1) * size * 1.6, size, size, i !== 1);
    }
  }
  if (diagonal) {
    const end = D - c * 2;
    for (const side of sides.slice(0, 1)) {
      side.line([[side.L, 0], [side.L + end, end]], w);
      side.ring(side.L + end * 0.5, end * 0.5, D * 0.03);
    }
  }
}

/** Nested loops around the die, broken in the middle of every side by their feed lines. */
function drawLoops({ c, depth: D, lw, pitch: p, random, sides }: Frame): void {
  const shortest = Math.min(...sides.map((side) => side.L));
  const count = Math.max(2, Math.min(12, Math.floor((shortest - p * 0.3) / p), Math.floor((D * 0.85) / Math.max(lw * 2.4, p * 0.7))));
  const keep = pick(random, ["all", "pairs", "alternate", "alternate"] as const);
  const chamfer = Math.min(0.94, Math.max(0.5, (D - c * 2 - lw * 2) / D)) * (0.82 + random() * 0.18);
  const square = chance(random, 0.25) && c < D * 0.08;
  const beads = chance(random, 0.6);
  const r = Math.max(lw * 1.4, Math.min(p * 0.3, (D / count) * 0.32));
  const first = D * 0.13;

  for (const side of sides) {
    for (let i = 0; i < count; i += 1) {
      if (keep === "pairs" && i % 3 === 2) continue;
      const d = first + ((D - first) * i) / (count - 1);
      const gap = (count - 1 - i + 0.5) * p;
      const m = square ? d : d * chamfer;
      const bendAt = Math.max(gap + p * 0.3, side.L + 2 * m - d);
      const fed = keep !== "alternate" || i % 2 === 0;
      const run: Pt[] = [[bendAt, d], [side.L + m, m]];
      if (fed) side.line([[gap, 0], [gap, d], ...run]);
      else {
        side.line([[gap, d], ...run]);
        side.dot(gap, d, r);
      }
      if (beads && i % 2 === 1) side.dot((gap + bendAt) / 2, d, r);
    }
  }
}

const drawers: Record<SingleType, (frame: Frame) => void> = {
  leadframe: drawLeadframe,
  loops: drawLoops,
  pads: drawPads,
  resonator: drawResonator,
  traces: drawTraces,
};

type CornerKind = "none" | "square" | "quad" | "target" | "package" | "outline";

function drawCorner(side: Side, kind: CornerKind, depth: number, c: number, lw: number): void {
  if (kind === "none") return;
  const t = side.L + depth - c;
  const d = depth - c;
  const s = c * 0.86;
  if (kind === "square") side.box(t, d, s * 2, s * 2);
  else if (kind === "outline") {
    side.box(t, d, s * 2, s * 2, false);
    side.box(t, d, s * 0.9, s * 0.9);
  } else if (kind === "target") {
    side.ring(t, d, s);
    side.ring(t, d, s * 0.6);
    side.dot(t, d, s * 0.24);
  } else if (kind === "quad") {
    for (const x of [-1, 1]) for (const y of [-1, 1]) side.box(t + x * s * 0.6, d + y * s * 0.6, s * 0.8, s * 0.8);
    side.line([[t - s, d], [t + s, d]]);
    side.line([[t, d - s], [t, d + s]]);
  } else {
    drawPackage(side, t, d, s * 1.3, s * 1.2, false, lw);
  }
}

/** Die drawn when the circuit sits on top of the center. */
function drawCore(pen: Pen, cx: number, cy: number, a: number, b: number, lw: number, random: Random): void {
  const rect = (scale: number): string => linePath(rectPoints(cx, cy, a * 2 * scale, b * 2 * scale), 0, true);
  const motif = pick(random, ["lattice", "nested", "cross", "solid"] as const);
  if (motif === "solid") {
    pen.fill(rect(1));
    return;
  }
  pen.stroke(lw * 1.4, rect(1));
  if (motif === "nested") {
    pen.stroke(lw, rect(0.72));
    pen.fill(rect(0.42));
  } else if (motif === "lattice") {
    const step = Math.max(lw * 4, b / 4);
    const cols = Math.max(1, Math.round((a * 1.5) / step));
    const rows = Math.max(1, Math.round((b * 1.5) / step));
    for (let i = 0; i < cols; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        pen.fill(circlePath(cx + (i - (cols - 1) / 2) * step, cy + (j - (rows - 1) / 2) * step, Math.max(lw * 0.8, step * 0.13)));
      }
    }
  } else {
    const s = Math.min(a, b) * 0.36;
    for (const x of [-1, 1]) for (const y of [-1, 1]) pen.fill(linePath(rectPoints(cx + x * s, cy + y * s, s * 1.2, s * 1.2), 0, true));
    pen.stroke(lw, linePath([[cx - a * 0.8, cy], [cx + a * 0.8, cy]]));
    pen.stroke(lw, linePath([[cx, cy - b * 0.8], [cx, cy + b * 0.8]]));
  }
}

function drawScheme(
  pen: Pen,
  center: Pt,
  a: number,
  b: number,
  depth: number,
  type: SchemeTypeId,
  lines: number,
  weight: number,
  random: Random,
): void {
  const [cx, cy] = center;
  const ring = (halfA: number, halfB: number, ringDepth: number, kind: SingleType, corner: CornerKind): void => {
    const pitch = (halfB * 2) / (lines + 0.7);
    const lw = Math.min(weight, pitch * 0.4);
    const sides = [
      new Side(halfA, [
        (t, d) => [cx + t, cy - halfB - d],
        (t, d) => [cx - t, cy - halfB - d],
        (t, d) => [cx + t, cy + halfB + d],
        (t, d) => [cx - t, cy + halfB + d],
      ], pen, lw),
      new Side(halfB, [
        (t, d) => [cx + halfA + d, cy + t],
        (t, d) => [cx + halfA + d, cy - t],
        (t, d) => [cx - halfA - d, cy + t],
        (t, d) => [cx - halfA - d, cy - t],
      ], pen, lw),
    ];
    const c = corner === "none" ? ringDepth * 0.03 : ringDepth * (0.11 + random() * 0.05);
    drawers[kind]({ c, depth: ringDepth, lw, pitch, random, sides });
    drawCorner(sides[0]!, corner, ringDepth, c, lw);
  };
  const corner = pick<CornerKind>(random, ["square", "quad", "target", "package", "outline", "none"]);
  if (type !== "mix") {
    ring(a, b, depth, type, corner);
    return;
  }
  // Mix: one type close to the die, a frame line, and a different type around it.
  const innerType = pick<SingleType>(random, ["traces", "leadframe", "loops", "pads"]);
  const outerType = pick(
    random,
    (["traces", "leadframe", "pads", "resonator", "loops"] as const).filter((kind) => kind !== innerType),
  );
  const inner = depth * (0.4 + random() * 0.08);
  const space = depth * 0.035;
  ring(a, b, inner, innerType, "none");
  const fa = a + inner + space;
  const fb = b + inner + space;
  pen.stroke(weight * 1.3, linePath(rectPoints(cx, cy, fa * 2, fb * 2), 0, true));
  ring(fa, fb, depth - inner - space, outerType, corner);
}

export function buildSchemeModel(params: SchemeParams): WaferModel {
  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const aspect = params.center === "wide" ? 16 / 9 : 1;
  const onTop = params.placement === "top";
  const share = onTop ? 1 : Math.min(0.85, Math.max(0.1, params.centerSize / 100));
  // Equal depth on all four sides; scale the whole figure to fit the canvas.
  const fit = params.size / 100;
  const half = Math.min((height / 2) * fit, ((width / 2) * fit) / (aspect * share + 1 - share));
  const b = half * share;
  const a = b * aspect;
  const center: Pt = [width / 2, height / 2];
  const weight = params.weight * (Math.min(width, height) / 1080);
  const lines = Math.max(4, Math.round(params.lines));
  const random = (key: string): Random => createRandom(hashString(`scheme:${params.seed}:${params.type}:${key}`));

  const sections: WaferSection[] = [
    {
      elementCount: 1,
      id: "center",
      shapes: [{ d: linePath(rectPoints(center[0], center[1], a * 2, b * 2), 0, true), fill: params.centerColor, opacity: 1, stroke: null, strokeWidth: 0 }],
    },
  ];
  const add = (id: string, pen: Pen): void => {
    sections.push({ elementCount: pen.count, id, shapes: pen.shapes() });
  };
  if (!onTop) {
    const pen = new Pen(params.outsideColor);
    const space = (half - b) * 0.04;
    drawScheme(pen, center, a + space, b + space, half - b - space, params.type, lines, weight, random("outside"));
    add("circuit-outside", pen);
  }
  if (params.placement !== "outside") {
    const pen = new Pen(params.insideColor);
    const r = random("inside");
    const edge = b * 0.92;
    const coreB = edge * 0.3;
    const coreA = a - (b - edge) - (edge - coreB);
    const insideWeight = onTop ? weight : weight * 0.7;
    drawCore(pen, center[0], center[1], coreA, coreB, insideWeight, r);
    drawScheme(pen, center, coreA, coreB, edge - coreB, params.type, lines, insideWeight, r);
    add("circuit-on-top", pen);
  }
  return {
    elementCount: sections.reduce((total, section) => total + section.elementCount, 0),
    height,
    sections,
    width,
  };
}
