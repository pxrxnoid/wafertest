# Toolcraft App Agent Worklog

## Status

Mode: product

Active change: test-symmetric-switch

## Decision Trail

### test-symmetric-switch

- Entry type: focused
- Change ID: test-symmetric-switch
- Request: The 4-side outside layouts had too few variations; return the earlier outside circuits and make full symmetry a switch.
- Changed owner: scheme-model.ts and scheme-board.ts (outside branches restored), Symmetric outside switch (off by default) selecting scheme-frame.ts.
- Verification: Typecheck, build, browser view with the switch on and off for both patterns.
- Risks: Protected acceptance and delivery gates not run.

### test-outside-symmetric

- Entry type: focused
- Change ID: test-outside-symmetric
- Request: The outside circuit should be more organized and symmetric on all sides; On top stays as it is.
- Changed owner: scheme-frame.ts (half a side laid out once, mirrored to all four sides, shared corner mark), old outside branches removed from scheme-model.ts and scheme-board.ts, Irregularity shown only when a circuit sits on top.
- Verification: Typecheck, build, browser view of both patterns with square and 16:9 centers.
- Also: Lengths and route costs are now exact, because Math.hypot rounding made the same Variation differ between runs.
- Risks: On top keeps its generator, but the exact costs give some Variation numbers a different circuit. Protected acceptance and delivery gates not run.

### test-board

- Entry type: focused
- Change ID: test-board
- Request: Too many coils; add a pattern inside Test mode that looks like the blue circuit-board photo.
- Changed owner: scheme-board.ts (pin rows, pin blocks, parallel line bundles, 2-way symmetry), scheme-parts.ts (shared drawing parts split out of scheme-model.ts), Pattern switch in Test Circuit, fewer coils in the first pattern.
- Verification: Typecheck, build, browser view of both patterns across variations and placements.
- Risks: Protected acceptance and delivery gates not run.

### test-show-size

- Entry type: focused
- Change ID: test-show-size
- Request: Test mode options for only lines or only elements, and a size slider for the squares.
- Changed owner: scheme-model.ts (Show filter, scaled bodies with bridging stubs on an unchanged layout), Test Circuit settings (Show, Square size).
- Verification: Typecheck, build, browser view of each Show option and both size extremes.
- Risks: Square size stops at 130% so parts keep clear of neighbouring lines. Protected acceptance and delivery gates not run.

### test-two-way

- Entry type: focused
- Change ID: test-two-way
- Request: Test mode was too detailed and 4-way symmetry boring; wanted thicker lines, filled small squares, 2-way symmetry with small irregularities like the processor photo, one combined generator driven by the seed, no lead frame.
- Changed owner: scheme-router.ts (octilinear A* router with clearance), scheme-model.ts (one composition: middle piece, snakes, coins, square clusters, routed wires, edge exits; repeated by half turn or mirror with shifted exits), Test Circuit settings (Type and Lines removed; Detail and Irregularity added).
- Verification: Typecheck, build, browser view of about 30 variations, validity sweep over 162 parameter combinations.
- Risks: Protected acceptance and delivery gates not run.

### test-mode

- Entry type: focused
- Change ID: test-mode
- Request: New "Test" mode with organized circuit schemes symmetric on all four sides around (gray lines) or on top of (black lines) a solid red square or 16:9 center, with many circuit variations.
- Changed owner: scheme-model.ts (side-local motifs mirrored to four sides; Traces, Lead frame, Pads, Resonator, Loops, Mix), pattern-model.ts dispatch, app-schema.ts (Test Circuit section; shared Layout hidden), app-composition.tsx Randomize, acceptance inventory, app-defaults.json.
- Verification: Typecheck, build, browser view of every type and placement, geometry sweep over 2592 parameter combinations.
- Risks: Mix with 4 lines and a 75% center can extend a few pixels past the Size bound. Protected acceptance and delivery gates not run.

### matrix-grid

- Entry type: focused
- Change ID: matrix-grid
- Request: Matrix looked too random; wanted one organized gradient on the canvas where stripes form a consistent grid, and Matrix-specific settings instead of the shared ones.
- Changed owner: matrix-model.ts (single composition: main stack stepping left/right + offset second stack stepping right/bottom, all on one shared step grid; bands and guide lines on one global pitch; Cross adds aligned columns), app-schema.ts (Layout section hidden in Matrix via notEquals; Matrix adds Step size, Stripe spacing, Offset, Size), app-composition.tsx (Randomize covers the new settings), app-defaults.json.
- Verification: Typecheck, build, browser check of the default Matrix composition against reference 1.
- Risks: Existing local workspaces keep old Matrix values until Reset or Randomize.

### matrix-mode

- Entry type: focused
- Change ID: matrix-mode
- Request: New Matrix mode replicating overlapping translucent stripe stacks (blue references, like overlapping Figma layout guides; plaid image as a secondary idea) on a white canvas; settings chosen by the agent.
- Changed owner: src/app/wafer/matrix-model.ts (golden zones → main + offset companion stacks of semi-transparent layers stepping inward on open sides, translucent bands and thin guide lines), pattern-model.ts (mode dispatch, matrix targets), app-schema.ts (Matrix option in the floating switch; Matrix section: Stripes Rows/Columns/Cross, Steps, Layer opacity, Lines, Palette tiles Blue/Cyan/Electric/Mono/Gold/Plaid), wafer-canvas.tsx (switching into Matrix sets Background color white, leaving sets black), app-composition.tsx (Randomize covers matrix settings), app-defaults.json (matrix defaults).
- Verification: Typecheck, build, browser check of Matrix mode and white canvas.
- Risks: Each layer is its own shape so overlaps darken; very small Scale with many Steps increases shape count.

### shape-randomize-all

- Entry type: focused
- Change ID: shape-randomize-all
- Request: Randomize every setting except aspect ratio/canvas size; replace aspect-ratio options and size inputs with a Rectangle (16:9) / Square switch; Randomize as a plain button without a section title. User asked to drop the "stretched" report for now.
- Changed owner: app-composition.tsx (Randomize sets seed, scale, density, gap, wafer palette/hue/iridescence, circuit style/palette/traces/copper as one history step); runtime patches: controls-panel-basic-renderers.tsx (aspectRatio renders a Rectangle/Square segmented), controls-panel.tsx (hides canvas width/height), layout/controls-panel-section.tsx ("generate" renders headerless).
- Verification: Typecheck, build, browser check of Shape switch (viewBox 1080x1080 ↔ 1920x1080) and Randomize.
- Risks: Same runtime-patch risks as framework-ui-patch.

### framework-ui-patch

- Entry type: focused
- Change ID: framework-ui-patch
- Request: User approved editing the framework copy ("Yes, edit framework") to finish the UI requests; also asked for one switch that removes the circuit dot/cross grid and dashed outline.
- Changed owner (local patches to signed src/toolcraft, integrity check will flag them): react/canvas/canvas-workspace-background.tsx (pure black workspace), react/panel-host/panel-host-config.ts (controls panel starts left), react/controls-panel/controls-panel.tsx (hides runtime.defaults, runtime.image-export, Infinity, Workspace, Background switch; "generate" section first; "canvas-top" section not in panel), react/controls-panel/renderers/controls-panel-action-renderer.tsx + actions/controls-panel-actions.ts (2K / 4K / SVG footer row via per-action value overrides), react/app-shell/canvas-top-bar.tsx + toolcraft-app.tsx (floating segmented Mode switch above the canvas). Product: app-schema.ts (Mode in "canvas-top", Randomize in "generate", Grid & outline switch), circuit-model.ts (outline gated by the switch).
- Verification: Typecheck, production build, manual browser check of floating Mode switch, footer buttons and 2K export.
- Risks: Regenerating the app from the Toolcraft template drops these runtime patches; npm run test integrity check fails on the patched files.

### ui-palettes-circuit-styles

- Entry type: focused
- Change ID: ui-palettes-circuit-styles
- Request: Sidebar on the left, no import/export settings, 2K/4K/SVG export buttons instead of Image Export settings, floating mode switch over the canvas, pure black canvas without dots, no Infinity canvas setting, palettes as colored-square switches, Randomize at the top, more circuit references, 2-3 circuit presets, mono and user-palette circuit palettes, background black but changeable.
- Changed owner: src/app/wafer/circuit-styles.ts (new Bus and Schematic presets), src/app/wafer/circuit-model.ts (Style dispatch, six palettes: Mono, Blue and yellow, Electric, Gold, Cyan, Cobalt), src/app/wafer/swatches.ts + app-schema.ts (palettes as imagePicker swatch tiles, Randomize moved under Mode), wafer-palettes.ts (Mono, Electric, Blue and yellow), src/app/app-defaults.json (saved via Save State as Default: panel snapped left, Workspace Blanc).
- User-visible result: Panel opens on the left; no dot grid; palettes are color tiles; Circuit has Board/Bus/Schematic styles.
- Not done (runtime-owned, src/toolcraft is signed and edits were blocked): removing Import/Export Settings, Infinity canvas and the Image Export section, replacing Export PNG with 2K/4K/SVG buttons, floating the Mode switch over the canvas, making the workspace pure #000.
- Verification: Typecheck, production build and manual in-app browser check of all three circuit styles and palette tiles.
- Risks: Users with existing local workspace keep their old panel position until Reset.

### circuit-mode

- Entry type: focused
- Change ID: circuit-mode
- Request: Add a second, static PCB/circuit-board mode behind a switch at the top (reference: one PCB image and two mp4 animations; animations dropped by the user), with settings similar to Wafer mode and a Randomize button, also added to Wafer mode.
- Changed owner: src/app/wafer/circuit-model.ts (new generator: dot grid, copper pours, ICs incl. 45° diamonds, QFN, BGA, headers, passives, vias, circles, dot crosses, dashes, hatch, chamfered/45° traces, buses, board outline), src/app/wafer/pattern-model.ts (mode dispatch), src/app/app-schema.ts (Pattern Mode switch, Randomize action, Circuit Board section), src/app/app-composition.tsx (Randomize panel action sets a new seed).
- User-visible result: Mode Wafer/Circuit; shared Seed/Randomize/Scale/Density/Gap; Circuit adds Palette, Traces, Copper, Grid; PNG/JPG and SVG export work in both modes.
- Verification: Typecheck, production build and manual in-app browser check of Circuit mode and Randomize.
- Risks: The two videos were used only as static visual references at the user's request ("drop the animations"); no reference:study run was done.

### wafer-gap-cleanup

- Entry type: focused
- Change ID: wafer-gap-cleanup
- Request: Fewer settings; no colored backgrounds/outlines behind sections; one pure black background; replace Margin and the other layout extras with a single Gap used between sections and on the canvas edges; remove the edge pad ring; keep Iridescence.
- Changed owner: src/app/wafer/wafer-model.ts (pixel-based subdivision with one gap, cells fitted edge-to-edge inside each section, no section substrate, no pad ring), src/app/app-schema.ts (Gap replaces Margin and Pad ring; Background defaults to #000000).
- User-visible result: Sections are only their colored cells on pure black, separated by exactly Gap px, with the same Gap on every canvas edge.
- Verification: Typecheck, production build and manual in-app browser check.
- Risks: None: the protected acceptance gate is still not run, as recorded in the first entry.

### wafer-first-delivery

- Change ID: wafer-first-delivery
- Request: Build an app that generates chip-die / wafer patterns: canvas divided into sections and nested sub-sections, square/rectangle grids of different sizes in holographic colors, golden-ratio structure, 1:1 / 16:9 / in-between ratios that re-layout instead of cropping, constant margin, Density, Scale (10 = many sections, 1000 = zoomed in), PNG + SVG export, color options. User asked to minimise testing and spend effort on building.
- Task type: first product delivery (new Toolcraft app).
- User-visible result: SVG preview of a deterministic die pattern with Die Layout (Seed, Scale, Density, Margin, Pad ring) and Holo Color (Palette, Hue shift, Iridescence) sections; runtime Aspect ratio / size re-layouts the pattern; Export PNG/JPG/SVG.
- Source/reference checked: five still reference images supplied in chat (die shot as structure reference; wafer/holographic photos as color references).
- Reference inputs: None (still images only; no motion reference, so `referenceInputs: []`).
- Docs/contracts read: workflow.md, core/runtime-boundary.md, assembly-workflow.md, core/control-selection.md, core/layout.md, core/setup-export.md, core/performance.md, schema-reference.md, acceptance-testing.md.
- Contract rules applied: product output only in `scene.canvasContent`; runtime-owned Background, Aspect ratio and size; `imageExportModule()` + `svgExportModule()` with shared scene-coordinate renderers; built-in schema controls only.
- View interaction intent: non-spatial (flat 2D vector pattern).
- Interaction ownership: panel only; there are no canvas editing handles.
- Decision: Recursive integer-grid subdivision with golden-ratio (0.618/0.382), half and repeated-bank splits; sections stop near a target size measured in grid units so Scale changes the section count; leaves pick cells/array/bars/logic/solid/rings content; colors come from a hue-shifted cyclic palette ramp sampled by a diagonal iridescence field and batched into one SVG path per color bucket.
- Alternatives rejected: Canvas 2D preview (would need render scale and gives no vector parity with SVG export); a product-owned ratio control (the runtime Aspect ratio already offers 1:1, 4:3, 16:9 and more).
- State/output mapping: `layout.*` and `color.*` values plus `canvas.size` → `buildWaferModel` → the same shape list drives live SVG, raster export (`scene.rasterFrameRenderer`) and SVG export (`scene.vectorFrameRenderer`).
- Verification: TypeScript typecheck and `npm run build` pass. Manual in-app browser check of default, Scale 10 and Scale 1000 output, and an SVG export with no console errors. The protected `npm run verify:delivery` gate and browser acceptance rows were not run, by explicit user instruction to skip extensive testing.
- Risks:
  - Risk: The acceptance matrix does not yet contain per-control browser rows, so `npm run test` / `verify:delivery` will report missing coverage until they are authored.
  - Risk: Very low Scale on large canvases produces ~150k cells; the preview stays SVG and may feel slower on weak machines.

## Decisions

### Renderer

- Decision: DOM SVG preview built from batched paths, with a Canvas 2D export path that replays the same shape list.
- Reason: Vector-native output matches the requested SVG export exactly; batching by color keeps the DOM node count small.
- Evidence: `src/app/wafer/wafer-model.ts`, `wafer-canvas.tsx`, `wafer-output.ts`.

### View Interaction

- Decision: non-spatial.
- Reason: Flat 2D pattern, no 3D scene.
- Evidence: `appProductReadiness.viewInteraction`.

### Interaction Ownership

- Decision: All operations are panel property edits; no canvas handles.
- Reason: The pattern is generated, not directly manipulated.
- Evidence: `interactionOwnership: []`.

### Timeline

- Decision: No timeline.
- Reason: Static pattern; no animation or video requested.
- Evidence: No timeline module.

### Layers

- Decision: No layers.
- Reason: No layer workflow requested.
- Evidence: No layers module.

### Controls

- Decision: Die Layout (Seed, Scale, Density, Margin, Pad ring) and Holo Color (Palette, Hue shift, Iridescence); runtime Setup owns Background and Aspect ratio.
- Reason: Matches the requested ratio, density, scale and color options.
- Evidence: `src/app/app-schema.ts`, `appControlSectionInventory`.

### Export

- Decision: Image export (PNG/JPG) and SVG export.
- Reason: User asked for "export png, svg."
- Evidence: `appProductReadiness.exportIntent`.

### Performance

- Decision: No measured performance work; Scale is the single workload control.
- Reason: First delivery runs no measured performance, and the user asked to skip testing.
- Evidence: Model memoised per parameter set; geometry batched per color bucket.

## Evidence

- Source reviewed: reference images, local Toolcraft docs and runtime export/scene APIs.

## Verification

- Typecheck and production build pass; manual browser inspection only. Protected delivery receipt not produced.

## Risks

- Risk: Protected acceptance and delivery gates not yet satisfied (see Decision Trail).
