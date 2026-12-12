import { buildCircuitModel, isCircuitPaletteId, isCircuitStyleId } from "./circuit-model";
import { buildMatrixModel, isMatrixDirectionId, isMatrixPaletteId } from "./matrix-model";
import { buildSchemeModel, isSchemeCenterId, isSchemePatternId, isSchemePlacementId, isSchemeShowId } from "./scheme-model";
import { buildWaferModel, readWaferParams, type WaferModel } from "./wafer-model";

export type PatternMode = "wafer" | "circuit" | "matrix" | "test";

export const patternValueTargets = [
  "scene.mode",
  "layout.seed",
  "layout.scale",
  "layout.density",
  "layout.gap",
  "color.palette",
  "color.hueShift",
  "color.iridescence",
  "circuit.style",
  "circuit.palette",
  "circuit.traces",
  "circuit.copper",
  "circuit.grid",
  "matrix.palette",
  "matrix.direction",
  "matrix.steps",
  "matrix.opacity",
  "matrix.lines",
  "matrix.stepSize",
  "matrix.spacing",
  "matrix.offset",
  "matrix.size",
  "test.pattern",
  "test.placement",
  "test.show",
  "test.squareSize",
  "test.symmetric",
  "test.center",
  "test.centerSize",
  "test.seed",
  "test.detail",
  "test.irregularity",
  "test.thickness",
  "test.size",
  "test.centerColor",
  "test.insideColor",
  "test.outsideColor",
] as const;

export const schemeDefaults = {
  center: "square" as const,
  centerColor: "#FF0000",
  centerSize: 40,
  insideColor: "#000000",
  detail: 4,
  irregularity: 50,
  outsideColor: "#D9D9D9",
  pattern: "board" as const,
  placement: "top" as const,
  show: "all" as const,
  squareSize: 100,
  symmetric: false,
  seed: 9,
  size: 92,
  weight: 12,
};

export const matrixDefaults = {
  direction: "horizontal" as const,
  lines: 70,
  offset: 3,
  opacity: 85,
  palette: "blue" as const,
  size: 84,
  spacing: 2,
  stepSize: 80,
  steps: 5,
};

export const circuitDefaults = {
  copper: 40,
  grid: false,
  palette: "blueYellow" as const,
  style: "board" as const,
  traces: 60,
};

type ValueReader = (target: string) => unknown;

function readNumber(read: ValueReader, target: string, fallback: number): number {
  const value = read(target);
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function readColor(read: ValueReader, target: string, fallback: string): string {
  const value = read(target);
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

const cache = new Map<string, WaferModel>();

export function buildPatternModel(
  read: ValueReader,
  size: Readonly<{ height: number; width: number }>,
): WaferModel {
  const wafer = readWaferParams(read, size);
  const mode = read("scene.mode");
  if (mode === "test") {
    const pattern = read("test.pattern");
    const placement = read("test.placement");
    const show = read("test.show");
    const center = read("test.center");
    return buildSchemeModel({
      center: isSchemeCenterId(center) ? center : schemeDefaults.center,
      centerColor: readColor(read, "test.centerColor", schemeDefaults.centerColor),
      centerSize: readNumber(read, "test.centerSize", schemeDefaults.centerSize),
      height: size.height,
      insideColor: readColor(read, "test.insideColor", schemeDefaults.insideColor),
      detail: readNumber(read, "test.detail", schemeDefaults.detail),
      irregularity: readNumber(read, "test.irregularity", schemeDefaults.irregularity),
      outsideColor: readColor(read, "test.outsideColor", schemeDefaults.outsideColor),
      pattern: isSchemePatternId(pattern) ? pattern : schemeDefaults.pattern,
      placement: isSchemePlacementId(placement) ? placement : schemeDefaults.placement,
      seed: readNumber(read, "test.seed", schemeDefaults.seed),
      show: isSchemeShowId(show) ? show : schemeDefaults.show,
      squareSize: readNumber(read, "test.squareSize", schemeDefaults.squareSize),
      symmetric: read("test.symmetric") === true,
      size: readNumber(read, "test.size", schemeDefaults.size),
      weight: readNumber(read, "test.thickness", schemeDefaults.weight),
      width: size.width,
    });
  }
  if (mode === "matrix") {
    const palette = read("matrix.palette");
    const direction = read("matrix.direction");
    return buildMatrixModel({
      direction: isMatrixDirectionId(direction) ? direction : matrixDefaults.direction,
      height: size.height,
      lines: readNumber(read, "matrix.lines", matrixDefaults.lines),
      offset: readNumber(read, "matrix.offset", matrixDefaults.offset),
      opacity: readNumber(read, "matrix.opacity", matrixDefaults.opacity),
      palette: isMatrixPaletteId(palette) ? palette : matrixDefaults.palette,
      size: readNumber(read, "matrix.size", matrixDefaults.size),
      spacing: readNumber(read, "matrix.spacing", matrixDefaults.spacing),
      stepSize: readNumber(read, "matrix.stepSize", matrixDefaults.stepSize),
      steps: readNumber(read, "matrix.steps", matrixDefaults.steps),
      width: size.width,
    });
  }
  if (mode !== "circuit") return buildWaferModel(wafer);
  const palette = read("circuit.palette");
  const grid = read("circuit.grid");
  const style = read("circuit.style");
  const params = {
    copper: readNumber(read, "circuit.copper", circuitDefaults.copper),
    density: wafer.density,
    gap: wafer.gap,
    grid: typeof grid === "boolean" ? grid : circuitDefaults.grid,
    height: size.height,
    palette: isCircuitPaletteId(palette) ? palette : circuitDefaults.palette,
    scale: wafer.scale,
    seed: wafer.seed,
    style: isCircuitStyleId(style) ? style : circuitDefaults.style,
    traces: readNumber(read, "circuit.traces", circuitDefaults.traces),
    width: size.width,
  };
  const key = JSON.stringify(params);
  const cached = cache.get(key);
  if (cached) return cached;
  const model = buildCircuitModel(params);
  if (cache.size > 24) cache.clear();
  cache.set(key, model);
  return model;
}
