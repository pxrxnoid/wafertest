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
  gap: number;
  height: number;
  hueShift: number;
  iridescence: number;
  palette: WaferPaletteId;
  scale: number;
  seed: number;
  width: number;
}>;

/** One batched draw: a multi-part path with one fill and/or stroke style. */
export type WaferShape = Readonly<{
  d: string;
  fill: string | null;
  opacity: number;
  stroke: string | null;
  strokeWidth: number;
}>;

export type WaferSection = Readonly<{ elementCount: number; id: string; shapes: readonly WaferShape[] }>;

export type WaferModel = Readonly<{
  elementCount: number;
  height: number;
  sections: readonly WaferSection[];
  width: number;
}>;

const GOLDEN = 0.6180339887;
const MIN_SECTION_UNITS = 7;
const MAX_DEPTH = 16;
const MAX_SECTIONS = 900;

type Rect = { h: number; w: number; x: number; y: number };

export function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash01(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function fract(value: number): number {
  return value - Math.floor(value);
}

export function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function waferUnitSize(scale: number): number {
  return 2.4 + scale * 0.034;
}

type Leaf = { key: string; rect: Rect };

/**
 * Recursive golden-ratio subdivision in pixels. Every split leaves exactly `gap`
 * between siblings. Equal repeated splits share one content key so repeated
 * banks render identically.
 */
function subdivide(
  rect: Rect,
  depth: number,
  key: string,
  seed: number,
  unit: number,
  gap: number,
  leaves: Leaf[],
): void {
  const random = createRandom(hashString(`${seed}:${key}`));
  const minSize = MIN_SECTION_UNITS * unit;
  const canSplitW = rect.w >= minSize * 2 + gap;
  const canSplitH = rect.h >= minSize * 2 + gap;
  // Sections stop near a target size in cell units: a small unit (low Scale)
  // yields many sections, a large unit yields few.
  const target = (16 + random() * 34) * unit;
  const smallEnough = rect.w <= target && rect.h <= target * 1.3;
  const earlyStop = depth >= 3 && rect.w * rect.h < target * target * 2.5 && random() < 0.18;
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

  const preferWidth = rect.w >= rect.h;
  let alongWidth = random() < 0.82 ? preferWidth : !preferWidth;
  if (alongWidth && !canSplitW) alongWidth = false;
  if (!alongWidth && !canSplitH) alongWidth = true;

  const length = alongWidth ? rect.w : rect.h;
  const mode = random();
  const parts: { key: string; offset: number; size: number }[] = [];

  if (mode < 0.24) {
    const maxCount = Math.floor((length + gap) / (minSize + gap));
    const count = Math.min(maxCount, 2 + Math.floor(random() * 3));
    if (count >= 2) {
      const size = (length - gap * (count - 1)) / count;
      const sharedKey = `${key}r${count}`;
      for (let index = 0; index < count; index += 1) {
        parts.push({ key: sharedKey, offset: index * (size + gap), size });
      }
    }
  }

  if (parts.length === 0) {
    const ratio =
      mode < 0.82 ? (random() < 0.5 ? GOLDEN : 1 - GOLDEN) : random() < 0.5 ? 0.5 : GOLDEN * GOLDEN;
    const available = length - gap;
    const first = Math.max(minSize, Math.min(available - minSize, Math.round(available * ratio)));
    const second = available - first;
    if (first < minSize || second < minSize) {
      leaves.push({ key, rect });
      return;
    }
    parts.push({ key: `${key}a`, offset: 0, size: first });
    parts.push({ key: `${key}b`, offset: first + gap, size: second });
  }

  for (const part of parts) {
    const child: Rect = alongWidth
      ? { h: rect.h, w: part.size, x: rect.x + part.offset, y: rect.y }
      : { h: part.size, w: rect.w, x: rect.x, y: rect.y + part.offset };
    subdivide(child, depth + 1, part.key, seed, unit, gap, leaves);
  }
}

type LeafKind = "cells" | "array" | "bars" | "logic" | "solid" | "rings";

function chooseKind(random: () => number, rect: Rect, unit: number): LeafKind {
  const area = (rect.w / unit) * (rect.h / unit);
  const roll = random();
  if (area > 900 && roll < 0.3) return "array";
  if (roll < 0.42) return "cells";
  if (roll < 0.58) return "bars";
  if (roll < 0.76) return "logic";
  if (roll < 0.9) return "solid";
  return "rings";
}

/**
 * Fits repeated items into `length` so the first starts at 0 and the last ends
 * exactly at `length` (no stray padding inside a section).
 */
function fitGrid(length: number, pitch: number, fill: number) {
  const count = Math.max(1, Math.floor(length / pitch));
  if (count === 1) return { count, size: length, step: 0 };
  const spacing = pitch * (1 - fill);
  const size = (length - spacing * (count - 1)) / count;
  return { count, size, step: size + spacing };
}

class ShapeBatch {
  private readonly buckets = new Map<number, string[]>();
  count = 0;

  add(bucket: number, x: number, y: number, w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    let list = this.buckets.get(bucket);
    if (!list) {
      list = [];
      this.buckets.set(bucket, list);
    }
    list.push(`M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}z`);
    this.count += 1;
  }

  flush(ramp: WaferRamp, lightness: number, shapes: WaferShape[]): void {
    const keys = [...this.buckets.keys()].sort((a, b) => a - b);
    for (const bucket of keys) {
      shapes.push({
        d: this.buckets.get(bucket)!.join(""),
        fill: waferRampColor(ramp, bucket, lightness),
        opacity: 1,
        stroke: null,
        strokeWidth: 0,
      });
    }
  }
}

type ColorField = Readonly<{ angleCos: number; angleSin: number; iridescence: number; wavelength: number }>;

function colorBucket(field: ColorField, phase: number, x: number, y: number, jitter: number): number {
  const band = ((x * field.angleCos + y * field.angleSin) / field.wavelength) * field.iridescence;
  return Math.floor(fract(phase + band + jitter * 0.04) * WAFER_COLOR_BUCKETS);
}

function emitLeaf(
  leaf: Leaf,
  index: number,
  unit: number,
  params: WaferParams,
  ramp: WaferRamp,
  field: ColorField,
): WaferSection {
  const random = createRandom(hashString(`${params.seed}:leaf:${leaf.key}`));
  const keyHash = hashString(leaf.key);
  const kind = chooseKind(random, leaf.rect, unit);
  const phase = random();
  const lightness = 0.82 + random() * 0.3;
  const density = params.density / 100;
  const batch = new ShapeBatch();
  const { h: ih, w: iw, x: ix, y: iy } = leaf.rect;

  let element = 0;
  const place = (x: number, y: number, w: number, h: number) => {
    element += 1;
    const visibility = hash01(keyHash, element);
    if (visibility >= density) return;
    batch.add(colorBucket(field, phase, x + w / 2, y + h / 2, visibility), x, y, w, h);
  };

  if (kind === "cells") {
    const pitchUnits = [1, 1, 1, 2, 3][Math.floor(random() * 5)]!;
    const aspectRoll = random();
    const pitchX = pitchUnits * unit * (aspectRoll > 0.82 ? 2 : 1);
    const pitchY = pitchUnits * unit * (aspectRoll > 0.65 && aspectRoll <= 0.82 ? 2 : 1);
    const fill = 0.62 + random() * 0.22;
    const gx = fitGrid(iw, pitchX, fill);
    const gy = fitGrid(ih, pitchY, fill);
    for (let row = 0; row < gy.count; row += 1) {
      for (let col = 0; col < gx.count; col += 1) {
        place(ix + col * gx.step, iy + row * gy.step, gx.size, gy.size);
      }
    }
  } else if (kind === "array") {
    const ratio = iw / Math.max(1, ih);
    const banksX = Math.max(1, Math.min(4, Math.round(ratio * (1 + Math.floor(random() * 2)))));
    const banksY = Math.max(1, Math.min(4, Math.round((1 / ratio) * (1 + Math.floor(random() * 2)))));
    const bankGap = unit;
    const bankW = (iw - bankGap * (banksX - 1)) / banksX;
    const bankH = (ih - bankGap * (banksY - 1)) / banksY;
    const gx = fitGrid(bankW, unit * (random() < 0.5 ? 0.5 : 1), 0.78);
    const gy = fitGrid(bankH, unit * 0.5, 0.7);
    for (let by = 0; by < banksY; by += 1) {
      for (let bx = 0; bx < banksX; bx += 1) {
        const ox = ix + bx * (bankW + bankGap);
        const oy = iy + by * (bankH + bankGap);
        for (let row = 0; row < gy.count; row += 1) {
          for (let col = 0; col < gx.count; col += 1) {
            place(ox + col * gx.step, oy + row * gy.step, gx.size, gy.size);
          }
        }
      }
    }
  } else if (kind === "bars") {
    const vertical = random() < 0.5;
    const across = fitGrid(vertical ? iw : ih, unit * (random() < 0.5 ? 0.5 : 1), 0.6);
    const along = fitGrid(vertical ? ih : iw, unit * (2 + Math.floor(random() * 6)), 0.9);
    for (let bar = 0; bar < across.count; bar += 1) {
      for (let seg = 0; seg < along.count; seg += 1) {
        const a = bar * across.step;
        const b = seg * along.step;
        if (vertical) place(ix + a, iy + b, across.size, along.size);
        else place(ix + b, iy + a, along.size, across.size);
      }
    }
  } else if (kind === "logic") {
    const rows = fitGrid(ih, unit * (random() < 0.5 ? 1 : 1.5), 0.78);
    const spacing = unit * 0.2;
    for (let row = 0; row < rows.count; row += 1) {
      const rowRandom = createRandom(hashString(`${leaf.key}:row:${row % 7}`) ^ params.seed);
      let x = 0;
      while (x < iw - 0.01) {
        let w = unit * (0.5 + Math.floor(rowRandom() * 6) * 0.5);
        if (iw - x - w < unit * 0.6) w = iw - x;
        const drawW = x + w >= iw - 0.01 ? w : w - spacing;
        place(ix + x, iy + row * rows.step, drawW, rows.size);
        x += w;
      }
    }
  } else if (kind === "solid") {
    const rows = fitGrid(ih, unit * 0.5, 0.82);
    const chunks = fitGrid(iw, unit * (4 + Math.floor(random() * 8)), 0.96);
    for (let row = 0; row < rows.count; row += 1) {
      for (let c = 0; c < chunks.count; c += 1) {
        place(ix + c * chunks.step, iy + row * rows.step, chunks.size, rows.size);
      }
    }
  } else {
    // Concentric rectangular frames made of short segments.
    const step = unit * 1.5;
    const frames = Math.max(1, Math.floor(Math.min(iw, ih) / 2 / step));
    const t = unit * 0.6;
    for (let frame = 0; frame < frames; frame += 1) {
      const fx = ix + frame * step;
      const fy = iy + frame * step;
      const fw = iw - frame * step * 2;
      const fh = ih - frame * step * 2;
      const horizontal = fitGrid(fw, unit * 3, 0.87);
      for (let s = 0; s < horizontal.count; s += 1) {
        place(fx + s * horizontal.step, fy, horizontal.size, t);
        place(fx + s * horizontal.step, fy + fh - t, horizontal.size, t);
      }
      const vertical = fitGrid(fh - t * 2 - unit * 0.4, unit * 3, 0.87);
      for (let s = 0; s < vertical.count; s += 1) {
        const y = fy + t + unit * 0.2 + s * vertical.step;
        place(fx, y, t, vertical.size);
        place(fx + fw - t, y, t, vertical.size);
      }
    }
  }

  const shapes: WaferShape[] = [];
  batch.flush(ramp, lightness, shapes);
  return { elementCount: batch.count, id: `section-${index}`, shapes };
}

const modelCache = new Map<string, WaferModel>();

export function buildWaferModel(params: WaferParams): WaferModel {
  const cacheKey = JSON.stringify(params);
  const cached = modelCache.get(cacheKey);
  if (cached) return cached;

  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const unit = waferUnitSize(params.scale);
  const gap = Math.max(0, Math.min(params.gap, Math.min(width, height) / 4));
  const ramp = buildWaferRamp(params.palette, params.hueShift);
  const angle = (0.3 + (params.seed % 7) * 0.21) * Math.PI;
  const field: ColorField = {
    angleCos: Math.cos(angle),
    angleSin: Math.sin(angle),
    iridescence: (params.iridescence / 100) * 2.2,
    wavelength: Math.max(width, height),
  };

  // The outer edge uses exactly the same gap as between sections.
  const content: Rect = { h: height - gap * 2, w: width - gap * 2, x: gap, y: gap };
  const sections: WaferSection[] = [];
  if (content.w > unit && content.h > unit) {
    const leaves: Leaf[] = [];
    subdivide(content, 0, "r", params.seed, unit, gap, leaves);
    leaves.forEach((leaf, index) => {
      sections.push(emitLeaf(leaf, index, unit, params, ramp, field));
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
  "layout.gap",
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
  gap: 24,
  hueShift: 0,
  iridescence: 55,
  palette: "die" as WaferPaletteId,
  scale: 100,
  seed: 7,
};

export function readWaferParams(
  read: ValueReader,
  size: Readonly<{ height: number; width: number }>,
): WaferParams {
  const palette = read("color.palette");
  return {
    density: readNumber(read, "layout.density", waferDefaults.density),
    gap: readNumber(read, "layout.gap", waferDefaults.gap),
    height: size.height,
    hueShift: readNumber(read, "color.hueShift", waferDefaults.hueShift),
    iridescence: readNumber(read, "color.iridescence", waferDefaults.iridescence),
    palette: isWaferPaletteId(palette) ? palette : waferDefaults.palette,
    scale: readNumber(read, "layout.scale", waferDefaults.scale),
    seed: Math.round(readNumber(read, "layout.seed", waferDefaults.seed)),
    width: size.width,
  };
}
