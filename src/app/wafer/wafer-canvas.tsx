import * as React from "react";

import { useToolcraftDispatch, useToolcraftSelector } from "@/toolcraft/runtime/react";

import { buildPatternModel, patternValueTargets } from "./pattern-model";
import styles from "./wafer-canvas.module.css";

export function WaferCanvas(): React.JSX.Element {
  // One primitive key keeps the selector stable and re-renders only on real input changes.
  const inputKey = useToolcraftSelector((state) =>
    JSON.stringify([
      state.canvas.size.width,
      state.canvas.size.height,
      ...patternValueTargets.map((target) => state.values[target] ?? null),
    ]),
  );
  // Matrix mode reads as ink on paper: switching into it sets a white canvas, leaving it restores black.
  const dispatch = useToolcraftDispatch();
  const mode = useToolcraftSelector((state) => state.values["scene.mode"]);
  const previousMode = React.useRef(mode);
  React.useEffect(() => {
    const previous = previousMode.current;
    previousMode.current = mode;
    if (previous === mode) return;
    if (mode !== "matrix" && previous !== "matrix") return;
    dispatch({
      history: "merge",
      label: "Canvas color",
      target: "appearance.background",
      type: "controls.setValue",
      value: mode === "matrix" ? "#FFFFFF" : "#000000",
    });
  }, [dispatch, mode]);
  const model = React.useMemo(() => {
    const [width, height, ...values] = JSON.parse(inputKey) as [number, number, ...unknown[]];
    const byTarget = new Map<string, unknown>(
      patternValueTargets.map((target, index) => [target, values[index]]),
    );
    return buildPatternModel((target) => byTarget.get(target), { height, width });
  }, [inputKey]);

  return (
    <svg
      className={styles.waferSvg}
      data-toolcraft-product-output=""
      data-wafer-element-count={model.elementCount}
      data-wafer-section-count={model.sections.length}
      preserveAspectRatio="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox={`0 0 ${model.width} ${model.height}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      {model.sections.map((section) => (
        <g data-wafer-section={section.id} key={section.id}>
          {section.shapes.map((shape, index) => (
            <path
              d={shape.d}
              fill={shape.fill ?? "none"}
              key={index}
              opacity={shape.opacity}
              stroke={shape.stroke ?? undefined}
              strokeWidth={shape.stroke ? shape.strokeWidth : undefined}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
