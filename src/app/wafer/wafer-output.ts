import type {
  ToolcraftProductExportRenderer,
  ToolcraftProductSvgExportRenderer,
} from "@/toolcraft/runtime";

import { buildWaferModel, readWaferParams, type WaferModel } from "./wafer-model";

type ReadonlyStateLike = Readonly<{
  canvas: Readonly<{ size: Readonly<{ height: number; width: number }> }>;
  values: Readonly<Record<string, unknown>>;
}>;

export function buildWaferModelFromState(state: ReadonlyStateLike): WaferModel {
  return buildWaferModel(
    readWaferParams((target) => state.values[target], state.canvas.size),
  );
}

/** Product geometry spans exactly the saved artboard: margins are part of the design. */
export function waferSceneRect(state: ReadonlyStateLike) {
  const { height, width } = state.canvas.size;
  return { height, width, x: -width / 2, y: -height / 2 };
}

const SVG_NS = "http://www.w3.org/2000/svg";

export const waferRasterRenderer: ToolcraftProductExportRenderer = {
  baseFileName: "wafer",
  renderFrame: ({ context, frame, signal, state }) => {
    signal.throwIfAborted();
    const model = buildWaferModelFromState(state);
    context.save();
    context.translate(frame.x, frame.y);
    context.scale(frame.width / model.width, frame.height / model.height);
    for (const section of model.sections) {
      for (const shape of section.shapes) {
        context.globalAlpha = shape.opacity;
        context.fillStyle = shape.fill;
        if (shape.kind === "rect") {
          context.fillRect(shape.x, shape.y, shape.w, shape.h);
        } else {
          context.fill(new Path2D(shape.d));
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
    const model = buildWaferModelFromState(state);
    const doc = container.ownerDocument;
    const root = doc.createElementNS(SVG_NS, "g");
    root.setAttribute("data-wafer-pattern", "true");
    root.setAttribute(
      "transform",
      `translate(${frame.x} ${frame.y}) scale(${frame.width / model.width} ${frame.height / model.height})`,
    );
    for (const section of model.sections) {
      const group = doc.createElementNS(SVG_NS, "g");
      group.setAttribute("id", section.id);
      for (const shape of section.shapes) {
        const node =
          shape.kind === "rect"
            ? doc.createElementNS(SVG_NS, "rect")
            : doc.createElementNS(SVG_NS, "path");
        if (shape.kind === "rect") {
          node.setAttribute("x", String(shape.x));
          node.setAttribute("y", String(shape.y));
          node.setAttribute("width", String(shape.w));
          node.setAttribute("height", String(shape.h));
        } else {
          node.setAttribute("d", shape.d);
        }
        node.setAttribute("fill", shape.fill);
        if (shape.opacity < 1) node.setAttribute("fill-opacity", String(shape.opacity));
        group.append(node);
      }
      root.append(group);
    }
    container.append(root);
  },
};
