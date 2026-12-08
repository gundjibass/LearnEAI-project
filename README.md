# Roomform · LearnEAI Project

See the [project roadmap](ROADMAP.md) for current progress, the Step 2 plan, and the first-person walkthrough roadmap.

A browser app for shaping rooms, planning appliance placement, and seeing a single-floor home in 2D and 3D. Built with plain HTML, JavaScript modules, CSS, and SVG. The published app is fully static: visitors need only a browser, with no Node.js installation, account, backend API, or external runtime dependencies. Projects remain in the visitor's browser.

**GitHub Pages URL:** [https://gundjibass.github.io/LearnEAI-project/](https://gundjibass.github.io/LearnEAI-project/) (available after enabling Pages and the first successful deployment).

## Run locally

For local development only, install Node.js 20 or newer, including npm. There are currently no dependencies to install. From this repository's root:

```sh
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/). Stop the preview with Ctrl+C. `npm start` and `node server.mjs` also work. The server listens only on 127.0.0.1; the optional `PORT` environment variable selects a different port. No environment file or secrets are needed.

The Node server is a local convenience, not part of the deployed application. It only reads and serves an explicit list of public files. It has no application API routes, database, server-side rendering, WebSockets, authentication, or calls to third-party services. All editing, geometry, saving, JSON import/export, and recovery logic already run in browser JavaScript. Node is also used to run development tests and the build script; those files are excluded from the site.

Use a modern browser with JavaScript modules, localStorage, and Web Locks support. GitHub Pages serves HTTPS, which supports the secure-context browser APIs used for saving. Opening `index.html` directly with a `file://` URL is not supported; use static HTTP/HTTPS hosting or the local preview.

## Build and preview the static site

```sh
npm run build
npm run preview
```

The build copies only the seven public HTML/CSS/JavaScript files into a clean `dist/` folder. There is no bundler or framework compilation. Node-only server/test files, repository metadata, and local review artifacts are not published. `dist/` is generated and gitignored.

The preview serves that folder at [http://localhost:5173/LearnEAI-project/](http://localhost:5173/LearnEAI-project/), matching the GitHub Pages project subdirectory. Stop a running development server before starting this preview on the same port. With Node but no npm, the equivalent commands are `node scripts/build.mjs` and `node server.mjs --dist --base=/LearnEAI-project/`.

All browser asset and module paths are relative, including the home link, so the same build works at `/`, `/LearnEAI-project/`, or another static-hosting prefix. The app has no URL-based client-side router, so it needs neither hash routing nor a `404.html` fallback.

## Deploy automatically to GitHub Pages

1. Commit and push the app source, `scripts/`, `package.json`, `package-lock.json`, tests, and `.github/workflows/deploy.yml` to the `main` branch of [gundjibass/LearnEAI-project](https://github.com/gundjibass/LearnEAI-project). Include all new browser modules; do not commit `dist/`.
2. In the repository, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. The workflow is already included; you do not need to generate another one.
3. Open **Actions → Deploy Roomform to GitHub Pages**. If the earlier run happened before Pages was enabled, choose **Run workflow → main → Run workflow**, or push another commit to `main`.
4. Wait for both the build and deploy jobs to succeed. The **github-pages** environment and **Settings → Pages** show the published URL: [https://gundjibass.github.io/LearnEAI-project/](https://gundjibass.github.io/LearnEAI-project/).

On every push to `main`, the workflow checks out the source, sets up Node.js 24, runs `npm ci` using the dependency-free lockfile, runs the test suite, builds `dist/`, and publishes only that folder with the official `actions/configure-pages`, `actions/upload-pages-artifact`, and `actions/deploy-pages` actions. It uses GitHub's built-in token and narrowly scoped Pages/OIDC permissions; no custom token or client-side secrets are required. Manual runs are also enabled. See [GitHub's custom Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

Publishing serves the application, not a shared database: visitors' projects are not uploaded or shared. To move an existing plan from localhost to the hosted app, use **Export project** locally, open the Pages URL, then **Import** the JSON file. The two addresses have separate browser storage. Hosted access requires downloading the site; local development can still run without an internet connection.

## Plan a space

- Start with the 100 × 100 cm room. Add square, rectangular, or L-shaped rooms with **+ Add a room**. Longer preset sides span multiple 100 cm segments.
- Dragging and drawing are continuous by default, with **Grid → Off · free**. Optional grids are **1 mm**, **1 cm**, **5 cm**, and **10 cm**. Fractional positions are retained when saving, reloading, and exporting. Exact numeric fields accept decimal measurements without rounding the saved position to a grid.
- Use the drawing tool to click a custom outline. Click the first point or **Finish room** to close it. Enter also finishes; Backspace removes the last point; Escape cancels.
- Arrow keys nudge selected objects, walls, corners, and openings while the plan has focus. With the grid off, a normal nudge is 1 cm; **Shift + arrow key** moves 1 mm. With a grid selected, normal nudges follow that grid. Hold Alt while dragging to bypass automatic wall alignment.
- In **2D**, drag the floor to move a room and its appliances together. A translucent preview follows the current grid setting. Release to place the room in one undoable edit, or press Escape to cancel. For exact placement, enter **Plan position X** and **Plan position Y** in the side panel.
- Drag near another room to snap opposing horizontal or vertical wall faces flush. The highlighted edge shows where the walls meet. Hold **Alt** to bypass wall snapping. A red outline warns when floor areas overlap, and you can still drop the room there.
- In **2D**, drag a wall perpendicular to its length, or drag a corner freely. The outline stays connected. Invalid crossing or collapsed outlines are rejected. Select a wall and enter its exact length in the side panel. Axis-aligned wall edits preserve matching coordinate groups; arbitrary angled walls move the endpoint and update adjoining walls.
- Wall height starts at **250 cm**, thickness at **15 cm**. These are editable starting values, not building standards. Measurements follow wall centre lines; the displayed area is the polygon area, not net usable area after wall thickness.
- Switch to **3D** for an orthographic cutaway. Drag the background or use the orbit buttons to rotate. The side panel can show full-height walls. Both views use the same room and appliance data.
- Add a fridge, dishwasher, oven, washing machine, table, chair, or custom object from the catalog or **Add object** in the inspector. The catalog shows width × depth × height in cm before placement. Each chair is a separate object. All dimensions, rotation, position, product links, and descriptions remain editable.
- The four appliance presets use automatic wall alignment. Tables and chairs start with free placement using the current grid setting. Change **Automatic wall alignment** in an object's inspector to enable or disable it, or hold **Alt** during an aligned drag to bypass it. Older saved objects retain automatic alignment. Footprints outside the room and objects taller than the room produce warnings.
- Automatic alignment uses the object's edge to detect a nearby interior wall face, then rotates and places it flush. Straight walls made of several collinear segments behave as one snapping span, so an object can straddle a segment join. Corners remain separate, and wall IDs and attached openings are preserved.
- Preset sizes are editable starting values. The dishwasher starts at 60 × 60 × 84.5 cm, based on the dimensions listed for the [Bosch SMS6ZCI00G](https://www.bosch-home.co.uk/customer-service/SMS6ZCI00G/38). The furniture presets start at 118 × 74 × 74 cm for a table and 41 × 47 × 90 cm for a chair.
- Product references are stored as entered. This version does not fetch product pages, infer sizes from links/descriptions, or import real 3D models. Placeholders are dimensioned cuboids.
- Add doors and windows from **Doors and windows** in room properties. Choose a wall, then **Add door** or **Add window**. The inspector edits the wall, width, height, and offset from its starting corner. Windows have an editable sill height; doors have hinge and inward/outward swing settings. Default sizes are editable planning values, not building standards.
- Select an opening in the plan or inspector list. Drag it along its wall in 2D, or use arrow keys while the plan has focus; Shift uses 1 mm steps. Delete removes the selected opening, and Undo restores it. Openings keep their wall attachment when the room moves or its shape changes. Overlapping openings and wall/height edits that would make them stop fitting are rejected.
- The 2D plan shows door swings and window lines. The 3D view cuts actual gaps in the walls and shows open door leaves and window panes. Front cutaway walls also clip openings; use **Full wall height** to inspect the complete wall.
- Connect rooms logically and set their plan coordinates. New rooms are positioned beside the chosen room. Connections remain metadata and dashed links. An opening cuts only its own room's wall: adjoining rooms need matching openings on both walls. Shared-wall merging, automatic doorway pairing, and movement collision are not implemented.
- Open **Projects** to create an empty named plan, open a saved plan, or **Save current as new** to make an independent copy. Rename the open plan using the project-name field in the header. Opening another project starts a fresh undo history.
- Each project autosaves separately in this browser. **Restore previous save** recovers its previous successful autosave and keeps the replaced plan as the next recoverable save. The original single-project save is carried into the library on first launch. Conflicting edits from another tab are detected when saving, and **Save current as new** can preserve your version.
- **Export project** downloads the open plan as a JSON backup. **Import** replaces the open plan and supports Undo. Storage is specific to the browser and address (including port). Clearing browser data removes local projects and their previous saves.
- Undo/redo supports the most recent 60 edits during the current session. Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z redoes.

Saved plans now use format version 2, with stable wall IDs and attached openings. Earlier version 1 projects open as upgraded copies, and their saved previous versions remain recoverable. New exports require this version of Roomform; older app versions cannot read version 2 files.

First-person walkthrough, multiple floors, and imported 3D models are deferred.

## Checks

```sh
npm test
node --check app.js
```

Geometry tests cover room shapes, wall resizing, wall-face snapping, interior overlap (including concave outlines), appliance fit, and import compatibility for older objects and the wall alignment setting. The app serves only its public files; exported projects stay on the user's device.

Project-storage tests cover migration, separate projects, previous-save restoration, concurrent-tab conflicts, failed writes and retries, and damaged saved plans.

Opening tests cover version 1 upgrades, stable attachments, angled walls, both polygon windings, invalid dimensions, overlap and transom cases, wall resizing, solid wall partitioning, 2D/3D rendering, and restoring version 1 and version 2 saves.

3D visibility tests reproduce the corner-appliance overlap bug and compare rendered face ordering against an independent per-pixel depth reference through a full orbit, for cutaway/full-height walls and both polygon windings. They also cover split-face boundaries, raised wall sections, and selectable door/window markup.

Wall-alignment tests reproduce the recorded 118 cm table failure on split 100 cm walls and cover footprint-edge capture, collinear joins across the polygon closure, angled walls, reverse winding, concave corners, and preserved wall IDs.

Static-site tests build the public files, verify the browser module dependency graph, check asset URLs and home-link behavior under `/LearnEAI-project/`, and confirm both domain-root hosting and exclusion of local tools/backups. They use temporary loopback HTTP servers. `node --test` is equivalent to `npm test`.
