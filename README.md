# Roomform · LearnEAI Project

A local browser app for shaping rooms, planning appliance placement, and seeing a single-floor home in 2D and 3D. Built with plain JavaScript, CSS, and SVG. No package installation, account, cloud service, or internet connection is required.

## Run locally

Requires Node.js 20 or newer. From this folder:

```sh
node server.mjs
```

Open **http://localhost:5173**. Stop the server with Ctrl+C. `npm start` is also supported when npm is installed. Set `PORT` to use a different port; the server listens only on your own computer (127.0.0.1).

## Plan a space

- Start with the 100 × 100 cm room. Add square, rectangular, or L-shaped rooms with **+ Add a room**. Longer preset sides span multiple 100 cm segments.
- Use the drawing tool to click a custom outline on the 10 cm grid. Click the first point or **Finish room** to close it. Enter also finishes; Backspace removes the last point; Escape cancels.
- In **2D**, drag a wall perpendicular to its length, or drag a corner freely. The outline stays connected. Invalid crossing or collapsed outlines are rejected. Select a wall and enter its exact length in the side panel. Axis-aligned wall edits preserve matching coordinate groups; arbitrary angled walls move the endpoint and update adjoining walls.
- Wall height starts at **250 cm**, thickness at **15 cm**. These are editable starting values, not building standards. Measurements follow wall centre lines; the displayed area is the polygon area, not net usable area after wall thickness.
- Switch to **3D** for an orthographic cutaway. Drag the background or use the orbit buttons to rotate. The side panel can show full-height walls. Both views use the same room and appliance data.
- Add an appliance from the catalog buttons or **Add appliance** in the inspector. Set width, depth, height, rotation, and position; attach an optional product link and description. Drag its footprint in 2D. Out-of-room footprints and appliances taller than the room produce warnings.
- Product references are stored as entered. This version does not fetch product pages, infer sizes from links/descriptions, or import real 3D models. Placeholders are dimensioned cuboids.
- Connect rooms logically and set their plan coordinates. New rooms are positioned beside the chosen room. Connections are metadata and dashed links, not doors, openings, shared-wall merging, collision constraints, or a building geometry solver.
- Changes save in this browser's local storage. **Export project** downloads a JSON backup; **Import** restores one. Storage is specific to the browser and address (including port). Clearing browser data removes local plans.
- Undo/redo supports the most recent 60 edits during the current session. Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z redoes.

Doors, windows, multiple floors, and imported 3D models are deferred.

## Checks

```sh
node --test
node --check app.js
```

Geometry tests cover room shapes, wall resizing, polygon validity, appliance fit (including concave outlines), and project import validation. The app serves only its public files; exported projects stay on the user's device.
