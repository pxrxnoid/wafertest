import { directionIndex, directions, RouteGrid, type Port, type Pt } from "./scheme-router";
import {
  createRandom,
  hashString,
  num,
  type WaferModel,
  type WaferSection,
  type WaferShape,
} from "./wafer-model";

/**
 * Test mode: a solid center with one bold circuit on top of it and/or around it.
 * Half of the composition is generated and repeated through a 2-way symmetry (half turn or mirror);
 * the repeated half then gets small differences, so it reads as symmetric but never as a stamp.
 * All geometry is in grid cells around the figure's middle until it reaches the Pen.
 */

export type SchemePlacementId = "outside" | "top" | "both";
export type SchemeCenterId = "square" | "wide";
export type SchemeShowId = "all" | "lines" | "elements";

export const schemePlacementOptions: readonly { label: string; value: SchemePlacementId }[] = [
  { label: "Outside", value: "outside" },
  { label: "On top", value: "top" },
  { label: "Both", value: "both" },
];
export const schemeCenterOptions: readonly { label: string; value: SchemeCenterId }[] = [
  { label: "Square", value: "square" },
  { label: "16:9", value: "wide" },
];
export const schemeShowOptions: readonly { label: string; value: SchemeShowId }[] = [
  { label: "All", value: "all" },
  { label: "Lines", value: "lines" },
  { label: "Elements", value: "elements" },
];

export const isSchemeShowId = (value: unknown): value is SchemeShowId =>
  schemeShowOptions.some((option) => option.value === value);
export const isSchemePlacementId = (value: unknown): value is SchemePlacementId =>
  schemePlacementOptions.some((option) => option.value === value);
export const isSchemeCenterId = (value: unknown): value is SchemeCenterId =>
  schemeCenterOptions.some((option) => option.value === value);

export type SchemeParams = Readonly<{
  center: SchemeCenterId;
  centerColor: string;
  centerSize: number;
  detail: number;
  height: number;
  insideColor: string;
  irregularity: number;
  outsideColor: string;
  placement: SchemePlacementId;
  seed: number;
  show: SchemeShowId;
  size: number;
  squareSize: number;
  weight: number;
  width: number;
}>;

type Random = () => number;
type Map2 = (p: Pt) => Pt;

const DIAGONAL = Math.PI / 4;

function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

/* ---------- drawing ---------- */

const KAPPA = 0.5523;

function linePath(points: readonly Pt[], radius = 0, close = false): string {
  const at = (p: Pt): string => `${num(p[0])} ${num(p[1])}`;
  if (points.length < 2) return "";
  let d = `M${at(points[0]!)}`;
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i]!;
    const next = points[i + 1];
    const prev = points[i - 1]!;
    const lenA = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    const lenB = next ? Math.hypot(next[0] - p[0], next[1] - p[1]) : 0;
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

function circlePath([cx, cy]: Pt, r: number, clockwise: boolean): string {
  const arc = `a${num(r)} ${num(r)} 0 1 ${clockwise ? 1 : 0}`;
  return `M${num(cx - r)} ${num(cy)}${arc} ${num(r * 2)} 0${arc} ${num(-r * 2)} 0z`;
}

function signedArea(points: readonly Pt[]): number {
  return points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    return sum + x * ny - nx * y;
  }, 0);
}

/** One color. Solids wind one way and holes the other, so cut-outs survive every export. */
class Pen {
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

function box(cx: number, cy: number, hw: number, hh = hw): Pt[] {
  return [
    [cx - hw, cy - hh],
    [cx + hw, cy - hh],
    [cx + hw, cy + hh],
    [cx - hw, cy + hh],
  ];
}

/* ---------- components ---------- */

type Part =
  | Readonly<{ kind: "snake"; reach: number; strokes: number }>
  | Readonly<{ kind: "coin"; style: "coin" | "disc" | "solid" }>
  | Readonly<{ kind: "chip"; style: "quad" | "coin" | "window" }>
  | Readonly<{ kind: "trio" }>
  | Readonly<{ kind: "quad" }>;

type Component = Readonly<{
  angle: number;
  hh: number;
  hw: number;
  part: Part;
  ports: readonly Port[];
  x: number;
  y: number;
}>;

const SNAKE_PITCH = 1.5;
const COIN = 1.55;
const CHIP = 4;

/** Half width and half height in cells. */
function partSize(part: Part): Pt {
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
  }
}

function place(x: number, y: number, angle: number): Map2 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return ([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos];
}

/** A port on the part's local axis `side` (0 = +u, 1 = +v, 2 = -u, 3 = -v), `edge` away from its middle. */
function makePort(x: number, y: number, angle: number, side: number, edge: number, offset = 0): Port {
  const heading = angle + (side * Math.PI) / 2;
  const dir = directionIndex(Math.cos(heading), Math.sin(heading));
  const [dx, dy] = directions[dir]!;
  const step = Math.hypot(dx, dy);
  const reach = Math.floor((edge + 1) / step + 0.02) + 1;
  const ox = (-dy / step) * offset;
  const oy = (dx / step) * offset;
  return {
    at: [x + ox + (dx / step) * edge, y + oy + (dy / step) * edge],
    dir,
    out: [Math.round(x + ox + dx * reach), Math.round(y + oy + dy * reach)],
  };
}

function createComponent(part: Part, x: number, y: number, angle: number): Component {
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
function bodySize(component: Component, scale: number): number {
  return component.hw * (component.part.kind === "chip" ? 1 + (scale - 1) / 2 : scale);
}

function drawComponent(pen: Pen, component: Component, after: Map2, scale: number): void {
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
  }
}

/* ---------- composition ---------- */

type ExitStyle = "launch" | "pad" | "disc" | "plain";
type Wire = Readonly<{ exit?: ExitStyle; points: readonly Pt[] }>;
type Drawn = Readonly<{ after: Map2; component: Component }>;
/** Where a wire meets a component; bridges the gap when the component is drawn smaller. */
type Link = Drawn & Readonly<{ port: Port }>;
type Layout = Readonly<{
  drawn: readonly Drawn[];
  links: readonly Link[];
  score: number;
  wires: readonly Wire[];
}>;

type Area = Readonly<{
  /** Half width and half height in cells. */
  a: number;
  b: number;
  /** Solid middle the circuit starts from; null when the circuit sits on top of the center. */
  core: Pt | null;
  detail: number;
  irregularity: number;
}>;

const identity: Map2 = (p) => p;

function distance(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function simplify(points: readonly Pt[]): Pt[] {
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

function composeLayout(area: Area, random: Random): Layout {
  const { a, b, core, detail } = area;
  const irregular = area.irregularity / 100;
  const m = Math.floor(a);
  const n = Math.floor(b);
  const upright = [0, Math.PI / 2];

  // Symmetry: a half turn around the middle, or a mirror across one axis.
  const turn = random() < 0.68;
  const axisAngle = turn && random() < 0.7 ? pick(random, [DIAGONAL, -DIAGONAL]) : pick(random, upright);
  const ax = Math.cos(axisAngle);
  const ay = Math.sin(axisAngle);
  const sideways = Math.abs(ax) > 0.5;
  const twin: Map2 = turn ? ([x, y]) => [-x, -y] : sideways ? ([x, y]) => [-x, y] : ([x, y]) => [x, -y];
  const twinPort = (port: Port): Port => {
    const [dx, dy] = twin(directions[port.dir]!);
    return { at: twin(port.at), dir: directionIndex(dx, dy), out: twin(port.out) };
  };
  const sideOf = (x: number, y: number): number => x * ax + y * ay;
  const grid = new RouteGrid(m, n, sideOf);

  const drawn: Drawn[] = [];
  const wires: Wire[] = [];
  const centers: Pt[] = [];
  const exits: Pt[] = [];
  const usedPorts = new Set<Port>();
  const linked = new Set<Component>();
  const lostTwins = new Set<Port>();
  let wanted = 0;
  let made = 0;
  let bends = 0;
  let detours = 0;

  /* Middle of the figure. */
  const corePorts: Port[] = [];
  const addMiddle = (component: Component): void => {
    drawn.push({ after: identity, component });
    grid.markBox([component.x, component.y], [component.hw + 1, component.hh + 1], component.angle);
    centers.push([component.x, component.y]);
  };
  if (core) {
    grid.markBox([0, 0], [core[0] + 1, core[1] + 1]);
    const spacing = detail >= 7 ? 3 : 4;
    for (let side = 0; side < 4; side += 1) {
      const count = Math.max(1, Math.floor((core[(side + 1) % 2]! * 2 - 2) / spacing));
      for (let i = 0; i < count; i += 1) {
        const offset = Math.round((i - (count - 1) / 2) * spacing);
        const port = makePort(0, 0, 0, side, core[side % 2]!, offset);
        if (sideOf(...port.out) >= 1) corePorts.push(port);
      }
    }
  } else if (random() < 0.62) {
    const roomy = Math.min(m, n) >= 15;
    const most = Math.floor((turn && Math.abs(ax * ay) > 0.1 ? n * 1.15 : sideways ? m : n) / SNAKE_PITCH);
    let strokes = Math.max(4, Math.min(most, roomy ? 7 + Math.floor(random() * 5) : 5 + Math.floor(random() * 3)));
    // An odd count survives the half turn, an even one the mirror.
    if ((strokes % 2 === 1) !== turn) strokes -= 1;
    const reach = roomy ? pick(random, [2.5, 3]) : 2;
    const snake = createComponent({ kind: "snake", reach, strokes }, 0, 0, axisAngle);
    addMiddle(snake);
    corePorts.push(snake.ports[0]!);
    if (random() < 0.75) {
      const away = snake.hh + 2.6;
      for (const side of [-1, 1]) {
        addMiddle(createComponent({ kind: "trio" }, -ay * away * side, ax * away * side, axisAngle));
      }
    }
  } else {
    const style = pick(random, ["quad", "coin", "window"] as const);
    const chip = createComponent({ kind: "chip", style }, 0, 0, random() < 0.5 ? 0 : DIAGONAL);
    addMiddle(chip);
    corePorts.push(...chip.ports.filter((port) => sideOf(...port.out) >= 1));
  }
  for (const port of corePorts) grid.protect(port, 3);

  /* Components: each lands where it has the most room, which spreads them evenly. */
  const addComponent = (
    part: Part,
    angles: readonly number[],
    prefer: (x: number, y: number) => number = () => 0,
  ): Component | null => {
    const [hw, hh] = partSize(part);
    const decor = part.kind === "quad" || part.kind === "trio";
    const extra = decor ? 1 : 1.5;
    const need: Pt = [hw + extra + (part.kind === "snake" ? 1 : 0), hh + extra];
    let best: { angle: number; score: number; x: number; y: number } | null = null;
    for (let attempt = 0; attempt < 140; attempt += 1) {
      const x = Math.round((random() * 2 - 1) * (m - 3));
      const y = Math.round((random() * 2 - 1) * (n - 3));
      const angle = pick(random, angles);
      if (!grid.boxFree([x, y], need, angle, 1, decor ? 1 : part.kind === "snake" ? 3 : 4)) continue;
      const room = Math.min(12, ...centers.map((center) => distance(center, [x, y])));
      const score = room + prefer(x, y) + random() * 2;
      if (!best || score > best.score) best = { angle, score, x, y };
    }
    if (!best) return null;
    const component = createComponent(part, best.x, best.y, best.angle);
    const spot: Pt = [best.x, best.y];
    grid.markBox(spot, [hw + 1, hh + 1], best.angle);
    grid.markBox(twin(spot), [hw + 1, hh + 1], turn ? best.angle : -best.angle);
    centers.push(spot, twin(spot));
    for (const port of component.ports) {
      grid.protect(port, 2);
      grid.protect(twinPort(port), 2);
    }
    return component;
  };
  /** The repeated half may turn a small solid part by 45 degrees. */
  const drawPair = (component: Component, mayDiffer: boolean): void => {
    const { angle, part, x, y } = component;
    const differs = mayDiffer && random() < irregular * 0.6;
    drawn.push({ after: identity, component });
    drawn.push({ after: twin, component: differs ? createComponent(part, x, y, angle + DIAGONAL) : component });
  };

  const tilted = random() < 0.5;
  const coinStyle = pick(random, ["coin", "coin", "disc", "solid"] as const);
  const coinAngles = tilted && coinStyle !== "disc" ? [DIAGONAL] : [0];
  const snakeAngles = tilted && random() < 0.5 ? [DIAGONAL, -DIAGONAL] : upright;
  const spread = Math.sqrt(a / b);
  const coinCount = Math.max(1, Math.round((0.8 + detail * 0.2) * spread));
  const snakeCount = Math.max(1, Math.round((0.8 + detail * 0.22) * spread));
  const snakes: Component[] = [];
  const coins: Component[] = [];

  const snakeReach = pick(random, [2.5, 3, 3]);
  const snakeStrokes = 5 + Math.floor(random() * 3);
  for (let i = 0; i < snakeCount; i += 1) {
    const snake =
      addComponent({ kind: "snake", reach: snakeReach, strokes: snakeStrokes }, snakeAngles) ??
      addComponent({ kind: "snake", reach: 2, strokes: 5 }, snakeAngles) ??
      addComponent({ kind: "snake", reach: 1.75, strokes: 4 }, snakeAngles);
    if (snake) snakes.push(snake);
  }
  const anchor: Pt = corePorts[0]?.out ?? [0, 0];
  for (let i = 0; i < coinCount; i += 1) {
    // The first coin sits next to the middle piece, like the couplers at the ends of a resonator.
    const near = !core && i === 0;
    const coin = addComponent({ kind: "coin", style: coinStyle }, coinAngles, (x, y) =>
      near ? -distance([x, y], anchor) * 1.2 : 0,
    );
    if (coin) coins.push(coin);
  }

  const corner = addComponent({ kind: "quad" }, [tilted ? DIAGONAL : 0], (x, y) => (Math.abs(x) / m + Math.abs(y) / n) * 14);
  if (corner) drawPair(corner, true);

  /* Wires. */
  const record = (from: Port, to: Port, cells: readonly Pt[], exit?: ExitStyle): void => {
    const points = simplify([from.at, ...cells, to.at]);
    bends += points.length - 2;
    detours += Math.max(0, cells.length / (distance(from.out, to.out) + 4) - 1.15);
    grid.markPath(cells);
    wires.push({ exit, points });
  };
  const wirePair = (from: Port, to: Port, cells: readonly Pt[], exit?: ExitStyle, moved: readonly Port[] = []): void => {
    record(from, to, cells, exit);
    made += 1;
    const twinFrom = twinPort(from);
    const twinTo = twinPort(to);
    const copy = cells.map(twin);
    for (const target of exit ? moved.filter((port) => exitClear(port, -1)) : [twinTo]) {
      const same = target.out[0] === twinTo.out[0] && target.out[1] === twinTo.out[1];
      const usable = same && copy.every(([x, y]) => grid.free(x, y, -1)) ? copy : grid.route(twinFrom, target, -1);
      if (!usable) continue;
      record(twinFrom, target, usable, exit);
      if (exit) exits.push(target.out);
      return;
    }
    made -= 0.8;
    lostTwins.add(from).add(to);
  };
  const openPorts = (ports: readonly Port[]): Port[] => ports.filter((port) => !usedPorts.has(port));
  const join = (fromPorts: readonly Port[], target: Component, source?: Component): boolean => {
    wanted += 1;
    const pairs = openPorts(fromPorts)
      .flatMap((from) => openPorts(target.ports).map((to) => ({ far: distance(from.out, to.out), from, to })))
      .sort((p, q) => p.far - q.far)
      .slice(0, 5);
    for (const { from, to } of pairs) {
      const cells = grid.route(from, to, 1);
      if (!cells) continue;
      usedPorts.add(from).add(to);
      linked.add(target);
      if (source) linked.add(source);
      wirePair(from, to, cells);
      return true;
    }
    return false;
  };

  const exitPort = (side: number, along: number): Port => {
    const [dx, dy] = directions[side * 2]!;
    const dir = (side * 2 + 4) % 8;
    return side % 2 === 0
      ? { at: [dx * a, along], dir, out: [dx * (m - 3), along] }
      : { at: [along, dy * b], dir, out: [along, dy * (n - 3)] };
  };
  const exitClear = (port: Port, half: number): boolean => {
    const [x, y] = port.out;
    const [dx, dy] = directions[port.dir]!;
    return (
      grid.free(x, y, half) &&
      grid.free(x - dx, y - dy, half) &&
      exits.every((exit) => distance(exit, port.out) >= 4)
    );
  };
  const mainExit = pick<ExitStyle>(random, core ? ["launch", "launch", "pad", "disc"] : ["launch", "launch", "plain", "disc", "pad"]);
  const otherExit = pick<ExitStyle>(random, core ? ["disc", "pad", mainExit] : ["plain", "disc", mainExit]);

  /** Runs one line from any open port to a free spot on the outer edge. */
  const leave = (ports: readonly Port[], source?: Component): boolean => {
    wanted += 1;
    const options: { along: number; cost: number; exit: Port; from: Port; side: number }[] = [];
    for (let side = 0; side < 4; side += 1) {
      const span = side % 2 === 0 ? n : m;
      for (let along = -span + 4; along <= span - 4; along += 1) {
        const exit = exitPort(side, along);
        if (!exitClear(exit, 1)) continue;
        const room = Math.min(10, ...exits.map((other) => distance(other, exit.out)));
        for (const from of openPorts(ports)) {
          const turned = Math.abs(from.dir - side * 2);
          const facing = Math.min(turned, 8 - turned) * 2.5;
          const aside = Math.abs(along - from.out[side % 2 === 0 ? 1 : 0]);
          const jog = facing === 0 && aside > 0 && aside < 3 ? 6 : 0;
          options.push({ along, cost: distance(exit.out, from.out) + facing + jog + random() * 5 - room * 0.7, exit, from, side });
        }
      }
    }
    options.sort((p, q) => p.cost - q.cost);
    for (const { along, exit, from, side } of options.slice(0, 6)) {
      const cells = grid.route(from, exit, 1);
      if (!cells) continue;
      usedPorts.add(from);
      if (source) linked.add(source);
      exits.push(exit.out);
      // The repeated line may reach the edge a few cells further along.
      const way = random() < 0.5 ? 1 : -1;
      const step = 2 + Math.floor(random() * 2);
      const shifts = random() < irregular ? [way * step, -way * step, 0, 4, -4] : [0, 3, -3, 5, -5];
      wirePair(from, exit, cells, random() < 0.72 ? mainExit : otherExit, shifts.map((shift) => twinPort(exitPort(side, along + shift))));
      return true;
    }
    return false;
  };

  if (core) {
    coins.forEach((coin) => join(corePorts, coin));
    snakes.forEach((snake, i) => {
      const coin = coins[i];
      if (!coin || random() < 0.5 || !join(coin.ports, snake, coin)) join(corePorts, snake);
    });
    snakes.forEach((snake) => leave(snake.ports, snake));
    coins.forEach((coin) => leave(coin.ports, coin));
    // Remaining center lines run straight out, so the ring stays evenly filled.
    for (const port of openPorts(corePorts)) {
      leave([port]);
      wanted -= 0.6;
    }
  } else {
    const [first, ...rest] = coins;
    if (first) {
      join(corePorts, first);
      for (const coin of rest) {
        if (openPorts(corePorts).length === 0 || !join(corePorts, coin)) join(first.ports, coin, first);
      }
    }
    snakes.forEach((snake, i) => {
      const order = coins.map((_, j) => coins[(i + j) % coins.length]!);
      if (!order.some((coin) => join(coin.ports, snake, coin))) join(corePorts, snake);
    });
    snakes.forEach((snake) => leave(snake.ports, snake));
    coins.forEach((coin) => leave(coin.ports, coin));
    coins.slice(0, detail >= 3 ? 2 : 1).forEach((coin) => leave(coin.ports, coin));
    if (openPorts(corePorts).length > 0) leave(corePorts);
  }
  for (const component of [...coins, ...snakes]) if (linked.has(component)) drawPair(component, false);

  // One calm accent in the largest gap that is left.
  for (let i = 0; i < (detail >= 7 ? 2 : 1); i += 1) {
    const accent = addComponent({ kind: random() < 0.65 ? "trio" : "quad" }, tilted ? [DIAGONAL, -DIAGONAL] : upright);
    if (accent) drawPair(accent, true);
  }

  const links: Link[] = [];
  const bodies = [...drawn.filter(({ after }) => after === identity).map(({ component }) => component)];
  for (const component of bodies) {
    if (component.part.kind === "snake") continue;
    for (const port of component.ports) {
      if (!usedPorts.has(port)) continue;
      links.push({ after: identity, component, port });
      if (!lostTwins.has(port)) links.push({ after: twin, component, port });
    }
  }

  const missing = coins.length + snakes.length - linked.size;
  const score = made / Math.max(1, wanted) + Math.min(made, 8) * 0.04 - bends * 0.004 - detours * 0.3 - missing * 0.3 + (coins.length + snakes.length) * 0.08;
  return { drawn, links, score, wires };
}

/** Layouts do not depend on color or line width, so those controls stay instant. */
const layoutCache = new Map<string, Layout>();

function bestLayout(area: Area, seed: string): Layout {
  const key = JSON.stringify([area, seed]);
  const cached = layoutCache.get(key);
  if (cached) return cached;
  let best = composeLayout(area, createRandom(hashString(`${seed}:0`)));
  for (let attempt = 1; attempt < 10; attempt += 1) {
    const layout = composeLayout(area, createRandom(hashString(`${seed}:${attempt}`)));
    if (layout.score > best.score) best = layout;
  }
  if (layoutCache.size > 40) layoutCache.clear();
  layoutCache.set(key, best);
  return best;
}

function drawExit(pen: Pen, style: ExitStyle, points: readonly Pt[], show: SchemeShowId, scale: number): void {
  const end = points[points.length - 1]!;
  const before = points[points.length - 2]!;
  const length = distance(end, before);
  const ux = (end[0] - before[0]) / length;
  const uy = (end[1] - before[1]) / length;
  const back = (depth: number, across = 0): Pt => [
    end[0] - ux * depth - uy * across,
    end[1] - uy * depth + ux * across,
  ];
  const half = pen.lw / 2;
  const bare = style === "plain" || show === "lines";
  const stop = bare ? half : (style === "launch" ? 1.5 : 1) * Math.min(1, scale);
  if (show !== "elements") pen.line([...points.slice(0, -1), back(stop)], 0.5);
  if (bare) return;
  const tip = Math.min(3, 3 * scale);
  const wing = 1.5 * scale;
  const base = 0.9 * scale;
  if (style === "launch") {
    pen.polygon([back(tip, half), back(base, wing), back(0, wing), back(0, -wing), back(base, -wing), back(tip, -half)]);
  } else if (style === "pad") pen.polygon([back(0, scale), back(2 * scale, scale), back(2 * scale, -scale), back(0, -scale)]);
  else if (style === "disc") pen.disc(back(0.95 * scale), 0.95 * scale);
}

function drawCircuit(pen: Pen, area: Area, seed: string, show: SchemeShowId, scale: number): void {
  const layout = bestLayout(area, seed);
  for (const { exit, points } of layout.wires) {
    if (exit) drawExit(pen, exit, points, show, scale);
    else if (show !== "elements") pen.line(points, 0.5);
  }
  if (show !== "elements") {
    for (const { after, component, port } of layout.links) {
      if (show === "lines") {
        // Without the coin or chip its lines meet inside instead of leaving a hole;
        // an upright chip has two lines per side, which join pairwise at its inner corners.
        const paired = component.part.kind === "chip" && component.angle === 0;
        const inner: Pt = paired
          ? [Math.sign(port.at[0]) * 2, Math.sign(port.at[1]) * 2]
          : [component.x, component.y];
        pen.line([after(port.at), after(inner)], 0);
        continue;
      }
      const [dx, dy] = directions[port.dir]!;
      const step = Math.hypot(dx, dy);
      const gap = component.hw - bodySize(component, scale);
      if (gap > 0) pen.line([after(port.at), after([port.at[0] - (dx / step) * gap, port.at[1] - (dy / step) * gap])], 0);
    }
  }
  for (const { after, component } of layout.drawn) {
    const isLine = component.part.kind === "snake";
    if (show === "all" || isLine === (show === "lines")) drawComponent(pen, component, after, scale);
  }
}

export function buildSchemeModel(params: SchemeParams): WaferModel {
  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const aspect = params.center === "wide" ? 16 / 9 : 1;
  const onTop = params.placement === "top";
  const share = onTop ? 1 : Math.min(0.85, Math.max(0.1, params.centerSize / 100));
  const fit = params.size / 100;
  // Equal depth around the center on all sides; the whole figure fits the canvas.
  const half = Math.min((height / 2) * fit, ((width / 2) * fit) / (aspect * share + 1 - share));
  const b = half * share;
  const a = b * aspect;
  const center: Pt = [width / 2, height / 2];
  const weight = params.weight * (Math.min(width, height) / 1080);
  const detail = Math.max(1, Math.min(10, Math.round(params.detail)));
  const { irregularity, show } = params;
  const scale = Math.max(0.4, Math.min(1.3, params.squareSize / 100));

  const solid = linePath(box(center[0], center[1], a, b), 0, true);
  const sections: WaferSection[] = [
    {
      elementCount: 1,
      id: "center",
      shapes: [{ d: solid, fill: params.centerColor, opacity: 1, stroke: null, strokeWidth: 0 }],
    },
  ];
  const penFor = (color: string, cell: number): Pen => new Pen(color, center, cell, Math.min(weight / cell, 0.5));
  if (!onTop) {
    const cell = half / (20 + detail);
    const pen = penFor(params.outsideColor, cell);
    const core: Pt = [a / cell, b / cell];
    drawCircuit(pen, { a: (a + half - b) / cell, b: half / cell, core, detail, irregularity }, `outside:${params.seed}`, show, scale);
    sections.push(pen.section("circuit-outside"));
  }
  if (params.placement !== "outside") {
    const cell = b / (onTop ? 17 + detail : 14);
    const pen = penFor(params.insideColor, cell);
    const insideDetail = onTop ? detail : Math.min(detail, 2);
    drawCircuit(pen, { a: a / cell, b: b / cell, core: null, detail: insideDetail, irregularity }, `top:${params.seed}`, show, scale);
    sections.push(pen.section("circuit-on-top"));
  }
  return {
    elementCount: sections.reduce((total, section) => total + section.elementCount, 0),
    height,
    sections,
    width,
  };
}
