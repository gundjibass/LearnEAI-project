# Roomform

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Homeowners planning room layouts and checking whether furniture and household appliances fit their space.

## Product Purpose

Help users turn room measurements into an editable single-floor plan, arrange household objects, and inspect the same layout in 2D and 3D. Success means users can check dimensions and placement, revise the plan precisely, and reliably return to their saved work.

## Positioning

A local, offline room planner centered on precise editing and dependable saved plans. Accounts and cloud services must not be required. These are product commitments, not claims of uniqueness against other tools.

## Operating Context

- Runs entirely in a browser using plain HTML, JavaScript modules, CSS, and SVG. Static hosting requires no Node server or backend. The GitHub Pages build publishes only browser files from `dist/`; `npm run dev` / `node server.mjs` remains an optional local development server with Node.js 20 or newer and no runtime dependencies.
- Measurements use centimetres. Room wall dimensions follow wall centre lines; polygon area is not net usable floor area after wall thickness.
- Users create or draw rooms, adjust dimensions and positions, place editable objects, and switch between linked 2D and orthographic 3D views.
- Named projects autosave in browser storage. JSON export/import provides portable backups. Browser storage depends on the browser and address, including the port.

## Capabilities and Constraints

Current implementation, documented in `README.md` and `ROADMAP.md`:

- Preset and custom room outlines; exact wall dimensions; adjustable wall height and thickness; continuous dragging by default, optional grids down to 1 mm, wall-face snapping, and overlap feedback. Fractional positions remain intact in saved plans, with 1 mm keyboard nudges available through Shift + arrow keys.
- Editable fridge, dishwasher, oven, washing machine, table, chair, and custom object presets. Dimensions are starting values, not guaranteed product specifications. Objects are dimensioned cuboids.
- Optional automatic wall alignment for objects, fit warnings, and independent chairs.
- Multiple named local projects, project copies, previous-save recovery, concurrent-tab conflict detection, and session undo/redo.
- Stable wall IDs and wall-attached doors/windows, editable dimensions and offsets, window sill heights, and door hinge/swing settings. Openings are visible in 2D and cut gaps in 3D. Invalid overlap and geometry edits that would invalidate an opening are rejected.
- Room connections are metadata, not merged walls or a building geometry solver. Each opening cuts only its own room's wall; adjoining rooms require matching openings. Room overlap is warned about and remains permitted.
- Product links and descriptions are stored as entered. The app does not fetch product pages, infer dimensions, or import real 3D models.

Saved plans use format version 2. Version 1 plans remain openable through a non-destructive upgrade; previous saves remain recoverable. An eye-level first-person walkthrough and multiple floors are deferred. Future renderers and data-format changes must preserve the offline commitment and keep earlier saved plans openable.

## Brand Commitments

The existing product name is Roomform. No additional voice or visual requirements were established during initialization.

## Evidence on Hand

- `README.md`: current capabilities, usage instructions, measurement caveats, preset-size references, and storage limitations.
- `ROADMAP.md`: implementation status and future milestones.
- `index.html`, `app.js`, `geometry.js`, and `project-store.js`: existing interface and behavior.
- `geometry.test.js` and `project-store.test.js`: automated geometry and local-storage checks.
- No customer testimonials, adoption metrics, or competitive benchmarks were supplied during initialization; do not invent them.

## Product Principles

1. Make precise room and object editing the foundation of planning decisions.
2. Keep the plan consistent across editing and viewing modes.
3. Protect users' work through dependable local saving, recovery, and portable backups.
4. Preserve offline use without required accounts or cloud services.
5. Explain approximations and limitations so users can distinguish a layout aid from verified building geometry or product specifications.

## Open Decisions

No product-specific accessibility standard, additional audience, or commercial model was established during initialization.
