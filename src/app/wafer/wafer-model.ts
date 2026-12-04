import {
  buildWaferRamp,
  isWaferPaletteId,
  WAFER_COLOR_BUCKETS,
  waferRampColor,
  type WaferPaletteId,
  type WaferRamp,
} from "./wafer-palettes";

export type WaferParams = Readonly<{
  density: number;
  height: number;
  hueShift: number;
  iridescence: number;
  margin: number;
  padRing: boolean;
  palette: WaferPaletteId;
  scale: number;
  seed: number;
  width: number;
}>;

/** One batched draw: either a filled rectangle or a multi-rect path in one color. */
export type WaferShape =
  | Readonly<{ fill: string; h: number; kind: "rect"; opacity: number; w: number; x: number; y: number }>
  | Readonly<{ d: string; fill: string; kind: "path"; opacity: number }>;

export type WaferSection = Readonly<{ elementCount: number; id: string; shapes: readonly WaferShape[] }>;

export type WaferModel = Readonly<{
  elementCount: number;
  height: number;
  sections: readonly WaferSection[];
  width: number;
}>;

const GOLDEN = 0.6180339887;
const MIN_SECTION_UNITS = 7;
const GUTTER_UNITS = 2;
const MAX_DEPTH = 16;
const MAX_SECTIONS = 900;

type URect = { h: number; w: number; x: number; y: number };

function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash01(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function fract(value: number): number {
  return value - Math.floor(value);
}

function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function waferUnitSize(scale: number): number {
  return 2.4 + scale * 0.034;
}

type Leaf = { key: string; rect: URect };

/**
 * Recursive golden-ratio subdivision in integer grid units. Equal repeated splits
 * share one content key so repeated blocks (like memory banks) render identically.
 */
function subdivide(
  rect: URect,
  depth: number,
  key: string,
  seed: number,
  leaves: Leaf[],
): void {
  const random = createRandom(hashString(`${seed}:${key}`));
  const canSplitW = rect.w >= MIN_SECTION_UNITS * 2 + GUTTER_UNITS;
  const canSplitH = rect.h >= MIN_SECTION_UNITS * 2 + GUTTER_UNITS;
  // Sections stop subdividing near a target size measured in grid units, so a smaller
  // unit (low Scale) yields many more sections and a larger unit yields fewer.
  const targetUnits = 16 + random() * 34;
  const smallEnough = rect.w <= targetUnits && rect.h <= targetUnits * 1.3;
  const earlyStop = depth >= 3 && rect.w * rect.h < targetUnits * targetUnits * 2.5 && random() < 0.18;
  if (
    depth >= MAX_DEPTH ||
    leaves.length >= MAX_SECTIONS ||
    (!canSplitW && !canSplitH) ||
    smallEnough ||
    earlyStop
  ) {
    leaves.push({ key, rect });
    return;
  }

  const preferWidth = rect.w / Math.max(1, rect.h) >= 1;
  let splitAlongWidth = random() < 0.82 ? preferWidth : !preferWidth;
  if (splitAlongWidth && !canSplitW) splitAlongWidth = false;
  if (!splitAlongWidth && !canSplitH) splitAlongWidth = true;

  const length = splitAlongWidth ? rect.w : rect.h;
  const mode = random();
  const parts: { key: string; offset: number; size: number }[] = [];

  if (mode < 0.24) {
    // Repeated identical banks.
    const maxCount = Math.floor((length + GUTTER_UNITS) / (MIN_SECTION_UNITS + GUTTER_UNITS));
    const count = Math.min(maxCount, 2 + Math.floor(random() * 3));
    if (count >= 2) {
      const size = Math.floor((length - GUTTER_UNITS * (count - 1)) / count);
      const sharedKey = `${key}r${count}`;
      for (let index = 0; index < count; index += 1) {
        parts.push({ key: sharedKey, offset: index * (size + GUTTER_UNITS), size });
      }
    }
  }

  if (parts.length === 0) {
    const ratio = mode < 0.82 ? (random() < 0.5 ? GOLDEN : 1 - GOLDEN) : random() < 0.5 ? 0.5 : GOLDEN * GOLDEN;
    let first = Math.round((length - GUTTER_UNITS) * ratio);
    first = Math.max(MIN_SECTION_UNITS, Math.min(length - GUTTER_UNITS - MIN_SECTION_UNITS, first));
    const second = length - GUTTER_UNITS - first;
    if (first < MIN_SECTION_UNITS || second < MIN_SECTION_UNITS) {
      leaves.push({ key, rect });
      return;
    }
    parts.push({ key: `${key}a`, offset: 0, size: first });
    parts.push({ key: `${key}b`, offset: first + GUTTER_UNITS, size: second });
  }

  for (const part of parts) {
    const child: URect = splitAlongWidth
      ? { h: rect.h, w: part.size, x: rect.x + part.offset, y: rect.y }
      : { h: part.size, w: rect.w, x: rect.x, y: rect.y + part.offset };
    subdivide(child, depth + 1, part.key, seed, leaves);
  }
}

type LeafKind = "cells" | "array" | "bars" | "logic" | "solid" | "rings";

function chooseKind(random: () => number, rect: URect): LeafKind {
  const area = rect.w * rect.h;
  const roll = random();
  if (area > 900 && roll < 0.3) return "array";
  if (roll < 0.42) return "cells";
  if (roll < 0.58) return "bars";
  if (roll < 0.76) return "logic";
  if (roll < 0.9) return "solid";
  return "rings";
}

class ShapeBatch {
  private readonly buckets = new Map<number, string[]>();
  count = 0;

  add(bucket: number, x: number, y: number, w: number, h: number): void {
    let list = this.buckets.get(bucket);
    if (!list) {
      list = [];
      this.buckets.set(bucket, list);
    }
    list.push(`M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}z`);
    this.count += 1;
  }

  flush(ramp: WaferRamp, lightness: number, opacity: number, shapes: WaferShape[]): void {
    const keys = [...this.buckets.keys()].sort((a, b) => a - b);
    for (const bucket of keys) {
      shapes.push({
        d: this.buckets.get(bucket)!.join(""),
        fill: waferRampColor(ramp, bucket, lightness),
        kind: "path",
        opacity,
      });
    }
  }
}

type ColorField = Readonly<{
  angleCos: number;
  angleSin: number;
  iridescence: number;
  wavelength: number;
}>;

function colorBucket(field: ColorField, phase: number, x: number, y: number, jitter: number): number {
  const band = ((x * field.angleCos + y * field.angleSin) / field.wavelength) * field.iridescence;
  return Math.floor(fract(phase + band + jitter * 0.04) * WAFER_COLOR_BUCKETS);
}

function emitLeaf(
  leaf: Leaf,
  index: number,
  unit: number,
  originX: number,
  originY: number,
  params: WaferParams,
  ramp: WaferRamp,
  field: ColorField,
): WaferSection {
  const random = createRandom(hashString(`${params.seed}:leaf:${leaf.key}`));
  const keyHash = hashString(leaf.key);
  const kind = chooseKind(random, leaf.rect);
  const phase = random();
  const lightness = 0.78 + random() * 0.34;
  const density = params.density / 100;
  const shapes: WaferShape[] = [];
  const batch = new ShapeBatch();

  const px = originX + leaf.rect.x * unit;
  const py = originY + leaf.rect.y * unit;
  const pw = leaf.rect.w * unit;
  const ph = leaf.rect.h * unit;

  shapes.push({
    fill: waferRampColor(ramp, Math.floor(phase * WAFER_COLOR_BUCKETS), 0.3),
    h: ph,
    kind: "rect",
    opacity: 0.38,
    w: pw,
    x: px,
    y: py,
  });

  let element = 0;
  const place = (x: number, y: number, w: number, h: number) => {
    element += 1;
    const visibility = hash01(keyHash, element);
    if (visibility >= density) return;
    batch.add(colorBucket(field, phase, x + w / 2, y + h / 2, visibility), x, y, w, h);
  };

  const inset = unit;
  const ix = px + inset;
  const iy = py + inset;
  const iw = pw - inset * 2;
  const ih = ph - inset * 2;

  if (kind === "cells") {
    const pitchUnits = [1, 1, 1, 2, 3][Math.floor(random() * 5)]!;
    const pitch = pitchUnits * unit;
    const aspect = random() < 0.65 ? 1 : random() < 0.5 ? 0.5 : 2;
    const pitchX = aspect >= 1 ? pitch : pitch * 0.5 * 2;
    const pitchY = aspect >= 1 ? pitch / aspect : pitch;
    const fill = 0.62 + random() * 0.22;
    const cols = Math.max(1, Math.floor(iw / pitchX));
    const rows = Math.max(1, Math.floor(ih / pitchY));
    const ox = ix + (iw - cols * pitchX) / 2;
    const oy = iy + (ih - rows * pitchY) / 2;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        place(ox + col * pitchX, oy + row * pitchY, pitchX * fill, pitchY * fill);
      }
    }
  } else if (kind === "array") {
    const ratio = iw / Math.max(1, ih);
    const banksX = Math.max(1, Math.min(4, Math.round(ratio * (1 + Math.floor(random() * 2)))));
    const banksY = Math.max(1, Math.min(4, Math.round((1 / ratio) * (1 + Math.floor(random() * 2)))));
    const gap = unit;
    const bankW = (iw - gap * (banksX - 1)) / banksX;
    const bankH = (ih - gap * (banksY - 1)) / banksY;
    const pitchX = unit * (random() < 0.5 ? 0.5 : 1);
    const pitchY = unit * 0.5;
    for (let by = 0; by < banksY; by += 1) {
      for (let bx = 0; bx < banksX; bx += 1) {
        const bxp = ix + bx * (bankW + gap);
        const byp = iy + by * (bankH + gap);
        const cols = Math.max(1, Math.floor(bankW / pitchX));
        const rows = Math.max(1, Math.floor(bankH / pitchY));
        for (let row = 0; row < rows; row += 1) {
          for (let col = 0; col < cols; col += 1) {
            place(bxp + col * pitchX, byp + row * pitchY, pitchX * 0.78, pitchY * 0.7);
          }
        }
      }
    }
  } else if (kind === "bars") {
    const vertical = random() < 0.5;
    const across = vertical ? iw : ih;
    const along = vertical ? ih : iw;
    const pitch = unit * (random() < 0.5 ? 0.5 : 1);
    const barCount = Math.max(1, Math.floor(across / pitch));
    const segmentUnits = 2 + Math.floor(random() * 6);
    const segment = Math.min(along, segmentUnits * unit);
    const segmentsPerBar = Math.max(1, Math.floor(along / segment));
    for (let bar = 0; bar < barCount; bar += 1) {
      for (let seg = 0; seg < segmentsPerBar; seg += 1) {
        const a = bar * pitch;
        const b = seg * segment;
        const thick = pitch * 0.6;
        const len = segment - unit * 0.3;
        if (vertical) place(ix + a, iy + b, thick, len);
        else place(ix + b, iy + a, len, thick);
      }
    }
  } else if (kind === "logic") {
    const rowHeight = unit * (random() < 0.5 ? 1 : 1.5);
    const rows = Math.max(1, Math.floor(ih / rowHeight));
    for (let row = 0; row < rows; row += 1) {
      const rowRandom = createRandom(hashString(`${leaf.key}:row:${row % 7}`) ^ params.seed);
      let x = 0;
      while (x < iw) {
        const w = Math.min(iw - x, unit * (0.5 + Math.floor(rowRandom() * 6) * 0.5));
        if (w > unit * 0.3) place(ix + x, iy + row * rowHeight, w - unit * 0.2, rowHeight * 0.78);
        x += w;
      }
    }
  } else if (kind === "solid") {
    const stripe = unit * 0.5;
    const rows = Math.max(1, Math.floor(ih / stripe));
    const chunk = unit * (4 + Math.floor(random() * 8));
    const chunks = Math.max(1, Math.ceil(iw / chunk));
    for (let row = 0; row < rows; row += 1) {
      for (let c = 0; c < chunks; c += 1) {
        const x = c * chunk;
        place(ix + x, iy + row * stripe, Math.min(chunk, iw - x), stripe * 0.82);
      }
    }
  } else {
    // Concentric rectangular frames made of short segments.
    const step = unit * 1.5;
    const frames = Math.max(1, Math.floor(Math.min(iw, ih) / 2 / step));
    for (let frame = 0; frame < frames; frame += 1) {
      const fx = ix + frame * step;
      const fy = iy + frame * step;
      const fw = iw - frame * step * 2;
      const fh = ih - frame * step * 2;
      const t = unit * 0.6;
      const seg = unit * 3;
      for (let x = 0; x < fw; x += seg) {
        const w = Math.min(seg - unit * 0.4, fw - x);
        place(fx + x, fy, w, t);
        place(fx + x, fy + fh - t, w, t);
      }
      for (let y = seg; y < fh - seg; y += seg) {
        const h = Math.min(seg - unit * 0.4, fh - t - y);
        place(fx, fy + y, t, h);
        place(fx + fw - t, fy + y, t, h);
      }
    }
  }

  batch.flush(ramp, lightness, 1, shapes);
  return { elementCount: batch.count, id: `section-${index}`, shapes };
}

function emitPadRing(
  outer: URect,
  unit: number,
  originX: number,
  originY: number,
  params: WaferParams,
  ramp: WaferRamp,
  field: ColorField,
): WaferSection {
  const batch = new ShapeBatch();
  const density = params.density / 100;
  const padLong = unit * 2;
  const padShort = unit * 1.2;
  const pitch = unit * 3;
  let element = 0;
  const place = (x: number, y: number, w: number, h: number) => {
    element += 1;
    const visibility = hash01(params.seed, element);
    if (visibility >= Math.max(density, 0.35)) return;
    batch.add(colorBucket(field, 0.12, x, y, 0), x, y, w, h);
  };
  const x0 = originX + outer.x * unit;
  const y0 = originY + outer.y * unit;
  const w = outer.w * unit;
  const h = outer.h * unit;
  for (let x = pitch; x < w - pitch; x += pitch) {
    place(x0 + x, y0, padShort, padLong);
    place(x0 + x, y0 + h - padLong, padShort, padLong);
  }
  for (let y = pitch; y < h - pitch; y += pitch) {
    place(x0, y0 + y, padLong, padShort);
    place(x0 + w - padLong, y0 + y, padLong, padShort);
  }
  const shapes: WaferShape[] = [];
  batch.flush(ramp, 1.05, 1, shapes);
  return { elementCount: batch.count, id: "pad-ring", shapes };
}

const modelCache = new Map<string, WaferModel>();

export function buildWaferModel(params: WaferParams): WaferModel {
  const cacheKey = JSON.stringify(params);
  const cached = modelCache.get(cacheKey);
  if (cached) return cached;

  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const unit = waferUnitSize(params.scale);
  const margin = Math.min(params.margin, Math.min(width, height) / 2 - unit * 4);
  const cols = Math.max(0, Math.floor((width - margin * 2) / unit));
  const rows = Math.max(0, Math.floor((height - margin * 2) / unit));
  const originX = (width - cols * unit) / 2;
  const originY = (height - rows * unit) / 2;
  const ramp = buildWaferRamp(params.palette, params.hueShift);
  const angle = (0.3 + (params.seed % 7) * 0.21) * Math.PI;
  const field: ColorField = {
    angleCos: Math.cos(angle),
    angleSin: Math.sin(angle),
    iridescence: (params.iridescence / 100) * 2.2,
    wavelength: Math.max(width, height),
  };

  const sections: WaferSection[] = [];
  let inner: URect = { h: rows, w: cols, x: 0, y: 0 };
  if (params.padRing && cols > 16 && rows > 16) {
    sections.push(emitPadRing(inner, unit, originX, originY, params, ramp, field));
    const ring = 4;
    inner = { h: rows - ring * 2, w: cols - ring * 2, x: ring, y: ring };
  }

  if (inner.w >= MIN_SECTION_UNITS && inner.h >= MIN_SECTION_UNITS) {
    const leaves: Leaf[] = [];
    subdivide(inner, 0, "r", params.seed, leaves);
    leaves.forEach((leaf, index) => {
      sections.push(emitLeaf(leaf, index, unit, originX, originY, params, ramp, field));
    });
  }

  const elementCount = sections.reduce((total, section) => total + section.elementCount, 0);
  const model: WaferModel = { elementCount, height, sections, width };
  if (modelCache.size > 24) modelCache.clear();
  modelCache.set(cacheKey, model);
  return model;
}

export const waferValueTargets = [
  "layout.seed",
  "layout.scale",
  "layout.density",
  "layout.margin",
  "layout.padRing",
  "color.palette",
  "color.hueShift",
  "color.iridescence",
] as const;

type ValueReader = (target: string) => unknown;

function readNumber(read: ValueReader, target: string, fallback: number): number {
  const value = read(target);
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export const waferDefaults = {
  density: 96,
  hueShift: 0,
  iridescence: 55,
  margin: 64,
  padRing: true,
  palette: "die" as WaferPaletteId,
  scale: 100,
  seed: 7,
};

export function readWaferParams(
  read: ValueReader,
  size: Readonly<{ height: number; width: number }>,
): WaferParams {
  const palette = read("color.palette");
  const padRing = read("layout.padRing");
  return {
    density: readNumber(read, "layout.density", waferDefaults.density),
    height: size.height,
    hueShift: readNumber(read, "color.hueShift", waferDefaults.hueShift),
    iridescence: readNumber(read, "color.iridescence", waferDefaults.iridescence),
    margin: readNumber(read, "layout.margin", waferDefaults.margin),
    padRing: typeof padRing === "boolean" ? padRing : waferDefaults.padRing,
    palette: isWaferPaletteId(palette) ? palette : waferDefaults.palette,
    scale: readNumber(read, "layout.scale", waferDefaults.scale),
    seed: Math.round(readNumber(read, "layout.seed", waferDefaults.seed)),
    width: size.width,
  };
}
