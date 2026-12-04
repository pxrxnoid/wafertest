import * as React from "react";

import { useToolcraftSelector } from "@/toolcraft/runtime/react";

import styles from "./wafer-canvas.module.css";
import { buildWaferModel, readWaferParams, waferValueTargets } from "./wafer-model";

export function WaferCanvas(): React.JSX.Element {
  // One primitive key keeps the selector stable and re-renders only on real input changes.
  const inputKey = useToolcraftSelector((state) =>
    JSON.stringify([
      state.canvas.size.width,
      state.canvas.size.height,
      ...waferValueTargets.map((target) => state.values[target] ?? null),
    ]),
  );
  const model = React.useMemo(() => {
    const [width, height, ...values] = JSON.parse(inputKey) as [number, number, ...unknown[]];
    const byTarget = new Map<string, unknown>(
      waferValueTargets.map((target, index) => [target, values[index]]),
    );
    return buildWaferModel(readWaferParams((target) => byTarget.get(target), { height, width }));
  }, [inputKey]);

  return (
    <svg
      className={styles.waferSvg}
      data-toolcraft-product-output=""
      data-wafer-element-count={model.elementCount}
      data-wafer-section-count={model.sections.length}
      preserveAspectRatio="none"
      viewBox={`0 0 ${model.width} ${model.height}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      {model.sections.map((section) => (
        <g data-wafer-section={section.id} key={section.id}>
          {section.shapes.map((shape, index) =>
            shape.kind === "rect" ? (
              <rect
                fill={shape.fill}
                fillOpacity={shape.opacity}
                height={shape.h}
                key={index}
                width={shape.w}
                x={shape.x}
                y={shape.y}
              />
            ) : (
              <path d={shape.d} fill={shape.fill} fillOpacity={shape.opacity} key={index} />
            ),
          )}
        </g>
      ))}
    </svg>
  );
}
