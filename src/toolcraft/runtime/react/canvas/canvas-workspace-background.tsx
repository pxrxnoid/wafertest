"use client";

// Local wafer patch: the workspace around the artboard is always pure black, without dots.
export function CanvasWorkspaceBackground(): React.JSX.Element | null {
  return (
    <div
      aria-hidden="true"
      style={{ background: "#000000", inset: 0, pointerEvents: "none", position: "absolute" }}
    />
  );
}
