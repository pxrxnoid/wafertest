import { createRandom, hash01, hashString, num } from "./wafer-model";

export type Pt = readonly [number, number];
export type Rect = { h: number; w: number; x: number; y: number };

/** Minimal ink surface shared with the circuit model. */
export type InkLike = {
  fill(color: string, d: string, opacity?: number): void;
  stroke(color: string, width: number, d: string, opacity?: number): void;
};

export type StylePalette = Readonly<{
  body: string;
  dot: string;
  grid: string;
  outline: string;
  pad: string;
  padAlt: string;
  pour: string;
  pourAlt: string;
  ring: string;
  silk: string;
  traces: readonly string[];
  via: string;
  viaDark: string;
}>;

export type StyleInput = Readonly<{
  board: Rect;
  copper: number;
  density: number;
  gap: number;
  inks: Readonly<{ back: InkLike; parts: InkLike; traces: InkLike }>;
  pal: StylePalette;
  seed: number;
  splitZones: (rect: Rect, minUnits: number, targetUnits: readonly [number, number], gap: number) => { key: string; rect: Rect }[];
  traces: number;
  u: number;
}>;

export function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}z`;
}

export function circlePath(cx: number, cy: number, r: number): string {
  return `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(r * 2)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-r * 2)} 0z`;
}

export function polyPath(points: readonly Pt[], close: boolean): string {
  const [first, ...rest] = points;
  if (!first) return "";
  return `M${num(first[0])} ${num(first[1])}${rest.map(([x, y]) => `L${num(x)} ${num(y)}`).join("")}${close ? "z" : ""}`;
}

function roundRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  return `M${num(x + rr)} ${num(y)}h${num(w - rr * 2)}a${num(rr)} ${num(rr)} 0 0 1 ${num(rr)} ${num(rr)}v${num(h - rr * 2)}a${num(rr)} ${num(rr)} 0 0 1 ${num(-rr)} ${num(rr)}h${num(-(w - rr * 2))}a${num(rr)} ${num(rr)} 0 0 1 ${num(-rr)} ${num(-rr)}v${num(-(h - rr * 2))}a${num(rr)} ${num(rr)} 0 0 1 ${num(rr)} ${num(-rr)}z`;
}

const DIRS: readonly Pt[] = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
];

function inside(r: Rect, p: Pt): boolean {
  return p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;
}

/** Shortens a segment so it stays inside the rect; returns null when the start is outside. */
function clipEnd(r: Rect, a: Pt, b: Pt): Pt | null {
  if (!inside(r, a)) return null;
  if (inside(r, b)) return b;
  let t = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx > 0) t = Math.min(t, (r.x + r.w - a[0]) / dx);
  if (dx < 0) t = Math.min(t, (r.x - a[0]) / dx);
  if (dy > 0) t = Math.min(t, (r.y + r.h - a[1]) / dy);
  if (dy < 0) t = Math.min(t, (r.y - a[1]) / dy);
  return [a[0] + dx * t, a[1] + dy * t];
}

/** Parallel copy of a polyline with mitered joins, used for trace bundles. */
function offsetPolyline(points: readonly Pt[], d: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i]!;
    const next = points[i + 1];
    const n1 = prev ? normal(prev, cur) : null;
    const n2 = next ? normal(cur, next) : null;
    if (n1 && n2) {
      const mx = n1[0] + n2[0];
      const my = n1[1] + n2[1];
      const len = Math.hypot(mx, my) || 1;
      const ux = mx / len;
      const uy = my / len;
      const scale = d / Math.max(0.3, ux * n1[0] + uy * n1[1]);
      out.push([cur[0] + ux * scale, cur[1] + uy * scale]);
    } else {
      const n = (n1 ?? n2)!;
      out.push([cur[0] + n[0] * d, cur[1] + n[1] * d]);
    }
  }
  return out;
}

function normal(a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [-dy / len, dx / len];
}

function visibility(seed: number, key: string, density: number): () => boolean {
  const base = hashString(key) ^ seed;
  let element = 0;
  return () => {
    element += 1;
    return hash01(base, element) < density;
  };
}

/* ------------------------------------------------------------------ */
/* Bus style: chips with dense parallel trace bundles and 45° bends.   */
/* ------------------------------------------------------------------ */

function walkBundle(
  start: Pt,
  dirIndex: number,
  board: Rect,
  u: number,
  random: () => number,
  maxLen: number,
): Pt[] {
  const points: Pt[] = [start];
  let cur = start;
  let dir = dirIndex;
  let travelled = 0;
  const segments = 2 + Math.floor(random() * 4);
  for (let s = 0; s < segments && travelled < maxLen; s += 1) {
    const diagonal = dir % 2 === 1;
    const len = u * (diagonal ? 3 + random() * 8 : 5 + random() * 22);
    const [dx, dy] = DIRS[dir]!;
    const next = clipEnd(board, cur, [cur[0] + dx * len, cur[1] + dy * len]);
    if (!next) break;
    points.push(next);
    travelled += Math.hypot(next[0] - cur[0], next[1] - cur[1]);
    if (next[0] !== cur[0] + dx * len || next[1] !== cur[1] + dy * len) break;
    cur = next;
    // Alternate between orthogonal runs and short 45° jogs.
    dir = diagonal ? (random() < 0.5 ? dir + 1 : dir - 1) : random() < 0.5 ? dir + 1 : dir - 1;
    dir = (dir + 8) % 8;
  }
  return points;
}

function drawBundle(
  input: StyleInput,
  points: readonly Pt[],
  lines: number,
  color: string,
  random: () => number,
  visible: () => boolean,
): void {
  const { inks, pal, u } = input;
  if (points.length < 2) return;
  const spacing = u * (0.7 + random() * 0.3);
  const width = u * (0.2 + random() * 0.08);
  let d = "";
  const ends: Pt[] = [];
  for (let k = 0; k < lines; k += 1) {
    if (!visible()) continue;
    const off = (k - (lines - 1) / 2) * spacing;
    const line = offsetPolyline(points, off);
    // Stagger the bundle ends so terminals don't sit in one straight row.
    const last = line[line.length - 1]!;
    const before = line[line.length - 2]!;
    const trim = (k % 3) * u * 0.9;
    const segLen = Math.hypot(last[0] - before[0], last[1] - before[1]);
    if (segLen > trim + u) {
      const t = (segLen - trim) / segLen;
      line[line.length - 1] = [before[0] + (last[0] - before[0]) * t, before[1] + (last[1] - before[1]) * t];
    }
    d += polyPath(line, false);
    ends.push(line[line.length - 1]!);
  }
  inks.traces.stroke(color, width, d, 0.95);
  const terminal = random();
  for (const [x, y] of ends) {
    if (terminal < 0.55) inks.parts.fill(pal.via, circlePath(x, y, u * 0.38));
    else if (terminal < 0.8) inks.parts.stroke(pal.ring, u * 0.12, circlePath(x, y, u * 0.42));
    else inks.parts.fill(pal.pad, rectPath(x - u * 0.3, y - u * 0.3, u * 0.6, u * 0.6));
  }
}

function drawBusChip(input: StyleInput, cx: number, cy: number, size: number, visible: () => boolean): Pt[][] {
  const { inks, pal, u } = input;
  const half = size / 2;
  inks.parts.fill(pal.pourAlt, rectPath(cx - half, cy - half, size, size), 0.7);
  inks.parts.stroke(pal.silk, u * 0.16, rectPath(cx - half, cy - half, size, size), 0.9);
  inks.parts.fill(pal.body, rectPath(cx - half * 0.45, cy - half * 0.45, size * 0.45, size * 0.45), 0.85);
  inks.parts.stroke(pal.silk, u * 0.12, rectPath(cx - half * 0.7, cy - half * 0.7, size * 0.7, size * 0.7), 0.6);
  const pitch = u * 0.85;
  const n = Math.max(2, Math.floor((size * 0.86) / pitch));
  const sides: Pt[][] = [[], [], [], []];
  for (let side = 0; side < 4; side += 1) {
    for (let i = 0; i < n; i += 1) {
      const t = -size * 0.43 + (i + 0.5) * ((size * 0.86) / n);
      const out = half + u * 0.6;
      const [x, y] =
        side === 0 ? [cx + t, cy - out] : side === 1 ? [cx + out, cy + t] : side === 2 ? [cx + t, cy + out] : [cx - out, cy + t];
      if (visible()) {
        const horizontal = side % 2 === 1;
        inks.parts.fill(pal.pad, rectPath(x - (horizontal ? u * 0.5 : u * 0.18), y - (horizontal ? u * 0.18 : u * 0.5), horizontal ? u : u * 0.36, horizontal ? u * 0.36 : u));
      }
      sides[side]!.push([x, y]);
    }
  }
  return sides;
}

export function drawBusStyle(input: StyleInput): void {
  const { board, copper, density, inks, pal, seed, u } = input;
  const random = createRandom(hashString(`bus:${seed}`));
  const zones = input.splitZones(board, 8, [16, 44], u * 2);
  const traceAmount = input.traces / 100;

  // Soft glowing pours (reference: blue blobs behind gold traces).
  zones.forEach((zone) => {
    if (hash01(hashString(zone.key), seed + 5) >= (copper / 100) * 0.55) return;
    const z = zone.rect;
    const w = z.w * (0.35 + random() * 0.4);
    const h = z.h * (0.25 + random() * 0.4);
    const x = z.x + random() * (z.w - w);
    const y = z.y + random() * (z.h - h);
    for (let ring = 0; ring < 3; ring += 1) {
      const grow = u * ring * 1.1;
      inks.back.fill(ring === 0 ? pal.pour : pal.pourAlt, roundRectPath(x - grow, y - grow, w + grow * 2, h + grow * 2, Math.min(w, h) * 0.35 + grow), 0.28 - ring * 0.07);
    }
  });

  zones.forEach((zone) => {
    const z = zone.rect;
    const zr = createRandom(hashString(`bus:${seed}:${zone.key}`));
    const visible = visibility(seed, zone.key, density);
    const roll = zr();
    if (roll < 0.45 && Math.min(z.w, z.h) > u * 8) {
      const size = Math.min(z.w, z.h) * (0.32 + zr() * 0.2);
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h / 2;
      const sides = drawBusChip(input, cx, cy, size, visible);
      sides.forEach((pins, side) => {
        if (zr() > 0.35 + traceAmount * 0.65) return;
        // A bundle uses a contiguous run of pins on one side.
        const count = Math.max(2, Math.min(pins.length, Math.round(pins.length * (0.3 + zr() * 0.6))));
        const from = Math.floor(zr() * (pins.length - count + 1));
        const run = pins.slice(from, from + count);
        const mid = run[Math.floor(run.length / 2)]!;
        const dir = [6, 0, 2, 4][side]!;
        const color = pal.traces[Math.floor(zr() * pal.traces.length)]!;
        const path = walkBundle(mid, dir, board, u, zr, u * (30 + zr() * 90));
        drawBundle(input, path, run.length, color, zr, visible);
      });
    } else if (roll < 0.62) {
      // Via field / small parts.
      const count = Math.floor((z.w * z.h) / (u * u * 40));
      for (let i = 0; i < count; i += 1) {
        if (!visible()) continue;
        const x = z.x + zr() * z.w;
        const y = z.y + zr() * z.h;
        if (zr() < 0.5) inks.parts.fill(pal.via, circlePath(x, y, u * (0.3 + zr() * 0.3)));
        else inks.parts.stroke(pal.ring, u * 0.12, circlePath(x, y, u * (0.4 + zr() * 0.5)));
      }
    }
  });

  // Free bundles that sweep across the board, filling it like the dense references.
  const free = Math.round(traceAmount * zones.length * 1.6);
  for (let i = 0; i < free; i += 1) {
    const visible = visibility(seed, `free${i}`, density);
    const start: Pt = [board.x + random() * board.w, board.y + random() * board.h];
    const dir = Math.floor(random() * 4) * 2;
    const lines = 3 + Math.floor(random() * 9);
    const color = pal.traces[Math.floor(random() * pal.traces.length)]!;
    const path = walkBundle(start, dir, board, u, random, u * (40 + random() * 120));
    drawBundle(input, path, lines, color, random, visible);
  }
}

/* ------------------------------------------------------------------ */
/* Schematic style: wiring-diagram boxes, symbols and orthogonal wires. */
/* ------------------------------------------------------------------ */

type SchematicKind = "relay" | "connector" | "fuse" | "resistor" | "ground" | "chipRow" | "switch";
const schematicKinds: readonly SchematicKind[] = ["relay", "relay", "connector", "connector", "fuse", "resistor", "ground", "chipRow", "switch"];

function pseudoText(ink: InkLike, color: string, x: number, y: number, u: number, chars: number, random: () => number): void {
  let d = "";
  let cx = x;
  for (let i = 0; i < chars; i += 1) {
    if (random() < 0.15) {
      cx += u * 0.7;
      continue;
    }
    const h = u * (0.5 + (random() < 0.3 ? 0.2 : 0));
    d += rectPath(cx, y - h, u * 0.4, h);
    cx += u * 0.6;
  }
  ink.fill(color, d, 0.75);
}

export function drawSchematicStyle(input: StyleInput): void {
  const { board, copper, density, inks, pal, seed } = input;
  // Wiring diagrams read at a larger symbol size than PCB parts.
  const u = input.u * 1.7;
  const g = u * 1.5;
  const snap = (value: number): number => Math.round(value / g) * g;
  const random = createRandom(hashString(`sch:${seed}`));
  const zones = input.splitZones(board, 4.5, [7, 20], u * 2);
  const wire = u * 0.17;
  const terminals: Pt[] = [];

  zones.forEach((zone) => {
    const z = zone.rect;
    const zr = createRandom(hashString(`sch:${seed}:${zone.key}`));
    const visible = visibility(seed, zone.key, density);
    if (zr() < 0.18) return;
    const kind = schematicKinds[Math.floor(zr() * schematicKinds.length)]!;
    const cx = snap(z.x + z.w / 2);
    const cy = snap(z.y + z.h / 2);
    const filled = zr() < copper / 100;
    if (!visible()) return;
    switch (kind) {
      case "relay": {
        const w = snap(Math.min(z.w * 0.7, u * (8 + zr() * 8)));
        const h = snap(Math.min(z.h * 0.7, u * (6 + zr() * 6)));
        const x = cx - w / 2;
        const y = cy - h / 2;
        if (filled) inks.back.fill(pal.pour, rectPath(x, y, w, h), 0.35);
        inks.parts.stroke(pal.silk, wire, rectPath(x, y, w, h));
        // Coil: a small box with a zigzag inside.
        const cw = w * 0.4;
        const ch = h * 0.25;
        const coilX = x + w * 0.12;
        const coilY = cy + h * 0.1;
        inks.parts.stroke(pal.ring, wire, rectPath(coilX, coilY, cw, ch));
        let zig = `M${num(coilX + cw * 0.1)} ${num(coilY + ch / 2)}`;
        for (let i = 1; i <= 6; i += 1) zig += `L${num(coilX + cw * (0.1 + i * 0.13))} ${num(coilY + (i % 2 ? ch * 0.15 : ch * 0.85))}`;
        inks.parts.stroke(pal.ring, wire * 0.8, zig);
        // Switch contact: angled blade between two terminals.
        const sx = x + w * 0.62;
        const sy = y + h * 0.3;
        inks.parts.stroke(pal.ring, wire, `M${num(sx)} ${num(sy + h * 0.3)}L${num(sx + w * 0.2)} ${num(sy)}`);
        inks.parts.fill(pal.ring, circlePath(sx, sy + h * 0.3, u * 0.3));
        inks.parts.stroke(pal.ring, wire * 0.8, `M${num(sx)} ${num(sy + h * 0.1)}v${num(-h * 0.1)}`, 0.8);
        pseudoText(inks.parts, pal.ring, x + u * 0.6, y + h + u * 1.4, u, 4 + Math.floor(zr() * 5), zr);
        terminals.push([x, snap(y + h * 0.3)], [x + w, snap(y + h * 0.3)], [snap(cx), y], [snap(cx), y + h], [x + w, snap(y + h * 0.75)]);
        break;
      }
      case "connector": {
        const r = u * (1.2 + zr() * 0.8);
        const count = 1 + Math.floor(zr() * 3);
        const vertical = z.h > z.w;
        for (let i = 0; i < count; i += 1) {
          const px = vertical ? cx : cx + (i - (count - 1) / 2) * r * 3.4;
          const py = vertical ? cy + (i - (count - 1) / 2) * r * 3.4 : cy;
          inks.parts.stroke(pal.ring, wire, circlePath(px, py, r));
          // Letter-like mark inside the circle.
          if (zr() < 0.5) inks.parts.stroke(pal.ring, wire * 0.9, `M${num(px - r * 0.35)} ${num(py - r * 0.4)}v${num(r * 0.8)}h${num(r * 0.7)}`);
          else inks.parts.stroke(pal.ring, wire * 0.9, circlePath(px, py, r * 0.35));
          // Callout leader with a small rounded box, like the labeled bubbles.
          if (zr() < 0.35) {
            inks.parts.stroke(pal.ring, wire, `M${num(px + r * 0.7)} ${num(py - r * 0.7)}l${num(r)} ${num(-r)}`);
            inks.parts.stroke(pal.ring, wire, roundRectPath(px + r * 1.7, py - r * 2.6, r * 1.8, r * 1.4, r * 0.4));
          }
          terminals.push([px, py + r], [px, py - r], [px - r, py], [px + r, py]);
        }
        break;
      }
      case "fuse": {
        const s = u * (2 + zr() * 1.5);
        if (filled) inks.back.fill(pal.pour, rectPath(cx - s, cy - s * 0.6, s * 2, s * 1.2), 0.4);
        inks.parts.stroke(pal.silk, wire, rectPath(cx - s, cy - s * 0.6, s * 2, s * 1.2));
        inks.parts.stroke(pal.ring, wire, `M${num(cx - s * 0.6)} ${num(cy)}h${num(s * 1.2)}`);
        pseudoText(inks.parts, pal.ring, cx - s, cy - s, u, 3, zr);
        terminals.push([cx - s, cy], [cx + s, cy]);
        break;
      }
      case "resistor": {
        const vertical = zr() < 0.5;
        const len = u * (4 + zr() * 3);
        const thick = u * 1.2;
        const [w, h] = vertical ? [thick, len] : [len, thick];
        inks.parts.stroke(pal.silk, wire, rectPath(cx - w / 2, cy - h / 2, w, h));
        for (let i = 0; i < 3; i += 1) {
          const t = -0.25 + i * 0.25;
          inks.parts.stroke(pal.ring, wire * 0.8, vertical ? `M${num(cx - w * 0.3)} ${num(cy + t * h)}h${num(w * 0.6)}` : `M${num(cx + t * w)} ${num(cy - h * 0.3)}v${num(h * 0.6)}`);
        }
        terminals.push(vertical ? [cx, cy - h / 2] : [cx - w / 2, cy], vertical ? [cx, cy + h / 2] : [cx + w / 2, cy]);
        break;
      }
      case "ground": {
        let d = `M${num(cx)} ${num(cy - u * 2)}v${num(u * 2)}`;
        for (let i = 0; i < 3; i += 1) d += `M${num(cx - u * (1.2 - i * 0.4))} ${num(cy + i * u * 0.55)}h${num(u * (2.4 - i * 0.8))}`;
        inks.parts.stroke(pal.ring, wire, d);
        terminals.push([cx, cy - u * 2]);
        break;
      }
      case "chipRow": {
        // Row of injector-style boxes with a folded lead, like the left column of the reference.
        const rows = Math.max(1, Math.min(5, Math.floor(z.h / (u * 4.5))));
        const w = Math.min(z.w * 0.5, u * 6);
        for (let i = 0; i < rows; i += 1) {
          if (!visible()) continue;
          const y = snap(z.y + (i + 0.5) * (z.h / rows));
          const x = snap(z.x + u);
          inks.parts.stroke(pal.silk, wire, rectPath(x, y - u * 1.3, w, u * 2.6));
          inks.parts.stroke(pal.ring, wire * 0.8, `M${num(x + w * 0.2)} ${num(y + u * 0.6)}c${num(w * 0.1)} ${num(-u * 1.6)} ${num(w * 0.4)} ${num(-u * 1.6)} ${num(w * 0.5)} 0`);
          pseudoText(inks.parts, pal.ring, x + w + u * 1.2, y - u * 0.8, u, 3, zr);
          terminals.push([x + w, y]);
        }
        break;
      }
      case "switch": {
        const s = u * 3;
        inks.parts.fill(pal.ring, circlePath(cx - s, cy, u * 0.3));
        inks.parts.fill(pal.ring, circlePath(cx + s, cy, u * 0.3));
        inks.parts.stroke(pal.ring, wire, `M${num(cx - s)} ${num(cy)}L${num(cx + s * 0.8)} ${num(cy - s * 0.6)}`);
        // Arrow head marks direction like the reference arrows.
        inks.parts.fill(pal.pad, polyPath([[cx, cy - s * 1.6], [cx - u * 0.6, cy - s * 1.6 - u], [cx + u * 0.6, cy - s * 1.6 - u]], true));
        inks.parts.stroke(pal.ring, wire, `M${num(cx)} ${num(cy - s * 1.6)}v${num(-u * 3)}`);
        terminals.push([cx - s, cy], [cx + s, cy]);
        break;
      }
    }
  });

  // Long rails at the board edges and between columns.
  const rails: number[] = [];
  const railCount = 2 + Math.floor(random() * 3);
  for (let i = 0; i < railCount; i += 1) rails.push(snap(board.x + board.w * (0.08 + random() * 0.84)));
  let railD = "";
  for (const x of rails) railD += `M${num(x)} ${num(board.y)}V${num(board.y + board.h)}`;
  railD += `M${num(board.x)} ${num(board.y)}V${num(board.y + board.h)}`;
  inks.traces.stroke(pal.ring, wire, railD, 0.9);

  // Orthogonal wires between nearby terminals, some doubled; dots on rail junctions.
  const amount = input.traces / 100;
  let wires = "";
  let doubles = "";
  let dots = "";
  terminals.forEach((a, index) => {
    if (random() > 0.25 + amount * 0.75 || hash01(index, seed + 11) > density) return;
    let best: Pt | null = null;
    let bestDist = Infinity;
    for (let k = 0; k < 10; k += 1) {
      const b = terminals[Math.floor(random() * terminals.length)]!;
      const dist = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      if (b !== a && dist > u * 2 && dist < bestDist) {
        best = b;
        bestDist = dist;
      }
    }
    // Some wires run to the nearest rail instead.
    if (!best || random() < 0.3) {
      const rail = rails.reduce((p, x) => (Math.abs(x - a[0]) < Math.abs(p - a[0]) ? x : p), rails[0] ?? board.x);
      wires += `M${num(a[0])} ${num(a[1])}H${num(rail)}`;
      dots += circlePath(rail, a[1], u * 0.32);
      return;
    }
    const corner: Pt = random() < 0.5 ? [best[0], a[1]] : [a[0], best[1]];
    const path = polyPath([a, corner, best], false);
    if (random() < 0.18) doubles += polyPath(offsetPolyline([a, corner, best], u * 0.6), false) + path;
    else wires += path;
    if (random() < 0.3) dots += circlePath(corner[0], corner[1], u * 0.3);
  });
  inks.traces.stroke(pal.ring, wire, wires, 0.95);
  inks.traces.stroke(pal.silk, wire, doubles, 0.95);
  inks.parts.fill(pal.ring, dots);
}
