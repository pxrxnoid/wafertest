import { composeToolcraftApp, type ToolcraftPanelActionContext } from "@/toolcraft/runtime/react";

import { appSchema } from "./app-schema";
import { WaferCanvas } from "./wafer/wafer-canvas";
import { waferRasterRenderer, waferSceneRect, waferSvgRenderer } from "./wafer/wafer-output";

function handlePanelAction(context: ToolcraftPanelActionContext): void {
  if (context.action.value !== "randomize") return;
  const current = context.state.values["layout.seed"];
  let next = 1 + Math.floor(Math.random() * 999);
  if (next === current) next = (next % 999) + 1;
  context.dispatch({
    history: "record",
    label: "Randomize seed",
    target: "layout.seed",
    type: "controls.setValue",
    value: next,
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
