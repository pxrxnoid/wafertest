import { composeToolcraftApp, type ToolcraftPanelActionContext } from "@/toolcraft/runtime/react";

import { appSchema } from "./app-schema";
import { circuitPaletteOptions, circuitStyleOptions } from "./wafer/circuit-model";
import { matrixDirectionOptions, matrixPaletteOptions } from "./wafer/matrix-model";
import { schemePlacementOptions } from "./wafer/scheme-model";
import { WaferCanvas } from "./wafer/wafer-canvas";
import { waferRasterRenderer, waferSceneRect, waferSvgRenderer } from "./wafer/wafer-output";
import { waferPaletteOptions } from "./wafer/wafer-palettes";

function between(min: number, max: number): number {
  return Math.round(min + Math.random() * (max - min));
}

function pick<T>(items: readonly { value: T }[]): T {
  return items[Math.floor(Math.random() * items.length)]!.value;
}

/** Randomize every product setting except mode, shape and the grid/outline switch. */
function randomValues(): Record<string, unknown> {
  return {
    "circuit.copper": between(0, 90),
    "circuit.palette": pick(circuitPaletteOptions),
    "circuit.style": pick(circuitStyleOptions),
    "circuit.traces": between(30, 100),
    "color.hueShift": Math.random() < 0.5 ? 0 : between(0, 360),
    "color.iridescence": between(20, 100),
    "color.palette": pick(waferPaletteOptions),
    "layout.density": between(70, 100),
    "matrix.direction": pick(matrixDirectionOptions),
    "matrix.lines": between(20, 100),
    "matrix.opacity": between(40, 90),
    "matrix.palette": pick(matrixPaletteOptions),
    "matrix.offset": between(1, 10),
    "matrix.size": between(60, 95),
    "matrix.spacing": between(2, 5),
    "matrix.stepSize": between(20, 80),
    "matrix.steps": between(3, 8),
    "test.centerSize": between(28, 50),
    "test.detail": between(2, 6),
    "test.irregularity": between(25, 80),
    "test.placement": pick(schemePlacementOptions),
    "test.seed": between(1, 999),
    "test.squareSize": between(80, 125),
    "test.thickness": between(10, 14),
    "layout.gap": between(0, 64),
    "layout.scale": between(30, 400),
    "layout.seed": between(1, 999),
  };
}

function handlePanelAction(context: ToolcraftPanelActionContext): void {
  if (context.action.value !== "randomize") return;
  const historyGroup = `randomize-${Date.now()}`;
  Object.entries(randomValues()).forEach(([target, value], index) => {
    context.dispatch({
      history: index === 0 ? "record" : "merge",
      historyGroup,
      label: "Randomize",
      target,
      type: "controls.setValue",
      value,
    });
  });
}

export const appComposition = composeToolcraftApp(appSchema, {
  actions: { onPanelAction: handlePanelAction },
  scene: {
    canvasContent: <WaferCanvas />,
    rasterFrameRenderer: waferRasterRenderer,
    renderDefaultCanvasMedia: false,
    sceneBoundsProvider: ({ state }) => [waferSceneRect(state)],
    vectorFrameRenderer: waferSvgRenderer,
  },
});
