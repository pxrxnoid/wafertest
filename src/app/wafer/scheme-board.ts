import { directionIndex, directions, RouteGrid, type Port, type Pt } from "./scheme-router";
import {
  createComponent,
  distance,
  identity,
  partSize,
  pick,
  place,
  shuffle,
  simplify,
  type Area,
  type Component,
  type Drawn,
  type ExitStyle,
  type Layout,
  type Map2,
  type Part,
  type Random,
  type Wire,
} from "./scheme-parts";

/**
 * Circuit-board pattern: rows of round pins along the center, more pin blocks around it,
 * and bundles of parallel lines that step aside at 45 degrees. Same 2-way symmetry as the other pattern.
 */

type PinSide = { readonly dir: number; readonly ports: Port[] };

const PITCH = 2;

function middleOf(ports: readonly Port[]): Pt {
  const sum = ports.reduce<Pt>(([x, y], port) => [x + port.out[0], y + port.out[1]], [0, 0]);
  return [sum[0] / ports.length, sum[1] / ports.length];
}

/** Both long sides of a pin block, each with its ports in order. */
function pinSides(component: Component): PinSide[] {
  if (component.part.kind !== "pins") return [];
  const { gap, pins, rows } = component.part;
  const local = place(component.x, component.y, component.angle);
  return [-1, 1].map((way) => {
    const [ox, oy] = place(0, 0, component.angle)([0, way]);
    const dir = directionIndex(ox, oy);
    const [dx, dy] = directions[dir]!;
    const ports = Array.from({ length: pins }, (_, i): Port => {
      const [x, y] = local([i * PITCH - (pins - 1), rows === 1 ? 0 : (way * gap) / 2]);
      const at: Pt = [Math.round(x), Math.round(y)];
      return { at, dir, out: [at[0] + dx * 2, at[1] + dy * 2] };
    });
    return { dir, ports };
  });
}

export function composeBoard(area: Area, random: Random): Layout {
  const { a, b, detail } = area;
  const irregular = area.irregularity / 100;
  const m = Math.floor(a);
  const n = Math.floor(b);

  const turn = random() < 0.7;
  const sideways = random() < 0.5;
  const twin: Map2 = turn ? ([x, y]) => [-x, -y] : sideways ? ([x, y]) => [-x, y] : ([x, y]) => [x, -y];
  const sideOf = (x: number, y: number): number => (sideways ? x : y);
  const grid = new RouteGrid(m, n, sideOf);
  const twinPort = (port: Port): Port => {
    const [dx, dy] = twin(directions[port.dir]!);
    return { at: twin(port.at), dir: directionIndex(dx, dy), out: twin(port.out) };
  };

  const drawn: Drawn[] = [];
  const wires: Wire[] = [];
  const centers: Pt[] = [[0, 0]];
  const exits: Pt[] = [];
  const usedPorts = new Set<Port>();
  let wanted = 0;
  let made = 0;

  const addPair = (component: Component): void => {
    const { angle, hh, hw, part, x, y } = component;
    const margin = part.kind === "pair" ? 1.2 : 0.4;
    grid.markBox([x, y], [hw + margin, hh + margin], angle);
    grid.markBox(twin([x, y]), [hw + margin, hh + margin], angle);
    centers.push([x, y], twin([x, y]));
    drawn.push({ after: identity, component }, { after: twin, component });
  };

  /* The middle: the solid center itself, or a die drawn on top of it. */
  const core: Pt = area.core ?? [Math.round(a * 0.3), Math.round(b * 0.26)];
  grid.markBox([0, 0], [core[0] + 1, core[1] + 1]);
  if (!area.core) {
    const die: Part = { kind: "die", hh: core[1], hw: core[0], solid: random() < 0.6 };
    drawn.push({ after: identity, component: createComponent(die, 0, 0, 0) });
  }

  const wide = a > b * 1.2;
  const rowsAcross = wide || random() < 0.5;
  const everySide = !wide && random() < 0.45;
  const sources: PinSide[] = [];
  for (let side = 0; side < 4; side += 1) {
    const [dx, dy] = directions[side * 2]!;
    const edge = core[side % 2]!;
    const half = core[(side + 1) % 2]!;
    const depth = Math.ceil(edge + 1);
    const at = (along: number, d: number): Pt => (side % 2 === 0 ? [dx * d, along] : [along, dy * d]);
    const alongs: number[] = [];
    for (let along = -Math.floor(half); along <= half; along += 1) {
      if (Math.abs(along) % 2 === 1 && sideOf(...at(along, depth)) >= 0.9) alongs.push(along);
    }
    if (alongs.length === 0) continue;
    if (everySide || (side % 2 === 1) === rowsAcross) {
      const middle = (alongs[0]! + alongs[alongs.length - 1]!) / 2;
      const [x, y] = at(middle, depth);
      // Keep the square pin on the outer end so two halves of one row never show it twice in the middle.
      const first = middle > 0 ? alongs.length - 1 : 0;
      const row = createComponent({ kind: "pins", first, gap: 0, pins: alongs.length, rows: 1 }, x, y, side % 2 === 1 ? 0 : Math.PI / 2);
      addPair(row);
      const facing = pinSides(row).find(({ dir }) => dir === side * 2);
      if (facing) sources.push(facing);
    } else {
      // Sides without pins send a few lines straight from the center.
      const count = Math.min(alongs.length, 2 + Math.floor(random() * 3));
      const first = Math.floor(random() * (alongs.length - count + 1));
      sources.push({
        dir: side * 2,
        ports: alongs.slice(first, first + count).map((along) => ({
          at: at(along, edge),
          dir: side * 2,
          out: at(along, Math.floor(edge + 1) + 1),
        })),
      });
    }
  }

  /* Pin blocks further out, spread where there is room. */
  const spread = Math.sqrt(a / b);
  const addBlock = (part: Part, angles: readonly number[], margin: number): Component | null => {
    const [hw, hh] = partSize(part);
    let best: { angle: number; score: number; x: number; y: number } | null = null;
    for (let attempt = 0; attempt < 160; attempt += 1) {
      const x = Math.round((random() * 2 - 1) * (m - 2));
      const y = Math.round((random() * 2 - 1) * (n - 2));
      const angle = pick(random, angles);
      if (!grid.boxFree([x, y], [hw + margin, hh + margin], angle, 1, part.kind === "pins" ? 3 : 1)) continue;
      const score = Math.min(16, ...centers.map((center) => distance(center, [x, y]))) + random() * 2;
      if (!best || score > best.score) best = { angle, score, x, y };
    }
    if (!best) return null;
    const component = createComponent(part, best.x, best.y, best.angle);
    addPair(component);
    return component;
  };
  const main = rowsAcross ? 0 : Math.PI / 2;
  const blockAngles = random() < 0.65 ? [main] : [0, Math.PI / 2];
  const blockCount = Math.max(1, Math.round((1 + detail * 0.35) * spread));
  const blocks: PinSide[] = [];
  for (let i = 0; i < blockCount; i += 1) {
    const pins = 5 + Math.floor(random() * 5);
    const gap = pick(random, [2, 2, 4]);
    const block =
      addBlock({ kind: "pins", first: 0, gap, pins, rows: 2 }, blockAngles, 2.5) ??
      addBlock({ kind: "pins", first: 0, gap: 2, pins: 5, rows: 2 }, [0, Math.PI / 2], 2) ??
      addBlock({ kind: "pins", first: 0, gap: 0, pins: 4, rows: 1 }, [0, Math.PI / 2], 2);
    if (block) blocks.push(...pinSides(block));
  }
  const dots = addBlock({ kind: "pair" }, [0, Math.PI / 2, Math.PI / 4], 1.5);
  if (dots && detail >= 6) addBlock({ kind: "pair" }, [0, Math.PI / 2], 1.5);

  /* Lines. */
  const exitAt = (dir: number, along: number): Port => {
    const [dx, dy] = directions[dir]!;
    const back = (dir + 4) % 8;
    return dy === 0
      ? { at: [dx * a, along], dir: back, out: [dx * (m - 2), along] }
      : { at: [along, dy * b], dir: back, out: [along, dy * (n - 2)] };
  };
  const clear = (port: Port, half: number): boolean =>
    grid.free(port.out[0], port.out[1], half) && exits.every((exit) => distance(exit, port.out) >= PITCH);
  const direct = (from: Port, to: Port, half: number): Pt[] | null => {
    const cells = grid.route(from, to, half);
    return cells && cells.length <= distance(from.out, to.out) * 1.5 + 6 ? cells : null;
  };
  const record = (from: Port, to: Port, cells: readonly Pt[], exit?: ExitStyle): void => {
    grid.markPath(cells);
    wires.push({ exit, points: simplify([from.at, ...cells, to.at]) });
    if (exit) exits.push(to.out);
  };
  /** Draws a line and its repeat; the repeat may end somewhere slightly different. */
  const connect = (from: Port, to: Port, exit?: ExitStyle, moved: readonly Port[] = []): boolean => {
    wanted += 1;
    if (usedPorts.has(from) || usedPorts.has(to) || (exit && !clear(to, 1))) return false;
    const cells = direct(from, to, 1);
    if (!cells) return false;
    usedPorts.add(from).add(to);
    record(from, to, cells, exit);
    made += 1;
    const twinFrom = twinPort(from);
    const copy = cells.map(twin);
    for (const target of [...moved, twinPort(to)]) {
      if (exit && !clear(target, -1)) continue;
      const same = distance(target.out, twin(to.out)) < 0.1;
      const path = same && copy.every(([x, y]) => grid.free(x, y, -1)) ? copy : direct(twinFrom, target, -1);
      if (!path) continue;
      record(twinFrom, target, path, exit);
      return true;
    }
    made -= 0.5;
    return true;
  };

  const edgeStyle: ExitStyle = area.core ? "dot" : pick(random, ["plain", "dot"] as const);
  const alongOf = (port: Port): number => (port.dir % 4 === 0 ? port.out[1] : port.out[0]);
  /** Sends neighbouring pins to the edge as one parallel bundle. */
  const toEdge = (ports: readonly Port[]): number => {
    const shifts = shuffle(random, [0, 4, -4, 7, -7, 10, -10]);
    for (const shift of shifts) {
      const targets = ports.map((port) => exitAt(port.dir, alongOf(port) + shift));
      if (!targets.every((target) => clear(target, 1))) continue;
      // Lead with the line on the inside of the bend so the rest can nest behind it.
      const order = ports.map((_, i) => i);
      if (shift > 0) order.reverse();
      const way = random() < 0.5 ? PITCH : -PITCH;
      const differs = random() < irregular;
      let count = 0;
      for (const i of order) {
        const port = ports[i]!;
        const moved = differs ? [twinPort(exitAt(port.dir, alongOf(port) + shift + way))] : [];
        if (connect(port, targets[i]!, edgeStyle, moved)) count += 1;
      }
      if (count > 0) return count;
    }
    return 0;
  };
  /** Short lines that end in a dot, stepped like a staircase. */
  const toDots = (ports: readonly Port[]): void => {
    const length = 3 + Math.floor(random() * 3);
    const step = pick(random, [-1, 1, 2]);
    const lean = pick(random, [-2, 0, 2, 3]);
    ports.forEach((port, i) => {
      const [dx, dy] = directions[port.dir]!;
      const end = (reach: number): Port => {
        const [x, y] = port.out;
        const cell: Pt = [x + dx * reach + Math.abs(dy) * lean, y + dy * reach + Math.abs(dx) * lean];
        return { at: cell, dir: (port.dir + 4) % 8, out: cell };
      };
      const reach = Math.max(2, length + (step > 0 ? i * step : (ports.length - 1 - i) * -step));
      const moved = random() < irregular ? [twinPort(end(reach + 2))] : [];
      connect(port, end(reach), "dot", moved);
    });
  };
  /** Pin to pin, in order, into the nearest block side that faces this way. */
  const toBlock = (ports: readonly Port[]): number => {
    const from = middleOf(ports);
    const options = blocks
      .map((side) => ({ open: side.ports.filter((port) => !usedPorts.has(port)), side }))
      .filter(({ open }) => open.length >= 2)
      .map(({ open, side }) => {
        const to = middleOf(open);
        const [dx, dy] = directions[side.dir]!;
        const faces = (from[0] - to[0]) * dx + (from[1] - to[1]) * dy > 1;
        return { far: distance(from, to) + (faces ? 0 : 100), open };
      })
      .filter(({ far }) => far < 60)
      .sort((p, q) => p.far - q.far);
    for (const { open } of options.slice(0, 2)) {
      const near = [...open]
        .sort((p, q) => distance(p.out, from) - distance(q.out, from))
        .slice(0, ports.length)
        .sort((p, q) => open.indexOf(p) - open.indexOf(q));
      // Pair in whichever order keeps the bundle untwisted.
      const spread2 = (list: readonly Port[]): number =>
        list.reduce((sum, port, i) => sum + distance(port.out, ports[i]!.out) * distance(port.out, ports[i]!.out), 0);
      const flipped = [...near].reverse();
      const targets = spread2(flipped) < spread2(near) ? flipped : near;
      let count = 0;
      targets.forEach((target, i) => {
        if (connect(ports[i]!, target)) count += 1;
      });
      if (count > 0) return count;
    }
    return 0;
  };
  const chunks = (ports: readonly Port[]): Port[][] => {
    const result: Port[][] = [];
    for (let i = 0; i < ports.length; ) {
      const size = 2 + Math.floor(random() * 4);
      result.push(ports.slice(i, i + size).filter((port) => !usedPorts.has(port)));
      i += size;
    }
    return result.filter((chunk) => chunk.length > 0);
  };

  for (const { ports } of sources) {
    for (const chunk of chunks(ports)) {
      const choice = random();
      if (choice < 0.5 && toBlock(chunk) > 0) continue;
      if (choice < 0.85 && toEdge(chunk) > 0) continue;
      if (choice < 0.95) toDots(chunk.slice(0, 3));
    }
  }
  const busy = 0.35 + detail * 0.05;
  for (const { ports } of blocks) {
    for (const chunk of chunks(ports)) {
      const choice = random();
      if (choice > busy + 0.15) continue;
      if (choice < busy && toEdge(chunk) > 0) continue;
      toDots(chunk.slice(0, 3));
    }
  }

  return { drawn, links: [], score: made * 0.05 + (made / Math.max(1, wanted)) * 0.6 + blocks.length * 0.08, wires };
}
