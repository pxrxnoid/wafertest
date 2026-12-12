/** Octilinear grid router: lines run at 0/45/90 degrees, keep clear of each other and never cross. */

export type Pt = readonly [number, number];

export const directions: readonly Pt[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/**
 * Exactly rounded, unlike Math.hypot, whose last digit can change between runs.
 * Layout choices compare lengths, so a Variation number must always measure the same.
 */
export function length(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

export function directionIndex(x: number, y: number): number {
  return ((Math.round((Math.atan2(y, x) * 4) / Math.PI) % 8) + 8) % 8;
}

/** `at` is where the line touches its component, `out` the grid cell it first reaches, `dir` points away. */
export type Port = Readonly<{ at: Pt; dir: number; out: Pt }>;

/** Whole-number costs (one cell = 1000) keep every comparison exact, so routes are repeatable. */
const CELL = 1000;
const DIAGONAL_CELL = 1414;
const turnCosts = [0, 2600, 5000] as const;

function turnBetween(a: number, b: number): number {
  const turn = Math.abs(a - b);
  return Math.min(turn, 8 - turn);
}

/** Minimal binary heap of [cost, state]. */
class Queue {
  private readonly heap: (readonly [number, number])[] = [];

  get size(): number {
    return this.heap.length;
  }

  push(entry: readonly [number, number]): void {
    const { heap } = this;
    let i = heap.push(entry) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent]![0] <= entry[0]) break;
      heap[i] = heap[parent]!;
      i = parent;
    }
    heap[i] = entry;
  }

  pop(): number {
    const { heap } = this;
    const top = heap[0]![1];
    const last = heap.pop()!;
    if (heap.length > 0) {
      let i = 0;
      for (;;) {
        let child = i * 2 + 1;
        if (child >= heap.length) break;
        if (child + 1 < heap.length && heap[child + 1]![0] < heap[child]![0]) child += 1;
        if (heap[child]![0] >= last[0]) break;
        heap[i] = heap[child]!;
        i = child;
      }
      heap[i] = last;
    }
    return top;
  }
}

export class RouteGrid {
  private readonly cols: number;
  private readonly occupied: Uint8Array;
  private readonly soft: Int32Array;

  /** Cells run from -m..m and -n..n around the middle of the figure. */
  constructor(
    private readonly m: number,
    private readonly n: number,
    private readonly sideOf: (x: number, y: number) => number,
  ) {
    this.cols = m * 2 + 1;
    this.occupied = new Uint8Array(this.cols * (n * 2 + 1));
    this.soft = new Int32Array(this.occupied.length);
  }

  private index(x: number, y: number): number {
    return x + this.m + (y + this.n) * this.cols;
  }

  private inside(x: number, y: number): boolean {
    return Math.abs(x) <= this.m && Math.abs(y) <= this.n;
  }

  /** Free and on the requested half (1 or -1). */
  free(x: number, y: number, half: number, border = 2): boolean {
    if (Math.abs(x) > this.m - border || Math.abs(y) > this.n - border) return false;
    return this.sideOf(x, y) * half >= 0.9 && this.occupied[this.index(x, y)] === 0;
  }

  /** Visits every cell inside a rotated box. */
  private visit(
    [cx, cy]: Pt,
    [hw, hh]: Pt,
    angle: number,
    use: (x: number, y: number) => void,
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const reach = Math.ceil(length(hw, hh));
    for (let y = Math.floor(cy - reach); y <= cy + reach + 1; y += 1) {
      for (let x = Math.floor(cx - reach); x <= cx + reach + 1; x += 1) {
        const u = (x - cx) * cos + (y - cy) * sin;
        const v = -(x - cx) * sin + (y - cy) * cos;
        if (Math.abs(u) <= hw + 0.01 && Math.abs(v) <= hh + 0.01) use(x, y);
      }
    }
  }

  markBox(center: Pt, half: Pt, angle = 0): void {
    this.visit(center, half, angle, (x, y) => {
      if (this.inside(x, y)) this.occupied[this.index(x, y)] = 1;
    });
  }

  boxFree(center: Pt, size: Pt, angle: number, half: number, border: number): boolean {
    let ok = true;
    this.visit(center, size, angle, (x, y) => {
      if (ok && !this.free(x, y, half, border)) ok = false;
    });
    return ok;
  }

  /** Keeps other lines from parking in front of a port. */
  protect(port: Port, cost: number): void {
    this.visit(port.out, [1, 1], 0, (x, y) => {
      if (this.inside(x, y)) this.soft[this.index(x, y)]! += cost * CELL;
    });
  }

  markPath(cells: readonly Pt[]): void {
    for (const cell of cells) this.markBox(cell, [1, 1]);
  }

  /** A* over (cell, heading); returns every visited cell from a.out to b.out. */
  route(a: Port, b: Port, half: number): Pt[] | null {
    const [gx, gy] = b.out;
    if (!this.free(a.out[0], a.out[1], half) || !this.free(gx, gy, half)) return null;
    const size = this.occupied.length * 8;
    const best = new Int32Array(size).fill(2 ** 30);
    const from = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const queue = new Queue();
    const guess = (x: number, y: number): number => {
      const dx = Math.abs(x - gx);
      const dy = Math.abs(y - gy);
      return Math.max(dx, dy) * CELL + (DIAGONAL_CELL - CELL) * Math.min(dx, dy);
    };
    const cellAt = (cell: number): Pt => [(cell % this.cols) - this.m, Math.floor(cell / this.cols) - this.n];
    const start = this.index(a.out[0], a.out[1]) * 8 + a.dir;
    const goal = this.index(gx, gy);
    const arrive = (b.dir + 4) % 8;
    best[start] = 0;
    queue.push([guess(a.out[0], a.out[1]), start]);
    while (queue.size > 0) {
      const state = queue.pop();
      if (closed[state]) continue;
      closed[state] = 1;
      const cell = state >> 3;
      const heading = state & 7;
      if (cell === goal && heading === arrive) {
        const path: Pt[] = [];
        let previous = -1;
        for (let s = state; s >= 0; s = from[s]!) {
          const visited = s >> 3;
          if (visited !== previous) path.push(cellAt(visited));
          previous = visited;
        }
        return path.reverse();
      }
      const [x, y] = cellAt(cell);
      for (let next = 0; next < 8; next += 1) {
        const turn = turnBetween(heading, next);
        if (turn > 2) continue;
        // Turning in place on the goal cell lets the line line up with the port.
        const stay = cell === goal && next === arrive;
        const nx = stay ? x : x + directions[next]![0];
        const ny = stay ? y : y + directions[next]![1];
        if (!this.free(nx, ny, half)) continue;
        const nextCell = this.index(nx, ny);
        const target = nextCell * 8 + next;
        if (closed[target]) continue;
        const step = stay ? 0 : (next % 2 === 1 ? DIAGONAL_CELL : CELL) + this.soft[nextCell]!;
        const cost = best[state]! + step + turnCosts[turn as 0 | 1 | 2];
        if (cost < best[target]!) {
          best[target] = cost;
          from[target] = state;
          queue.push([cost + guess(nx, ny), target]);
        }
      }
    }
    return null;
  }
}
