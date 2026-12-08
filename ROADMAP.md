# Roomform roadmap

Roomform is a local browser app for planning a single floor, with linked 2D and 3D views and editable household objects. Start here when continuing the project in a new chat.

## Current status

- The local editor supports preset and custom room shapes, exact wall dimensions, linked views, undo, browser autosave, and JSON export/import.
- Step 1 added adjustable snapping, axis locking, keyboard nudges, and clearer corner handles. It was committed as `7c373cb`.
- Follow-up appliance edits added automatic wall alignment while dragging in 2D, Alt to bypass that snap, and deletion through the inspector or Delete key. Check `git status` for the latest working tree before committing.
- Step 2, Phases 1–3 are implemented, including the expanded household catalog. All seven options show editable dimensions before placement. Tables and chairs start with free placement, and each object has an editable automatic wall alignment setting.
- Phase 4 verification passed through the editor's event handlers using an isolated kitchen and adjoining laundry room. Checks covered flush snapping, deliberate overlap, undo, appliance alignment, free furniture movement, separate chairs, 3D, reload, and JSON export/import. Browser checks covered catalog placement, the inspector catalog, 3D, and reload. Browser file-chooser automation stalled, so the JSON round-trip was verified through the app's import/export handlers.
- Multiple named local projects and previous-save recovery are implemented. Use Projects to create, open, or copy a plan and restore its previous successful save. The existing single-project save migrates into the library. Saving detects conflicting edits from another tab.
- Stable wall IDs and attached doors/windows are implemented in saved-plan format version 2. Version 1 plans upgrade without modifying their stored previous saves. The inspector supports wall assignment, dimensions, offsets, window sill heights, and door hinges/swings. Openings move along walls in 2D and cut real gaps in the 3D geometry. Invalid overlap and edits that would invalidate an opening are rejected.
- The editor uses direct task labels, readable catalog rows, consistent SVG controls, and stronger text contrast. Doors/windows controls sit near the top of room properties; a new visual identity was not needed for this milestone.
- The automated suite has 45 passing tests. Next work is the first-person walkthrough, starting with an eye-level camera and look-around in one room.
- Doors/windows browser checks passed for creation, resizing, pointer dragging along a wall, keyboard nudging, undo/redo, deletion/recovery, and reload. Desktop 2D/3D and mobile views passed independent finish review. The existing visual system was retained. Walkthrough is not implemented yet.
- Fixed 3D visibility at room corners: walls, objects, and opening panes now use plane-based depth ordering, including height, instead of average floor depth. Box-face visibility handles both polygon windings. Regression checks compare visible surfaces with an independent per-pixel depth reference around a full orbit, with full-height and cutaway walls. Desktop/mobile browser checks passed without changing saved plan data.
- Fixed the recorded table-alignment failure: connected collinear segments now form one usable snapping span, without merging points or changing wall IDs. Snap capture measures the current footprint edge at the interior wall face rather than centre displacement during rotation. A browser replay of the 390 × 200 cm room with split 100 cm side walls confirmed flush table alignment, rotation, Undo, the On/Off setting, and persistence after reload. Original plans were preserved; verification used a separate named test project.
- Dragging is now continuous by default. Optional grids include 1 mm; Shift + arrow keys nudge selected objects, walls, corners, and openings by 1 mm. Numeric fields preserve fractional positions. Pointer previews render once per animation frame and pointer release applies the final position before committing. Browser checks verified single-pixel object/room/window moves, optional 1 mm snapping, fine nudges, Undo, exact position persistence after reload, and desktop/mobile controls. All 42 automated tests still pass.
- GitHub Pages support is configured: relative browser URLs, an explicit seven-file static build in `dist/`, and `.github/workflows/deploy.yml` deploying pushes to `main` through the official Pages actions. A local built-site preview reproduces `/LearnEAI-project/`. No server-side app logic, shared database, or secret configuration was needed. Enable Pages with Source = GitHub Actions and push the source to publish; local configuration alone does not mean the site has been deployed.

## Step 2 workstreams

### Room assembly

- Drag a room by its floor in 2D. Its walls and appliances move together. Wall and corner handles still resize the room, and appliances can still be moved independently.
- Snap compatible exterior wall faces flush using their thickness. Start with horizontal and vertical walls. Allow a short wall to align with part of a longer wall. Hold Alt to bypass snapping.
- Detect overlapping room interiors, including custom outlines. Treat wall contact as valid. Warn about overlap and allow the user to drop and adjust.
- Keep rooms independently editable after snapping. Use the existing room coordinates and make each completed move one undoable, autosaved edit.

### Editor UI

- While moving a room, keep the original visible and dimmed. Show a translucent ghost of its walls and appliances at the exact proposed drop position.
- Highlight the wall edges that will meet. When the proposed room overlaps another room, give the ghost a red outline and show a warning.
- On release, commit the position shown in the ghost. Escape cancels the move.
- Distinguish room, wall, corner, and appliance selections. Keep exact room position available in the side panel.

### Household presets

Start with a fridge, dishwasher, oven, washing machine, table, and chair. Keep the table and chair separate so users can add any number of chairs. Use representative product dimensions as editable starting values and show width × depth × height before placement. The four appliances keep automatic wall alignment. Tables and chairs move freely by default. Keep the custom placeholder option.

## Delivery phases

1. Implement whole-room dragging with the ghost preview, distinct selection behavior, Escape, undo, and autosave.
2. Add wall snapping, edge highlights, and overlap feedback.
3. Expand the preset catalog. This can proceed independently once the placement behavior is defined.
4. Verify an end-to-end kitchen and adjoining laundry room. Snap them together, deliberately overlap them, undo a move, add appliances, switch views, reload, and round-trip the plan through JSON.

## Later milestones

- Completed — support multiple named local projects and easier backup recovery.
- Completed — stable wall IDs and wall-attached doors and windows. Matching openings in adjoining rooms are still independent; automatic pairing and shared-wall merging remain future work.
- Add a Street View–style **first-person walkthrough** of the saved model. Start with an eye-level camera and look-around in one room. Then add movement, collision, and travel through doorways.
- Keep one saved floor-plan model for the editor, 3D overview, and walkthrough. Version the format and keep earlier plans openable as features are added. The walkthrough will need a renderer that supports an eye-level camera.
- Additional floors are deferred.

Roomform’s long-term advantage should come from precise editing, dependable saved plans, and a walkthrough that matches the layout users designed.
