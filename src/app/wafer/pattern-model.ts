import { buildCircuitModel, isCircuitPaletteId, isCircuitStyleId } from "./circuit-model";
import { buildMatrixModel, isMatrixDirectionId, isMatrixPaletteId } from "./matrix-model";
import { buildWaferModel, readWaferParams, type WaferModel } from "./wafer-model";

export type PatternMode = "wafer" | "circuit" | "matrix";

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
] as const;

export const matrixDefaults = {
  direction: "horizontal" as const,
  lines: 70,
  opacity: 70,
  palette: "blue" as const,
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

const cache = new Map<string, WaferModel>();

export function buildPatternModel(
  read: ValueReader,
  size: Readonly<{ height: number; width: number }>,
): WaferModel {
  const wafer = readWaferParams(read, size);
  const mode = read("scene.mode");
  if (mode === "matrix") {
    const palette = read("matrix.palette");
    const direction = read("matrix.direction");
    return buildMatrixModel({
      density: wafer.density,
      direction: isMatrixDirectionId(direction) ? direction : matrixDefaults.direction,
      gap: wafer.gap,
      height: size.height,
      lines: readNumber(read, "matrix.lines", matrixDefaults.lines),
      opacity: readNumber(read, "matrix.opacity", matrixDefaults.opacity),
      palette: isMatrixPaletteId(palette) ? palette : matrixDefaults.palette,
      scale: wafer.scale,
      seed: wafer.seed,
      steps: Math.round(readNumber(read, "matrix.steps", matrixDefaults.steps)),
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
