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

const modeRequestText =
  "ok good, now i want a different mode, add some switch on top. check the references, i think pretty straightforward, similar settings to first mode, maybe like a button to generate random. drop the animations, build a generator in tatic for now. notice there are not just squares, but dotc, circles, lines, rombs, andgled lines, etc. just try to copy as much as possible";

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
    "Generates holographic chip-die patterns (Wafer mode) and static PCB circuit-board patterns (Circuit mode) that re-layout to the canvas ratio.",
  requestedBehavior:
    "A Mode switch picks Wafer or Circuit. Seed, Randomize, Scale, Density and Gap drive both deterministic layouts with one gap between zones and on every edge; Wafer adds Palette, Hue shift and Iridescence; Circuit adds Palette, Traces, Copper and Grid for ICs, BGA, vias, dots, circles, rhombs and chamfered traces. PNG/JPG and SVG export the result.",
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
    entity: "Mode",
    entityId: "canvas-top",
    finiteSelectors: [
      {
        affectedTargets: [
          "color.palette",
          "color.hueShift",
          "color.iridescence",
          "circuit.style",
          "circuit.palette",
          "circuit.traces",
          "circuit.copper",
          "circuit.grid",
          "matrix.direction",
          "matrix.steps",
          "matrix.opacity",
          "matrix.lines",
          "matrix.palette",
          "matrix.stepSize",
          "matrix.spacing",
          "matrix.offset",
          "matrix.size",
          "test.pattern",
          "test.placement",
          "test.show",
          "test.squareSize",
          "test.symmetric",
          "test.center",
          "test.seed",
          "test.detail",
          "test.irregularity",
          "test.thickness",
          "test.centerSize",
          "test.size",
          "test.centerColor",
          "test.outsideColor",
          "test.insideColor",
          "layout.seed",
          "layout.scale",
          "layout.density",
          "layout.gap",
        ],
        productMode: {
          request: {
            messageRef: "conversation-65b6c174-c09b-4154-9a5c-ff5c52c36d4a/user-message-circuit-mode",
            messageText: modeRequestText,
            quote: "i want a different mode, add some switch on top",
            source: "user-message",
          },
          sharedTargets: ["layout.randomize"],
        },
        reason: "Mode switches between the Wafer and Circuit generators and their color/style sections.",
        role: "branch",
        target: "scene.mode",
      },
    ],
    groupingReason: "The explicitly requested mode switch floats on top of the canvas.",
    id: "canvas-top",
    targets: ["scene.mode"],
    title: "Mode",
  },
  {
    entity: "Generate",
    entityId: "generate",
    finiteSelectors: [],
    groupingReason: "Randomize sits alone at the very top of the panel, as requested.",
    id: "generate",
    targets: ["layout.randomize"],
    title: "Generate",
  },
  {
    entity: "Layout",
    entityId: "layout",
    finiteSelectors: [],
    groupingReason:
      "Seed, scale, density and gap shape the generated geometry in both modes and reset together.",
    id: "layout",
    targets: ["layout.seed", "layout.scale", "layout.density", "layout.gap"],
    title: "Layout",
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
    targets: ["color.hueShift", "color.iridescence", "color.palette"],
    title: "Holo Color",
  },
  {
    entity: "Circuit Board",
    entityId: "circuit",
    finiteSelectors: [
      {
        reason: "Style switches the circuit generator preset without changing which peer controls apply.",
        role: "parameter",
        target: "circuit.style",
      },
      {
        reason: "Palette swaps board colors without changing which peer controls apply.",
        role: "parameter",
        target: "circuit.palette",
      },
    ],
    groupingReason: "Palette, trace amount, copper pours and grid together style the circuit board.",
    id: "circuit",
    targets: ["circuit.style", "circuit.traces", "circuit.copper", "circuit.grid", "circuit.palette"],
    title: "Circuit Board",
  },
  {
    entity: "Matrix",
    entityId: "matrix",
    finiteSelectors: [
      {
        reason: "Stripe direction changes the generated stripes without changing which peer controls apply.",
        role: "parameter",
        target: "matrix.direction",
      },
      {
        reason: "Palette swaps the stripe color ramp without changing which peer controls apply.",
        role: "parameter",
        target: "matrix.palette",
      },
    ],
    groupingReason: "Stripe direction, steps, opacity, lines and palette together define the matrix stripe look.",
    id: "matrix",
    targets: ["matrix.direction", "matrix.steps", "matrix.stepSize", "matrix.spacing", "matrix.offset", "matrix.size", "matrix.opacity", "matrix.lines", "matrix.palette"],
    title: "Matrix",
  },
  {
    entity: "Test Circuit",
    entityId: "test",
    finiteSelectors: [
      {
        reason: "Pattern switches the generated circuit family without changing which peer controls apply.",
        role: "parameter",
        target: "test.pattern",
      },
      {
        reason: "Symmetric switches the outside layout without changing which peer controls apply.",
        role: "parameter",
        target: "test.symmetric",
      },
      {
        affectedTargets: ["test.squareSize"],
        reason: "Show decides whether squares, coins and pads are drawn, so their size only applies when they are.",
        role: "branch",
        target: "test.show",
      },
      {
        affectedTargets: ["test.symmetric", "test.centerSize", "test.outsideColor", "test.insideColor"],
        reason: "Placement decides whether the outside and on-top circuits, and their colors, exist.",
        role: "branch",
        target: "test.placement",
      },
      {
        reason: "Center shape changes proportions without changing which peer controls apply.",
        role: "parameter",
        target: "test.center",
      },
    ],
    groupingReason: "Placement, center, detail and line settings together define one symmetric circuit figure.",
    id: "test",
    targets: ["test.pattern", "test.placement", "test.show", "test.squareSize", "test.symmetric", "test.center", "test.seed", "test.detail", "test.irregularity", "test.thickness", "test.centerSize", "test.size", "test.centerColor", "test.outsideColor", "test.insideColor"],
    title: "Test Circuit",
  },
];
