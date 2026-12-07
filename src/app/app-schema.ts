import {
  defineToolcraft,
  imageExportModule,
  svgExportModule,
} from "@/toolcraft/runtime";

import appDefaults from "./app-defaults.json" with { type: "json" };
import { appIdentity } from "./app-identity";
import { circuitPaletteOptions, circuitPaletteSwatch, circuitStyleOptions } from "./wafer/circuit-model";
import { paletteSwatchSrc } from "./wafer/swatches";
import { circuitDefaults } from "./wafer/pattern-model";
import { waferDefaults } from "./wafer/wafer-model";
import { waferPaletteOptions, waferPaletteSwatch } from "./wafer/wafer-palettes";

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
            id: "canvas-top",
            title: "Mode",
          },
          {
            controls: {
              randomize: {
                ...liveOutput,
                actions: [{ icon: "shuffle", label: "Randomize", value: "randomize" }],
                applicability: always,
                description: "Picks a new random seed for the current mode.",
                label: false,
                orderRole: "action",
                target: "layout.randomize",
                type: "actions",
              },
            },
            id: "generate",
            title: "Generate",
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
              palette: {
                ...liveOutput,
                applicability: waferOnly,
                defaultValue: waferDefaults.palette,
                items: waferPaletteOptions.map((option) => ({
                  alt: option.label,
                  src: paletteSwatchSrc(waferPaletteSwatch(option.value)),
                  value: option.value,
                })),
                label: "Palette",
                orderRole: "mode",
                target: "color.palette",
                type: "imagePicker",
              },
            },
            id: "holo-color",
            title: "Holo Color",
          },
          {
            controls: {
              circuitStyle: {
                ...liveOutput,
                applicability: circuitOnly,
                defaultValue: circuitDefaults.style,
                description:
                  "Board mixes chips, pads and vias; Bus draws dense parallel trace bundles from chips; Schematic draws a wiring diagram.",
                keyframeable: false,
                label: "Style",
                options: circuitStyleOptions.map((option) => ({ ...option })),
                orderRole: "mode",
                target: "circuit.style",
                type: "segmented",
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
                description: "Shows the dot and cross grid and the dashed board outline. Off leaves a pure black background.",
                label: "Grid & outline",
                orderRole: "mode",
                target: "circuit.grid",
                type: "switch",
              },
              circuitPalette: {
                ...liveOutput,
                applicability: circuitOnly,
                defaultValue: circuitDefaults.palette,
                items: circuitPaletteOptions.map((option) => ({
                  alt: option.label,
                  src: paletteSwatchSrc(circuitPaletteSwatch(option.value)),
                  value: option.value,
                })),
                label: "Palette",
                orderRole: "mode",
                target: "circuit.palette",
                type: "imagePicker",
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
