import {
  defineToolcraft,
  imageExportModule,
  svgExportModule,
} from "@/toolcraft/runtime";

import appDefaults from "./app-defaults.json" with { type: "json" };
import { appIdentity } from "./app-identity";
import { circuitPaletteOptions } from "./wafer/circuit-model";
import { circuitDefaults } from "./wafer/pattern-model";
import { waferDefaults } from "./wafer/wafer-model";
import { waferPaletteOptions } from "./wafer/wafer-palettes";

const always = { mode: "always" } as const;
const waferOnly = {
  all: [{ equals: "wafer", target: "scene.mode" }],
  mode: "conditional",
} as const;
const circuitOnly = {
  all: [{ equals: "circuit", target: "scene.mode" }],
  mode: "conditional",
} as const;

const liveOutput = {
  performanceReason:
    "The control regenerates the batched SVG wafer pattern shown on the canvas.",
  performanceRole: "responsiveness" as const,
};

export const appSchema = defineToolcraft({
  defaults: appDefaults,
  base: {
    canvas: {
      enabled: true,
      size: { height: 1080, unit: "px", width: 1920 },
      sizing: { mode: "editable-output" },
      upload: false,
    },
    identity: appIdentity,
    panels: {
      controls: {
        sections: [
          {
            controls: {
              includeBackground: {
                ...liveOutput,
                applicability: always,
                defaultValue: true,
                label: "Background",
                target: "export.includeBackground",
                type: "switch",
              },
              backgroundColor: {
                ...liveOutput,
                applicability: always,
                defaultValue: "#000000",
                label: "Background color",
                target: "appearance.background",
                type: "color",
              },
            },
            id: "background",
            title: "Background",
          },
          {
            controls: {
              mode: {
                ...liveOutput,
                applicability: always,
                defaultValue: "wafer",
                keyframeable: false,
                label: "Mode",
                options: [
                  { label: "Wafer", value: "wafer" },
                  { label: "Circuit", value: "circuit" },
                ],
                orderRole: "mode",
                target: "scene.mode",
                type: "segmented",
              },
            },
            id: "pattern",
            title: "Pattern",
          },
          {
            controls: {
              seed: {
                ...liveOutput,
                applicability: always,
                defaultValue: waferDefaults.seed,
                description:
                  "Picks a different deterministic arrangement of sections and components.",
                label: "Seed",
                max: 999,
                min: 1,
                orderRole: "primary",
                sliderValueKind: "discrete",
                step: 1,
                target: "layout.seed",
                type: "slider",
              },
              randomize: {
                ...liveOutput,
                actions: [{ icon: "shuffle", label: "Randomize", value: "randomize" }],
                applicability: always,
                description: "Picks a new random seed for the current mode.",
                label: "Generate",
                orderRole: "action",
                target: "layout.randomize",
                type: "actions",
              },
              scale: {
                applicability: always,
                defaultValue: waferDefaults.scale,
                description:
                  "Low values pack many small sections and fine cells; high values zoom in to fewer, larger blocks that still re-layout to the canvas.",
                label: "Scale",
                max: 1000,
                min: 10,
                orderRole: "spatial",
                performanceReason:
                  "Smaller scales subdivide the canvas into more sections and many more cells, increasing generated geometry.",
                performanceRole: "workload",
                sliderValueKind: "continuous",
                step: 1,
                target: "layout.scale",
                type: "slider",
              },
              density: {
                ...liveOutput,
                applicability: always,
                defaultValue: waferDefaults.density,
                description:
                  "Share of cells that stay visible inside every section; 100% shows every cell.",
                label: "Density",
                max: 100,
                min: 0,
                orderRole: "strength",
                sliderValueKind: "continuous",
                step: 1,
                target: "layout.density",
                type: "slider",
                unit: "%",
              },
              gap: {
                ...liveOutput,
                applicability: always,
                defaultValue: waferDefaults.gap,
                description:
                  "Space between sections, also used as the exact border on every edge of the canvas.",
                label: "Gap",
                max: 160,
                min: 0,
                orderRole: "spatial",
                sliderValueKind: "continuous",
                step: 1,
                target: "layout.gap",
                type: "slider",
                unit: "px",
              },
            },
            id: "layout",
            title: "Layout",
          },
          {
            controls: {
              palette: {
                ...liveOutput,
                applicability: waferOnly,
                defaultValue: waferDefaults.palette,
                label: "Palette",
                options: waferPaletteOptions.map((option) => ({ ...option })),
                orderRole: "mode",
                target: "color.palette",
                type: "select",
              },
              hueShift: {
                ...liveOutput,
                applicability: waferOnly,
                defaultValue: waferDefaults.hueShift,
                description: "Rotates every palette color around the hue wheel.",
                label: "Hue shift",
                max: 360,
                min: 0,
                orderRole: "strength",
                sliderValueKind: "continuous",
                step: 1,
                target: "color.hueShift",
                type: "slider",
                unit: "°",
              },
              iridescence: {
                ...liveOutput,
                applicability: waferOnly,
                defaultValue: waferDefaults.iridescence,
                description:
                  "Strength of the diagonal rainbow banding that sweeps across sections, like light on a wafer.",
                label: "Iridescence",
                max: 100,
                min: 0,
                orderRole: "strength",
                sliderValueKind: "continuous",
                step: 1,
                target: "color.iridescence",
                type: "slider",
                unit: "%",
              },
            },
            id: "holo-color",
            title: "Holo Color",
          },
          {
            controls: {
              circuitPalette: {
                ...liveOutput,
                applicability: circuitOnly,
                defaultValue: circuitDefaults.palette,
                label: "Palette",
                options: circuitPaletteOptions.map((option) => ({ ...option })),
                orderRole: "mode",
                target: "circuit.palette",
                type: "select",
              },
              traces: {
                ...liveOutput,
                applicability: circuitOnly,
                defaultValue: circuitDefaults.traces,
                description: "How many routed traces and buses connect the components.",
                label: "Traces",
                max: 100,
                min: 0,
                orderRole: "strength",
                sliderValueKind: "continuous",
                step: 1,
                target: "circuit.traces",
                type: "slider",
                unit: "%",
              },
              copper: {
                ...liveOutput,
                applicability: circuitOnly,
                defaultValue: circuitDefaults.copper,
                description: "Amount of filled copper-pour areas behind components.",
                label: "Copper",
                max: 100,
                min: 0,
                orderRole: "strength",
                sliderValueKind: "continuous",
                step: 1,
                target: "circuit.copper",
                type: "slider",
                unit: "%",
              },
              grid: {
                ...liveOutput,
                applicability: circuitOnly,
                defaultValue: circuitDefaults.grid,
                description: "Shows the dot and cross grid behind the board.",
                label: "Grid",
                orderRole: "mode",
                target: "circuit.grid",
                type: "switch",
              },
            },
            id: "circuit",
            title: "Circuit Board",
          },
        ],
        title: "Wafer",
      },
    },
    toolbar: {
      history: true,
      radar: true,
      theme: true,
      zoom: true,
    },
  },
  modules: [imageExportModule(), svgExportModule()],
});
