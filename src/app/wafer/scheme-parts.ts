import type { Port, Pt } from "./scheme-router";
import { directionIndex, directions, length } from "./scheme-router";
import { num, type WaferSection, type WaferShape } from "./wafer-model";

/** Drawing surface and building blocks shared by the Test mode patterns; geometry is in grid cells. */

export type Random = () => number;
export type Map2 = (p: Pt) => Pt;

export const DIAGONAL = Math.PI / 4;

/** Fisher-Yates; sorting with a random comparator is not repeatable. */
export function shuffle<T>(random: Random, items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

/* ---------- drawing ---------- */

export const KAPPA = 0.5523;

export function linePath(points: readonly Pt[], radius = 0, close = false): string {
  const at = (p: Pt): string => `${num(p[0])} ${num(p[1])}`;
  if (points.length < 2) return "";
  let d = `M${at(points[0]!)}`;
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i]!;
    const next = points[i + 1];
    const prev = points[i - 1]!;
    const lenA = length(p[0] - prev[0], p[1] - prev[1]);
    const lenB = next ? length(next[0] - p[0], next[1] - p[1]) : 0;
    const r = Math.min(radius, lenA / 2, lenB / 2);
    if (!next || r < 0.01) {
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

export function circlePath([cx, cy]: Pt, r: number, clockwise: boolean): string {
  const arc = `a${num(r)} ${num(r)} 0 1 ${clockwise ? 1 : 0}`;
  return `M${num(cx - r)} ${num(cy)}${arc} ${num(r * 2)} 0${arc} ${num(-r * 2)} 0z`;
}

export function signedArea(points: readonly Pt[]): number {
  return points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    return sum + x * ny - nx * y;
  }, 0);
}

/** One color. Solids wind one way and holes the other, so cut-outs survive every export. */
export class Pen {
  private readonly solids: string[] = [];
  private readonly strokes = new Map<number, string[]>();

  constructor(
    private readonly color: string,
    private readonly origin: Pt,
    private readonly cell: number,
    /** Line width in cells. */
    readonly lw: number,
  ) {}

  private px([x, y]: Pt): Pt {
    return [this.origin[0] + x * this.cell, this.origin[1] + y * this.cell];
  }

  polygon(points: readonly Pt[], hole = false): void {
    const px = points.map((p) => this.px(p));
    const clockwise = signedArea(px) > 0;
    this.solids.push(linePath(clockwise === hole ? px.reverse() : px, 0, true));
  }

  disc(center: Pt, r: number, hole = false): void {
    this.solids.push(circlePath(this.px(center), r * this.cell, !hole));
  }

  line(points: readonly Pt[], radius: number, width = this.lw, close = false): void {
    const px = Math.round(width * this.cell * 100) / 100;
    const list = this.strokes.get(px) ?? [];
    list.push(linePath(points.map((p) => this.px(p)), radius * this.cell, close));
    this.strokes.set(px, list);
  }

  section(id: string): WaferSection {
    const shapes: WaferShape[] = [...this.strokes].map(([strokeWidth, parts]) => ({
      d: parts.join(""),
      fill: null,
      opacity: 1,
      stroke: this.color,
      strokeWidth,
    }));
    let elementCount = this.solids.length;
    for (const parts of this.strokes.values()) elementCount += parts.length;
    if (this.solids.length > 0) {
      shapes.push({ d: this.solids.join(""), fill: this.color, opacity: 1, stroke: null, strokeWidth: 0 });
    }
    return { elementCount, id, shapes };
  }
}

export function box(cx: number, cy: number, hw: number, hh = hw): Pt[] {
  return [
    [cx - hw, cy - hh],
    [cx + hw, cy - hh],
    [cx + hw, cy + hh],
    [cx - hw, cy + hh],
  ];
}

/* ---------- components ---------- */

export type Part =
  | Readonly<{ kind: "snake"; reach: number; strokes: number }>
  | Readonly<{ kind: "coin"; style: "coin" | "disc" | "solid" }>
  | Readonly<{ kind: "chip"; style: "quad" | "coin" | "window" }>
  | Readonly<{ kind: "trio" }>
  | Readonly<{ kind: "quad" }>
  | Readonly<{ kind: "pins"; first: number; gap: number; pins: number; rows: 1 | 2 }>
  | Readonly<{ kind: "pair" }>
  | Readonly<{ kind: "die"; hh: number; hw: number; solid: boolean }>;

export type Component = Readonly<{
  angle: number;
  hh: number;
  hw: number;
  part: Part;
  ports: readonly Port[];
  x: number;
  y: number;
}>;

export const SNAKE_PITCH = 1.5;
/** Pin radius; pins sit two cells apart. */
export const PIN = 0.74;
export const COIN = 1.55;
export const CHIP = 4;

/** Half width and half height in cells. */
export function partSize(part: Part): Pt {
  switch (part.kind) {
    case "snake":
      return [((part.strokes - 1) * SNAKE_PITCH) / 2, part.reach];
    case "coin":
      return [COIN, COIN];
    case "chip":
      return [CHIP, CHIP];
    case "trio":
      return [3.5, 0.9];
    case "quad":
      return [2.1, 2.1];
    case "pins":
      return [part.pins - 1 + PIN, part.gap / 2 + PIN];
    case "pair":
      return [2.7, 1.1];
    case "die":
      return [part.hw, part.hh];
  }
}

export function place(x: number, y: number, angle: number): Map2 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return ([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos];
}

/** A port on the part's local axis `side` (0 = +u, 1 = +v, 2 = -u, 3 = -v), `edge` away from its middle. */
export function makePort(x: number, y: number, angle: number, side: number, edge: number, offset = 0): Port {
  const heading = angle + (side * Math.PI) / 2;
  const dir = directionIndex(Math.cos(heading), Math.sin(heading));
  const [dx, dy] = directions[dir]!;
  const step = length(dx, dy);
  const reach = Math.floor((edge + 1) / step + 0.02) + 1;
  const ox = (-dy / step) * offset;
  const oy = (dx / step) * offset;
  return {
    at: [x + ox + (dx / step) * edge, y + oy + (dy / step) * edge],
    dir,
    out: [Math.round(x + ox + dx * reach), Math.round(y + oy + dy * reach)],
  };
}

export function createComponent(part: Part, x: number, y: number, angle: number): Component {
  const [hw, hh] = partSize(part);
  const sides = [0, 1, 2, 3];
  let ports: Port[] = [];
  if (part.kind === "snake") ports = [0, 2].map((side) => makePort(x, y, angle, side, hw + 0.8));
  else if (part.kind === "coin") ports = sides.map((side) => makePort(x, y, angle, side, hw - 0.1));
  else if (part.kind === "chip") {
    const offsets = angle === 0 ? [-2, 2] : [0];
    ports = sides.flatMap((side) => offsets.map((offset) => makePort(x, y, angle, side, hw, offset)));
  }
  return { angle, hh, hw, part, ports, x, y };
}

/** Drawn half size; the big chip grows half as fast so it never reaches the lines around it. */
export function bodySize(component: Component, scale: number): number {
  return component.hw * (component.part.kind === "chip" ? 1 + (scale - 1) / 2 : scale);
}

export function drawComponent(pen: Pen, component: Component, after: Map2, scale: number): void {
  const { angle, hh, part, x, y } = component;
  const hw = part.kind === "snake" ? component.hw : bodySize(component, scale);
  const k = hw / component.hw;
  const local = place(x, y, angle);
  const map: Map2 = (p) => after(local(p));
  const square = (u: number, v: number, half: number, hole = false): void =>
    pen.polygon(box(u, v, half).map(map), hole);
  const grid2 = (offset: number, half: number, hole = false): void => {
    for (const u of [-1, 1]) for (const v of [-1, 1]) square(u * offset, v * offset, half, hole);
  };
  const eye = (hole: number, dot: number): void => {
    pen.disc(map([0, 0]), hole, true);
    pen.disc(map([0, 0]), dot);
  };
  switch (part.kind) {
    case "snake": {
      const points: Pt[] = [[-hw - 0.8, 0], [-hw, 0]];
      for (let i = 0; i < part.strokes; i += 1) {
        const u = -hw + i * SNAKE_PITCH;
        const way = i % 2 === 0 ? 1 : -1;
        if (i > 0) points.push([u, -way * hh]);
        if (i < part.strokes - 1) points.push([u, way * hh]);
      }
      points.push([hw, 0], [hw + 0.8, 0]);
      pen.line(points.map(map), SNAKE_PITCH / 2);
      return;
    }
    case "coin":
      if (part.style === "disc") pen.disc(map([0, 0]), hw);
      else square(0, 0, hw);
      if (part.style !== "solid") eye(hw * 0.62, hw * 0.32);
      return;
    case "chip":
      // Only this one large square is ever outlined; everything small is solid.
      if (part.style === "quad") {
        pen.line(box(0, 0, hw - pen.lw * 0.6).map(map), 0, pen.lw * 1.2, true);
        grid2(1.35 * k, 0.95 * k);
        return;
      }
      square(0, 0, hw);
      if (part.style === "coin") eye(hw * 0.62, hw * 0.34);
      else grid2(1.4 * k, 0.95 * k, true);
      return;
    case "trio":
      for (const u of [-1, 0, 1]) square(u * 2.6 * (k > 1 ? 1 + (k - 1) / 4 : k), 0, 0.9 * k);
      return;
    case "quad":
      grid2(1.2 * k, 0.9 * k);
      return;
    case "pins":
      for (let row = 0; row < part.rows; row += 1) {
        for (let i = 0; i < part.pins; i += 1) {
          const u = i * 2 - (part.pins - 1);
          const v = (row - (part.rows - 1) / 2) * part.gap;
          // The first pin is square, as on a real footprint.
          if (row === 0 && i === part.first) square(u, v, PIN * scale);
          else pen.disc(map([u, v]), PIN * scale);
        }
      }
      return;
    case "pair":
      for (const u of [-1, 1]) pen.disc(map([u * 1.6, 0]), 1.1 * scale);
      return;
    case "die":
      if (part.solid) pen.polygon(box(0, 0, part.hw, part.hh).map(map));
      else pen.line(box(0, 0, part.hw - pen.lw / 2, part.hh - pen.lw / 2).map(map), 0, pen.lw * 1.2, true);
  }
}

/* ---------- composition ---------- */

export type ExitStyle = "launch" | "pad" | "disc" | "dot" | "plain";
export type Wire = Readonly<{ exit?: ExitStyle; points: readonly Pt[] }>;
export type Drawn = Readonly<{ after: Map2; component: Component }>;
/** Where a wire meets a component; bridges the gap when the component is drawn smaller. */
export type Link = Drawn & Readonly<{ port: Port }>;
export type Layout = Readonly<{
  drawn: readonly Drawn[];
  links: readonly Link[];
  score: number;
  wires: readonly Wire[];
}>;

export type Area = Readonly<{
  /** Solid middle the circuit starts from; null when the circuit sits on top of the center. */
  core: Pt | null;
  /** Half width and half height in cells. */
  a: number;
  b: number;
  detail: number;
  irregularity: number;
}>;

export const identity: Map2 = (p) => p;

export function distance(a: Pt, b: Pt): number {
  return length(a[0] - b[0], a[1] - b[1]);
}

export function simplify(points: readonly Pt[]): Pt[] {
  const result: Pt[] = [];
  for (const p of points) {
    const b = result[result.length - 1];
    if (b && distance(b, p) < 0.01) continue;
    const a = result[result.length - 2];
    if (a && b && Math.abs((b[0] - a[0]) * (p[1] - b[1]) - (b[1] - a[1]) * (p[0] - b[0])) < 0.02) result.pop();
    result.push(p);
  }
  return result;
}

