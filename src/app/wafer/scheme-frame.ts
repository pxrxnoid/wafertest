import { RouteGrid, type Port, type Pt } from "./scheme-router";
import {
  createComponent,
  DIAGONAL,
  distance,
  pick,
  PIN,
  simplify,
  type Component,
  type Drawn,
  type ExitStyle,
  type Layout,
  type Link,
  type Map2,
  type Part,
  type Random,
  type Wire,
} from "./scheme-parts";
import { createRandom } from "./wafer-model";

/**
 * Circuit around the center, identical on all sides. One half of one side is laid out in local cells
 * (x = distance along the side from its middle, y = depth away from the center) and mirrored everywhere.
 * Neighbouring sides meet on the corner diagonal, where one shared corner mark sits.
 */

type Side = {
  /** `once` marks parts on the side's axis, which are their own mirror image. */
  readonly parts: { component: Component; once: boolean }[];
  readonly links: { component: Component; port: Port }[];
  readonly wires: Wire[];
  made: number;
  wanted: number;
};

const OUT = 2;
const BACK = 6;
const UPRIGHT = Math.PI / 2;
const CORNER = 2.4;

class SideBuilder {
  readonly side: Side = { links: [], made: 0, parts: [], wanted: 0, wires: [] };
  readonly rows: number;
  /** Furthest position along the edge that stays clear of the corner mark. */
  readonly limit: number;
  private readonly grid: RouteGrid;

  constructor(
    readonly length: number,
    readonly depth: number,
  ) {
    this.rows = Math.floor(depth);
    this.limit = Math.floor(length + depth - CORNER * 2 - 2.5);
    this.grid = new RouteGrid(Math.ceil(length + depth), this.rows, (x, y) =>
      x >= 0.9 && y >= 1 && y - (x - length) >= 1.6 ? 1 : 0,
    );
    const corner: Pt = [Math.round(length + depth - CORNER), Math.round(depth - CORNER)];
    this.grid.markBox(corner, [CORNER + 1, CORNER + 1]);
  }

  add(part: Part, x: number, y: number, angle: number): Component {
    const component = createComponent(part, x, y, angle);
    const margin = part.kind === "pins" ? 0.4 : 1;
    this.grid.markBox([x, y], [component.hw + margin, component.hh + margin], angle);
    this.side.parts.push({ component, once: Math.abs(x) < 0.01 });
    return component;
  }

  /** A row (or double row) of pins; returns the ports facing the center and facing the edge. */
  addPins(xs: readonly number[], y: number, rows: 1 | 2, first: number): { inner: Port[]; outer: Port[] } {
    const gap = rows === 2 ? 2 : 0;
    const middle = (xs[0]! + xs[xs.length - 1]!) / 2;
    this.add({ kind: "pins", first, gap, pins: xs.length, rows }, middle, y + gap / 2, 0);
    return {
      inner: xs.map((x) => ({ at: [x, y], dir: BACK, out: [x, y - 2] })),
      outer: xs.map((x) => ({ at: [x, y + gap], dir: OUT, out: [x, y + gap + 2] })),
    };
  }

  /** End of a line, `back` cells short of the outer edge. */
  end(x: number, back = 0): Port {
    return { at: [x, this.depth - back], dir: BACK, out: [x, this.rows - 2 - back] };
  }

  connect(from: Port, to: Port, exit?: ExitStyle): boolean {
    this.side.wanted += 1;
    const cells = this.grid.route(from, to, 1);
    if (!cells || cells.length > distance(from.out, to.out) * 1.5 + 5) return false;
    this.grid.markPath(cells);
    this.side.wires.push({ exit, points: simplify([from.at, ...cells, to.at]) });
    this.side.made += 1;
    return true;
  }

  link(component: Component, port: Port): void {
    this.side.links.push({ component, port });
  }
}

/** How far each line of a bundle stops before the edge. */
function endProfile(random: Random): (i: number, size: number) => number {
  const step = 2;
  const kind = pick(random, ["flat", "flat", "stairs", "vee", "alternate"] as const);
  if (kind === "stairs") return (i) => (i % 3) * step;
  if (kind === "vee") return (i, size) => Math.min(3, Math.floor(Math.abs(i - (size - 1) / 2))) * step;
  if (kind === "alternate") return (i) => (i % 2) * step;
  return () => 0;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/** Pin row, aligned pin blocks and straight or fanned bundles. */
function buildPinSide(side: SideBuilder, random: Random, detail: number): void {
  const { depth, length, limit } = side;
  const xs: number[] = [1];
  for (let x = 3; x <= length - 0.2; x += 2) xs.push(x);
  const row = side.addPins(xs, 1, 1, xs.length - 1).outer;

  const style = pick(
    random,
    detail <= 2
      ? (["none", "none", "center"] as const)
      : detail <= 5
        ? (["center", "center", "outer", "both", "both", "none"] as const)
        : (["both", "both", "both", "outer"] as const),
  );
  const centerShare = 0.3 + random() * 0.2;
  const outerShare = 0.34 + random() * 0.18;
  const fan = 0.45 + random() * 0.5;
  const blockAt = 0.42 + random() * 0.12;
  const double = random() < 0.75;
  const profile = endProfile(random);
  const middleLean = random();
  const roomy = depth >= 11;

  const count = xs.length;
  const inner = count <= 2 ? count : Math.max(2, Math.round(count * centerShare));
  const outer = count <= 2 ? 0 : Math.max(1, Math.min(count - inner, Math.round(count * outerShare)));
  const last = xs[count - 1]!;
  const shift = Math.max(0, Math.round((limit - last) * fan));
  const blockY = Math.round(depth * blockAt);
  const rows = double ? 2 : 1;

  const toEdge = (ports: readonly Port[], move: number): void => {
    // Outermost first, so the rest of the bundle nests on its inside.
    for (let i = ports.length - 1; i >= 0; i -= 1) {
      const target = ports[i]!.at[0] + move;
      side.connect(ports[i]!, side.end(target, roomy ? profile(i, ports.length) : 0), "dot");
    }
  };
  const viaBlock = (ports: readonly Port[], move: number, finalMove: number, first: number): void => {
    const block = side.addPins(ports.map((port) => port.at[0] + move), blockY, rows, first);
    for (let i = ports.length - 1; i >= 0; i -= 1) side.connect(ports[i]!, block.inner[i]!);
    toEdge(block.outer, finalMove);
  };

  const outerPorts = row.slice(count - outer);
  const innerPorts = row.slice(0, inner);
  const middlePorts = row.slice(inner, count - outer);
  const withOuter = roomy && outer >= 3 && (style === "outer" || style === "both");
  const withCenter = roomy && (style === "center" || style === "both");
  const blockShift = clamp(Math.round(shift * 0.6), 0, Math.max(0, Math.floor(length + blockY - 4 - last)));
  if (withOuter) viaBlock(outerPorts, blockShift, shift - blockShift, 0);
  else toEdge(outerPorts, shift);
  if (withCenter) viaBlock(innerPorts, 0, 0, inner - 1);
  else toEdge(innerPorts, 0);
  toEdge(middlePorts, Math.round((withOuter ? blockShift : shift) * middleLean * 0.6));
}

/** Evenly fanned lines with aligned coins, at most one coil per half side, and launch pads. */
function buildCoinSide(side: SideBuilder, random: Random, detail: number): void {
  const { depth, length, limit } = side;
  const accent = random() < 0.5;
  const parity = random() < 0.5 ? 0 : 1;
  // A coin on the innermost line needs extra room next to its mirror image.
  const coinInside = detail >= 2 && (parity === 0 || detail >= 7);
  const start = accent || coinInside ? 3 : 2;
  const xs: number[] = [start];
  for (let x = start + 4; x <= length - 0.8; x += 4) xs.push(x);
  const count = xs.length;

  const fan = 0.35 + random() * 0.55;
  const coinStyle = pick(random, ["coin", "coin", "disc", "solid"] as const);
  const coinAngle = coinStyle !== "disc" && random() < 0.5 ? DIAGONAL : 0;
  const coinAt = Math.round(depth * pick(random, [0.42, 0.5, 0.58]));
  const mainExit = pick<ExitStyle>(random, ["launch", "launch", "pad", "disc"]);
  const coinExit = random() < 0.6 ? mainExit : pick<ExitStyle>(random, ["disc", "pad"]);
  const strokes = pick(random, [4, 5]);
  const coilChoice = random();
  const trio = random() < 0.6;

  const total = Math.max(0, limit - 1 - xs[count - 1]!) * fan;
  const targets = xs.map((x, i) => x + Math.round(count === 1 ? total * 0.5 : (i / (count - 1)) * total));
  let coil = coilChoice < 0.65 && depth >= 13 ? count - 1 : -1;
  if (coil > 0) {
    // Open the fan until the coil clears its neighbour.
    targets[coil] = Math.max(targets[coil]!, targets[coil - 1]! + 5);
    if (targets[coil]! > limit - 1) coil = -1;
  }
  const coilY = Math.round(depth * 0.5);
  // Stay on this side of the corner diagonal, where the next side begins.
  if (coil >= 0 && coilY - (strokes - 1) * 0.75 - (targets[coil]! + 2 - length) < 2) coil = -1;
  if (coil < 0) targets[count - 1] = Math.min(targets[count - 1]!, Math.max(limit, xs[count - 1]!));

  const items = targets.map((x, i) => {
    if (i === coil) return side.add({ kind: "snake", reach: 2, strokes }, x, coilY, UPRIGHT);
    // The line first steps aside, then runs straight through the coin and on to its end.
    const y = Math.max(coinAt, 6 + Math.abs(x - xs[i]!));
    const fits = y <= depth - 5.5 && y - (x - length) >= 4;
    if (detail >= 2 && fits && (i % 2 === parity || detail >= 7)) return side.add({ kind: "coin", style: coinStyle }, x, y, coinAngle);
    return null;
  });
  if (accent && trio && !coinInside && depth >= 11) side.add({ kind: "trio" }, 0, Math.round(depth * 0.5), UPRIGHT);

  for (let i = count - 1; i >= 0; i -= 1) {
    const x = xs[i]!;
    const from: Port = { at: [x, 0], dir: OUT, out: [x, 2] };
    const item = items[i];
    const end = side.end(targets[i]!);
    if (!item) {
      side.connect(from, end, mainExit);
      continue;
    }
    const coiled = item.part.kind === "snake";
    const reach = coiled ? item.hw + 0.8 : item.angle === 0 ? item.hw - 0.1 : item.hw * Math.SQRT2 - 0.25;
    const step = coiled ? Math.floor(item.hw + 1) + 1 : 4;
    const near: Port = { at: [item.x, item.y - reach], dir: BACK, out: [item.x, item.y - step] };
    const far: Port = { at: [item.x, item.y + reach], dir: OUT, out: [item.x, item.y + step] };
    if (side.connect(from, near)) side.link(item, near);
    if (side.connect(far, end, coinExit)) side.link(item, far);
  }
}

export function composeFrame(
  core: Pt,
  depth: number,
  pattern: "board" | "coils",
  detail: number,
  random: Random,
): Layout {
  const recipe = Math.floor(random() * 2 ** 31);
  const build = (length: number): Side => {
    const side = new SideBuilder(length, depth);
    // Both side lengths follow the same recipe, so a wide center still looks of one piece.
    const sideRandom = createRandom(recipe);
    if (pattern === "board") buildPinSide(side, sideRandom, detail);
    else buildCoinSide(side, sideRandom, detail);
    return side.side;
  };

  const [halfWidth, halfHeight] = core;
  const across = (flip: number, way: number): Map2 => ([x, y]) => [x * flip, way * (halfHeight + y)];
  const upright = (flip: number, way: number): Map2 => ([x, y]) => [way * (halfWidth + y), x * flip];
  const drawn: Drawn[] = [];
  const links: Link[] = [];
  const wires: Wire[] = [];
  let made = 0;
  let wanted = 0;
  for (const [length, toMap] of [[halfWidth, across], [halfHeight, upright]] as const) {
    const side = build(length);
    made += side.made;
    wanted += side.wanted;
    for (const way of [-1, 1]) {
      for (const flip of [1, -1]) {
        const after = toMap(flip, way);
        for (const { component, once } of side.parts) if (!once || flip === 1) drawn.push({ after, component });
        for (const link of side.links) links.push({ after, ...link });
        for (const wire of side.wires) wires.push({ ...wire, points: wire.points.map(after) });
      }
    }
  }

  const corner = pick<Part>(
    random,
    pattern === "board"
      ? [{ kind: "pair" }, { kind: "quad" }, { kind: "coin", style: "disc" }]
      : [{ kind: "quad" }, { kind: "quad" }, { kind: "coin", style: "coin" }],
  );
  const tilt = corner.kind === "pair" || random() < 0.5;
  const mark = createComponent(corner, halfWidth + depth - CORNER, halfHeight + depth - CORNER, tilt ? DIAGONAL : 0);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) drawn.push({ after: ([x, y]) => [x * sx, y * sy], component: mark });
  }
  return { drawn, links, score: made / Math.max(1, wanted) + made * 0.004 * PIN, wires };
}
