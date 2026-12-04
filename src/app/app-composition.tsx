import { composeToolcraftApp } from "@/toolcraft/runtime/react";

import { appSchema } from "./app-schema";
import { WaferCanvas } from "./wafer/wafer-canvas";
import { waferRasterRenderer, waferSceneRect, waferSvgRenderer } from "./wafer/wafer-output";

export const appComposition = composeToolcraftApp(appSchema, {
  scene: {
    canvasContent: <WaferCanvas />,
    rasterFrameRenderer: waferRasterRenderer,
    renderDefaultCanvasMedia: false,
    sceneBoundsProvider: ({ state }) => [waferSceneRect(state)],
    vectorFrameRenderer: waferSvgRenderer,
  },
});
