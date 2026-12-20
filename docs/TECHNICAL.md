# Technical overview

How Tile Hero works: the architecture, the geometry behind layouts and counts, the file
format, storage and distribution. For running and changing the code, see the
[developer guide](DEVELOPMENT.md).

## Architecture

A single-page app in Svelte 5 and TypeScript, built with Vite. The same page runs in a
browser and in the desktop app, where TinyJS shows it in the system webview and a small
backend reads and writes the project file.

- **`src/core`** is pure TypeScript: the model, the geometry, the layout of each surface
  and the counting. It has no DOM and no interface words, and is covered by unit tests.
- **`src/ui`** holds the Svelte components, the application state (open project, undo and
  redo, unsaved changes), storage, and the translations.
- **`tiny/backend`** is the desktop backend, run by txiki.js.

The whole project is one plain JSON object in a Svelte `$state`. Every change is
serialised after a 350 ms pause: if it differs from the last snapshot, it becomes an undo
step. Undo and redo swap whole snapshots. Nothing is written until the user saves: the
project has unsaved changes while its JSON differs from the one last saved or opened.
Opening a project, or starting a new one, starts a new undo history.

Layouts are computed from the model on demand (`computeLayout`) and never stored. A
surface's counts are computed after a short pause, so painting stays responsive on large
surfaces.

## Model

Lengths are in centimetres with y pointing up (tile thickness in millimetres). On a wall,
x runs from the wall's left end as seen from inside the room and y is the height above
the floor.

- A **tile** has a shape (square, rectangle, regular hexagon), a size, a colour and what
  is needed to buy it (brand, model, pieces per box).
- A **room** has an outline (vertices with stable ids), a wall height, a floor and one
  wall per side. A wall is tied to the id of the vertex its side starts from, so it keeps
  its layout when vertices are added or moved. A wall is a rectangle (the side's length
  × its height) or a polygon drawn by hand.
- A **surface** (the floor or a wall) is tiled or not, and has **zones** and **holes**
  (doors, windows, obstacles: rectangles that are not tiled).
- A **zone** has a region (the whole surface, a border band of a given width, or a drawn
  polygon), a grid, a palette of compatible tiles (same shape and size), a fill tile, an
  optional motif and the cells painted one by one. Later zones lie on top of earlier ones.
- A **variant** is one way to tile a room. The surfaces hold the active variant's tiling
  (which surfaces are tiled, and their zones); the other variants keep theirs by surface
  id. Switching swaps them, so the rest of the code only ever sees the active variant;
  `withVariant` gives a copy of the room as it is with another variant, for the summary.

## Grids

Each pattern is a **lattice**: a motif of one or more tiles repeated along two vectors.
Straight and offset patterns have one tile per motif; herringbone has two, one turned by
90°; hexagons are pointy-top, on a triangular lattice. The joint width is part of the
vectors. The grid is turned and moved by its rotation and origin.

`cellsIn` returns the cells of the lattice that touch an area. A cell's key is
`i,j,m` (lattice point and tile of the motif), which doesn't depend on the grid's
position: painted cells keep their colour when the grid is moved or turned, and motifs are
functions of the key.

When the grid moves, turns or changes joint width, cells with no colour of their own come
into view. `drawingExtender` (`extend.ts`) colours them to continue a drawing made by hand:

- `findRepeat` tries every sublattice up to 72 cells, smallest first, and lets the cells in
  view vote for the tile of each position. The best trades size against exceptions (at most
  10% of cells), and its repeat must be seen in view in two directions.
- A motif under the drawing doesn't count when the drawing painted over it repeats.
- If nothing repeats, a new cell takes the tile of the nearest cell in view. Over a motif, it
  is the nearest in the same place of a flower: a motif painted to fade into a plain colour
  keeps both its flowers and its fade.
- Cells in view when the move starts, or painted by hand, never change. The added ones are
  listed in the zone's `extended`; once out of view they are worked out again at the next move.

## Layout

`computeLayout` takes a surface and works out, zone by zone from the top:

1. the surface's base: its outline minus the holes;
2. each zone's region (for a border: the outline intersected with strips along each side,
   extended so the corners are mitred; alcoves up to the zone's chosen depth are cut off the
   outline first and go to the border, see `alcoves.ts`), minus the zones above it and clipped to the base;
3. the cells of the zone's grid in that region. A border of straight rows, square to the
   walls (`alongWalls`), has no single grid: each side's strip gets its own rows, from the
   wall inwards, so they are whole across the border. A strip takes the corner it starts
   from, laid from there; the tiles between the corners are centred on the side, on a tile
   or a joint, whichever leaves the larger cuts. Its cells are keyed `w<side>:i,j,0`. What
   the strips leave (a filled alcove) gets the zone's grid. A cell inside the region (tested on its
   bounding box and vertices first, then by clipping) is **whole**; otherwise it is clipped
   and kept as one or more **pieces**;
4. each cell's tile: painted by hand, else the motif's, else the zone's fill; a tile that
   no longer fits the zone's grid (a different shape or size) is ignored.

Hidden zones are left out of the drawn layout, so the zones below fill their area; counts
always use the full layout. Boolean operations on polygons use polygon-clipping.

## Counting

`countTiles` takes the layouts of one or more surfaces and returns, for each tile: the
area laid, the whole tiles, the cut pieces, the tiles the pieces are cut from, the total
with waste, and the boxes.

Pieces are packed into tiles greedily, largest first. A piece goes into a tile already
cut if, turned by one of the tile's symmetries (180° for rectangles, 90° for squares, 60°
for hexagons) and placed against an edge of the tile or of an earlier piece, it lies
inside the tile without overlapping the pieces already taken from it. Otherwise it takes a
new tile. It is an estimate: the width of the saw cut and the order of cutting are
ignored. Offcut reuse can be turned off; then each piece takes a tile.

The summary counts each room's surfaces together (offcuts reused within the room), and
all rooms together for the overall total (offcuts reused across rooms), which can
therefore be lower than the sum of the rooms. Waste is a percentage added and rounded up.

## 3D view

Three.js, loaded only when the 3D view is first opened. `space.ts` places each surface
in the room (floor at y = 0, walls standing on their side, facing inside). `scene3d.ts`
builds, per surface, a plaster base, a recessed joint layer and the tiles, extruded to
their thickness and merged into one mesh per colour. Surfaces not tiled show as plaster.
Walls whose inside faces away from the camera are hidden, so the room is always seen from
inside.

## File format

A project is a `.tilehero` file: UTF-8 JSON of the `Project` type in `src/core/model.ts`
(`version: 1`), with the tiles, the rooms and the settings (waste, offcut reuse). A tile
library on its own is a `.tilelib` file: `{ "kind": "tilehero-tiles", "version": 1,
"tiles": [...] }`. Importing tiles (`mergeTiles`) adds new ones, gives a tile with the
same id (from the same library) the library's details, and leaves out identical ones; it
also takes the tiles of a `.tilehero` project. Ids
are random strings. `normalizeProject` reads older files: it fills in fields added later
(for example, variants) and refuses files that are not projects.

## Storage

- **Browser:** **Save** writes the project to `localStorage` under `tilehero.project`.
  **Export** downloads it as a `.tilehero` file; **Import…** reads one. Leaving the page
  with unsaved changes triggers the browser's `beforeunload` warning.
- **Desktop app:** the project is a file. **Save** writes it (asking where, the first
  time); **Save as…** writes a copy and goes on saving there; **Open…**, or a file opened
  from Finder or the Dock (`onOpenFiles`), switches to another file. The path is
  remembered in TinyJS's store (`projectPath`) and reopened at launch (older versions'
  `~/Documents/TileHero/Project.tilehero` or `Progetto.tilehero` if none). The backend
  writes to a temporary file and renames it, so a failed write never leaves half a
  project.
- **Quitting the desktop app:** TinyJS has no hook to veto a quit. The app adds its own
  Quit item with ⌘Q to the application menu, above the stock one, so the shortcut reaches
  it first; it asks to save unsaved changes before calling `tiny.quit()`. The stock Quit
  item (clicked with the mouse), the window's close button and logging out still quit
  directly. A Quit Without Saving item below it clears the kept changes
  (`discardAndQuit`) and quits.
- **Unsaved changes on the desktop:** since a quit can't always be stopped, every undo step with
  unsaved changes is also written to `Unsaved.tilehero` in the app's data folder (with
  the project's path and the time), and removed when the changes are saved or discarded.
  At launch, if it is there, it replaces the project read from disk, still unsaved.
- The interface language is remembered in `localStorage` (`tilehero:lang`); by default it
  follows the browser's language (Italian if it is Italian, English otherwise).
- So are the units (`tilehero:units`, metric by default). They only change what is shown
  and typed: the project is always in centimetres, whatever the units.

## Distribution

### Website

`npm run build` writes a static site to `build/` with relative paths (Vite `base: './'`),
so it can be served from any host and any sub-path, such as GitHub Pages. There is no
server code and nothing is uploaded. Changing the site's address later leaves users'
browser storage behind at the old one; they can move it with **Export** and **Import…**.

### Desktop app (TinyJS)

`tinyjs.json` configures the app (its name in `"title"`, which the web build also reads;
id `org.tilehero.app`; icon `assets/tile-hero.png`; `version`, set by `npm run release`), the
frontend (`npm run build`, served from `build/`), the backend (`tiny/backend/main.ts`)
and the `.tilehero` file type.

- The About panel shows the version from `tinyjs.json` and the text of
  `assets/Credits.html`.
- `tinyjs build --dmg` produces a `.dmg` in `dist/`; release builds use `--universal` to
  run on both Apple Silicon and Intel. It is signed ad-hoc, so macOS warns about an
  unidentified developer.
- Releases are built by GitHub Actions when a version tag is pushed: see
  [Releases](DEVELOPMENT.md#releases).
- Windows and Linux builds (beta in TinyJS) are portable folders; Linux needs the system
  WebKitGTK 4.1.

## Licences

The app is GPL-3.0-or-later. Its dependencies (Svelte, Three.js, polygon-clipping) are
under the MIT licence, compatible with the GPL.
