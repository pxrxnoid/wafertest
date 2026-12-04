import {
  defineToolcraft,
  imageExportModule,
  svgExportModule,
} from "@/toolcraft/runtime";

import appDefaults from "./app-defaults.json" with { type: "json" };
import { appIdentity } from "./app-identity";
import { waferDefaults } from "./wafer/wafer-model";
import { waferPaletteOptions } from "./wafer/wafer-palettes";

const always = { mode: "always" } as const;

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
                defaultValue: "#07060C",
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
              seed: {
                ...liveOutput,
                applicability: always,
                defaultValue: waferDefaults.seed,
                description:
                  "Picks a different deterministic arrangement of golden-ratio sections and block types.",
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
              margin: {
                ...liveOutput,
                applicability: always,
                defaultValue: waferDefaults.margin,
                description: "Equal empty border kept on every side of the canvas.",
                label: "Margin",
                max: 240,
                min: 0,
                orderRole: "spatial",
                sliderValueKind: "continuous",
                step: 1,
                target: "layout.margin",
                type: "slider",
                unit: "px",
              },
              padRing: {
                ...liveOutput,
                applicability: always,
                defaultValue: waferDefaults.padRing,
                description: "Adds a ring of bond pads around the outer edge of the die.",
                label: "Pad ring",
                orderRole: "mode",
                target: "layout.padRing",
                type: "switch",
              },
            },
            id: "layout",
            title: "Die Layout",
          },
          {
            controls: {
              palette: {
                ...liveOutput,
                applicability: always,
                defaultValue: waferDefaults.palette,
                label: "Palette",
                options: waferPaletteOptions.map((option) => ({ ...option })),
                orderRole: "mode",
                target: "color.palette",
                type: "select",
              },
              hueShift: {
                ...liveOutput,
                applicability: always,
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
                applicability: always,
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
