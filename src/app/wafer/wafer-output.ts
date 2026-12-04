import type {
  ToolcraftProductExportRenderer,
  ToolcraftProductSvgExportRenderer,
} from "@/toolcraft/runtime";

import { buildPatternModel } from "./pattern-model";
import type { WaferModel } from "./wafer-model";

type ReadonlyStateLike = Readonly<{
  canvas: Readonly<{ size: Readonly<{ height: number; width: number }> }>;
  values: Readonly<Record<string, unknown>>;
}>;

export function buildModelFromState(state: ReadonlyStateLike): WaferModel {
  return buildPatternModel((target) => state.values[target], state.canvas.size);
}

/** Product geometry spans exactly the saved artboard. */
export function waferSceneRect(state: ReadonlyStateLike) {
  const { height, width } = state.canvas.size;
  return { height, width, x: -width / 2, y: -height / 2 };
}

const SVG_NS = "http://www.w3.org/2000/svg";

export const waferRasterRenderer: ToolcraftProductExportRenderer = {
  baseFileName: "wafer",
  renderFrame: ({ context, frame, signal, state }) => {
    signal.throwIfAborted();
    const model = buildModelFromState(state);
    context.save();
    context.translate(frame.x, frame.y);
    context.scale(frame.width / model.width, frame.height / model.height);
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const section of model.sections) {
      for (const shape of section.shapes) {
        const path = new Path2D(shape.d);
        context.globalAlpha = shape.opacity;
        if (shape.fill) {
          context.fillStyle = shape.fill;
          context.fill(path);
        }
        if (shape.stroke) {
          context.strokeStyle = shape.stroke;
          context.lineWidth = shape.strokeWidth;
          context.stroke(path);
        }
      }
    }
    context.restore();
  },
};

export const waferSvgRenderer: ToolcraftProductSvgExportRenderer = {
  baseFileName: "wafer",
  renderFrame: ({ container, frame, signal, state }) => {
    signal.throwIfAborted();
    const model = buildModelFromState(state);
    const doc = container.ownerDocument;
    const root = doc.createElementNS(SVG_NS, "g");
    root.setAttribute(
      "transform",
      `translate(${frame.x} ${frame.y}) scale(${frame.width / model.width} ${frame.height / model.height})`,
    );
    root.setAttribute("stroke-linecap", "round");
    root.setAttribute("stroke-linejoin", "round");
    for (const section of model.sections) {
      const group = doc.createElementNS(SVG_NS, "g");
      group.setAttribute("id", section.id);
      for (const shape of section.shapes) {
        const node = doc.createElementNS(SVG_NS, "path");
        node.setAttribute("d", shape.d);
        node.setAttribute("fill", shape.fill ?? "none");
        if (shape.stroke) {
          node.setAttribute("stroke", shape.stroke);
          node.setAttribute("stroke-width", String(shape.strokeWidth));
        }
        if (shape.opacity < 1) node.setAttribute("opacity", String(shape.opacity));
        group.append(node);
      }
      root.append(group);
    }
    container.append(root);
  },
};
