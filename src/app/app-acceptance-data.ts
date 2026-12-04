import type {
  ToolcraftComponentAcceptance,
  ToolcraftControlSectionInventoryEntry,
  ToolcraftProductReadiness,
  ToolcraftTransferMode,
} from "./acceptance/types";
import { appSchema } from "./app-schema";

const starterPersistenceSlices =
  appSchema.persistence.storage === "localStorage"
    ? appSchema.persistence.include
    : [];

export const appTransferMode: ToolcraftTransferMode = {
  animationIntent: { mode: "none" },
  mode: "new-toolcraft-app",
  referenceInputs: [],
};

const waferRequestText =
  "ok, i want to build an app that can create patterns like this (obviously npoooot as detailed) basically i think its a canvas divided into sections (some sections can be divided into sections too) and inside these sections are square/rectangle grid patterns of different sizes, of different holographic colors. use some golden ration or whatever so it looks structured, not just random and all over the place. i want a few size options 1:1, 16:9 and something in between, it should not jsut crop, but the pattern/secitons should adapt to the new ratio kind of like auto layout, maybe removeing some secitons if they squeeze too small. liek there alwas should be some consitten margin from all sides of the canvas. so for settings i want this (ratio) density, like some of the squares just disappear if the density is lower, if its 100, then all are visible. and scale. so basicaly if scal is at 10, there are a looot of sections, a lot of squares and details, if its 1000, then its like zoomed in, but still not jsut corped, but adapts to the correct size. and export png, svg. maybe some color options.";

export const appProductReadiness: ToolcraftProductReadiness = {
  exportIntent: {
    image: {
      evidence: {
        messageRef: "conversation-65b6c174-c09b-4154-9a5c-ff5c52c36d4a/user-message-wafer-request",
        messageText: waferRequestText,
        quote: "export png, svg.",
        source: "user-message",
      },
      mode: "user-requested",
    },
    svg: {
      evidence: {
        messageRef: "conversation-65b6c174-c09b-4154-9a5c-ff5c52c36d4a/user-message-wafer-request",
        messageText: waferRequestText,
        quote: "export png, svg.",
        source: "user-message",
      },
      mode: "user-requested",
    },
    video: { mode: "not-requested" },
  },
  interactionOwnership: [],
  mode: "product",
  productName: "Wafer",
  productSummary:
    "Generates holographic chip-die patterns: golden-ratio sections, nested sub-sections and square/rectangle cell grids that re-layout to the canvas ratio.",
  requestedBehavior:
    "Seed, Scale, Density and Gap drive a deterministic recursive section layout that adapts to 1:1, 4:3 and 16:9 canvases with one gap used between sections and on every edge; Palette, Hue shift and Iridescence color it on a black background; PNG/JPG and SVG export the result.",
  viewInteraction: {
    mode: "non-spatial",
    reason: "The product is a flat two-dimensional vector pattern with no 3D scene or model.",
  },
};

export const appAcceptance: readonly ToolcraftComponentAcceptance[] = [
  {
    automated: true,
    automatedTestName:
      "declares production reload coverage for the starter schema",
    browser: {
      budget: "extended-io",
      file: "e2e/app-persistence.spec.ts",
      testName: "browser: app restores exact canvas, values, and panel workspace slices after reload",
    },
    componentType: "persistence",
    evidence: "persistence-state",
    expectedObservable:
      "Canvas size and zoom, their runtime values, and the moved and collapsed Controls workspace remain visibly restored after a real browser reload.",
    fixture: "starter runtime persisted workspace",
    id: "persistence.reload",
    kind: "runtime",
    persistenceCoverage: "reload",
    persistenceSlices: starterPersistenceSlices,
    target: "canvas.size.width",
    userAction: "Edit Canvas width and zoom, move and collapse Controls, wait for persistence, and reload the page.",
  },
];

// Product entries use the same explicit stable section IDs as appSchema.
export const appControlSectionInventory: readonly ToolcraftControlSectionInventoryEntry[] = [
  {
    entity: "Background",
    entityId: "background",
    finiteSelectors: [],
    groupingReason: "Standard Background pair relocated by runtime into Setup.",
    id: "background",
    targets: ["export.includeBackground", "appearance.background"],
    title: "Background",
  },
  {
    entity: "Die Layout",
    entityId: "layout",
    finiteSelectors: [],
    groupingReason:
      "Seed, scale, density and gap all shape the generated section geometry and reset together.",
    id: "layout",
    targets: ["layout.seed", "layout.scale", "layout.density", "layout.gap"],
    title: "Die Layout",
  },
  {
    entity: "Holo Color",
    entityId: "holo-color",
    finiteSelectors: [
      {
        reason: "Palette swaps the color ramp without changing which peer controls apply.",
        role: "parameter",
        target: "color.palette",
      },
    ],
    groupingReason: "Palette, hue shift and iridescence together define the holographic coloring.",
    id: "holo-color",
    targets: ["color.palette", "color.hueShift", "color.iridescence"],
    title: "Holo Color",
  },
];
