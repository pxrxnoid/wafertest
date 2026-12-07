"use client";

import * as React from "react";
import { PanelSurface, ToggleGroup, ToggleGroupItem } from "@/toolcraft/ui";

import type { ToolcraftState } from "../../state/types";
import { useToolcraftDispatch, useToolcraftSelector, useToolcraftValue } from "./use-toolcraft";

type TopOption = Readonly<{ label: string; value: string }>;
type TopControl = Readonly<{ label: string; options: readonly TopOption[]; target: string }>;

const selectTopSection = (state: ToolcraftState) =>
  state.schema.panels.controls?.sections.find((item) => item.id === "canvas-top");

const toTopControls = (section: ReturnType<typeof selectTopSection>): readonly TopControl[] => {
  if (!section) return EMPTY;
  return Object.values(section.controls).flatMap((control) =>
    control.type === "segmented" && control.target
      ? [{
          label: typeof control.label === "string" ? control.label : control.target,
          options: (control.options ?? []).map((option) =>
            typeof option === "string" ? { label: option, value: option } : { label: option.label, value: String(option.value) },
          ),
          target: control.target,
        }]
      : [],
  );
};
const EMPTY: readonly TopControl[] = [];

function TopSegmented({ control }: { control: TopControl }): React.JSX.Element {
  const dispatch = useToolcraftDispatch();
  const value = useToolcraftValue(control.target);
  return (
    <ToggleGroup
      aria-label={control.label}
      onValueChange={(next) => {
        const [selected] = next;
        if (selected && selected !== value) {
          dispatch({ history: "record", label: control.label, target: control.target, type: "controls.setValue", value: selected });
        }
      }}
      size="default"
      value={typeof value === "string" ? [value] : []}
      variant="outline"
    >
      {control.options.map((option) => (
        <ToggleGroupItem aria-label={option.label} className="min-w-[88px]" key={option.value} value={option.value}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Local wafer patch: segmented controls of the "canvas-top" section float above the canvas. */
export function CanvasTopBar(): React.JSX.Element | null {
  const section = useToolcraftSelector(selectTopSection);
  const controls = React.useMemo(() => toTopControls(section), [section]);
  if (controls.length === 0) return null;
  return (
    <div className="pointer-events-none absolute top-2.5 left-1/2 z-[60] -translate-x-1/2">
      <PanelSurface className="pointer-events-auto flex items-center gap-1.5 rounded-lg p-1">
        {controls.map((control) => (
          <TopSegmented control={control} key={control.target} />
        ))}
      </PanelSurface>
    </div>
  );
}
