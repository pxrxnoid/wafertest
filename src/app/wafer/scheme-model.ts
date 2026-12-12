import { directionIndex, directions, length, RouteGrid, type Port, type Pt } from "./scheme-router";
import { composeBoard } from "./scheme-board";
import { composeFrame } from "./scheme-frame";
import {
  bodySize,
  box,
  CHIP,
  createComponent,
  DIAGONAL,
  distance,
  drawComponent,
  identity,
  linePath,
  makePort,
  partSize,
  Pen,
  PIN,
  pick,
  simplify,
  SNAKE_PITCH,
  type Area,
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
import { createRandom, hashString, num, type WaferModel, type WaferSection } from "./wafer-model";

/**
 * Test mode: a solid center with one bold circuit on top of it and/or around it.
 * Half of the composition is generated and repeated through a 2-way symmetry (half turn or mirror);
 * the repeated half then gets small differences, so it reads as symmetric but never as a stamp.
 * All geometry is in grid cells around the figure's middle until it reaches the Pen.
 */

export type SchemePlacementId = "outside" | "top" | "both";
export type SchemeCenterId = "square" | "wide";
export type SchemePatternId = "coils" | "board";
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
export const schemePatternOptions: readonly { label: string; value: SchemePatternId }[] = [
  { label: "Coils", value: "coils" },
  { label: "Board", value: "board" },
];

export const isSchemePatternId = (value: unknown): value is SchemePatternId =>
  schemePatternOptions.some((option) => option.value === value);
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
  pattern: SchemePatternId;
  placement: SchemePlacementId;
  seed: number;
  show: SchemeShowId;
  size: number;
  squareSize: number;
  symmetric: boolean;
  weight: number;
  width: number;
}>;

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
  } else if (random() < 0.4) {
    const roomy = Math.min(m, n) >= 15;
    const most = Math.floor((turn && Math.abs(ax * ay) > 0.1 ? n * 1.15 : sideways ? m : n) / SNAKE_PITCH);
    let strokes = Math.max(4, Math.min(most, roomy ? 6 + Math.floor(random() * 4) : 5 + Math.floor(random() * 3)));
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
  const coinCount = Math.max(1, Math.round((1.2 + detail * 0.25) * spread));
  // Coils are the accent, not the filling: one pair at most by default, often none beside a coiled middle.
  const coiled = !core && corePorts.length === 1;
  const snakeCount = Math.max(0, Math.round((detail * 0.22 + random() * 0.3) * spread) - (coiled ? 1 : 0));
  const snakes: Component[] = [];
  const coins: Component[] = [];

  const snakeReach = pick(random, [2.5, 3, 3]);
  const snakeStrokes = 4 + Math.floor(random() * 3);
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

function bestLayout(key: string, seed: string, attempts: number, compose: (random: Random) => Layout): Layout {
  const cached = layoutCache.get(key);
  if (cached) return cached;
  let best = compose(createRandom(hashString(`${seed}:0`)));
  for (let attempt = 1; attempt < attempts; attempt += 1) {
    const layout = compose(createRandom(hashString(`${seed}:${attempt}`)));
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
  const stop = bare ? half : (style === "dot" ? PIN : (style === "launch" ? 1.5 : 1) * Math.min(1, scale));
  if (show !== "elements") pen.line([...points.slice(0, -1), back(stop)], 0.5);
  if (bare) return;
  const tip = Math.min(3, 3 * scale);
  const wing = 1.5 * scale;
  const base = 0.9 * scale;
  if (style === "launch") {
    pen.polygon([back(tip, half), back(base, wing), back(0, wing), back(0, -wing), back(base, -wing), back(tip, -half)]);
  } else if (style === "pad") pen.polygon([back(0, scale), back(2 * scale, scale), back(2 * scale, -scale), back(0, -scale)]);
  else if (style === "disc") pen.disc(back(0.95 * scale), 0.95 * scale);
  else if (style === "dot") pen.disc(back(PIN), PIN * scale);
}

function drawCircuit(pen: Pen, layout: Layout, show: SchemeShowId, scale: number): void {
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
      const step = length(dx, dy);
      // Lines meeting a diamond at its tip have further to go than lines meeting a flat side.
      const tip = (port.dir % 2 === 1) !== (component.angle !== 0) ? Math.SQRT2 : 1;
      const gap = (component.hw - bodySize(component, scale)) * tip;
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
  const { irregularity, pattern, show } = params;
  const seed = `${pattern}:${params.seed}`;
  const board = pattern === "board";
  const scale = Math.max(0.4, Math.min(1.3, params.squareSize / 100));

  const solid = linePath(box(center[0], center[1], a, b), 0, true);
  const sections: WaferSection[] = [
    {
      elementCount: 1,
      id: "center",
      shapes: [{ d: solid, fill: params.centerColor, opacity: 1, stroke: null, strokeWidth: 0 }],
    },
  ];
  const penFor = (color: string, cell: number): Pen => new Pen(color, center, cell, Math.min(weight / cell, board ? 0.42 : 0.5));
  const freeLayout = (area: Area, layoutSeed: string): Layout =>
    bestLayout(`${pattern}:${layoutSeed}:${JSON.stringify(area)}`, layoutSeed, board ? 5 : 10, (random) =>
      board ? composeBoard(area, random) : composeLayout(area, random),
    );
  if (!onTop) {
    const cell = half / (board ? 21 + detail * 1.25 : 20 + detail);
    const pen = penFor(params.outsideColor, cell);
    const core: Pt = [a / cell, b / cell];
    const depth = (half - b) / cell;
    const area: Area = { a: core[0] + depth, b: core[1] + depth, core, detail, irregularity };
    const layout = params.symmetric
      ? bestLayout(`frame:${seed}:${detail}:${core.map(num).join(":")}:${num(depth)}`, seed, 4, (random) =>
          composeFrame(core, depth, pattern, detail, random),
        )
      : freeLayout(area, `outside:${params.seed}`);
    drawCircuit(pen, layout, show, scale);
    sections.push(pen.section("circuit-outside"));
  }
  if (params.placement !== "outside") {
    const cell = b / (board ? (onTop ? 19 + detail * 1.25 : 15) : onTop ? 17 + detail : 14);
    const pen = penFor(params.insideColor, cell);
    const insideDetail = onTop ? detail : Math.min(detail, 2);
    const area: Area = { a: a / cell, b: b / cell, core: null, detail: insideDetail, irregularity };
    drawCircuit(pen, freeLayout(area, `top:${params.seed}`), show, scale);
    sections.push(pen.section("circuit-on-top"));
  }
  return {
    elementCount: sections.reduce((total, section) => total + section.elementCount, 0),
    height,
    sections,
    width,
  };
}
