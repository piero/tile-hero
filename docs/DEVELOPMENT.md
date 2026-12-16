# Developer guide

How to run, test and change Tile Hero. For how the pieces fit together, read the
[technical overview](TECHNICAL.md) first.

## Requirements

- Node.js 20.19+ or 22.12+ (required by Vite 8) and npm.
- For the desktop app: the [TinyJS](https://tinyjs.app/) CLI (macOS; Windows and Linux in
  beta).

## Run it

```sh
npm install
npm run dev          # web app on http://127.0.0.1:5173, with hot reload
```

The web app keeps the project in the browser's `localStorage`. To start clean, click
**New**, or clear the site's data (DevTools → Application → Storage → Clear site data).

| Command | What it does |
|---|---|
| `npm run dev` | development server |
| `npm run build` | static site in `build/` |
| `npm run preview` | serves `build/` to check a build |
| `npm test` | unit tests (Vitest) of `src/core` |
| `npm run check` | type check: Svelte components and app code (`svelte-check`), config (`tsc`) |

The site is built into `build/`, not Vite's usual `dist/`, because `dist/` is where TinyJS
puts the desktop app, and a web build would empty it.

### Desktop app

```sh
tinyjs dev           # runs the app against the Vite dev server (npm run dev)
tinyjs build         # builds the app into dist/ (add --dmg for a disk image)
```

Configuration is in `tinyjs.json`; the backend is `tiny/backend/main.ts`, which TinyJS
bundles with esbuild. The backend runs in txiki.js, not Node: check its APIs against the
txiki.js runtime that ships with TinyJS (`~/.tinyjs/bin/tjs run script.js`), not against
Node's. For example, `tjs.readFile` always returns bytes.

The macOS **About** panel shows the app name and icon, the version from `tinyjs.json` and
the text in `assets/Credits.html` (only in a built app, not in `tinyjs dev`).

### Releases

Versions follow [semantic versioning](https://semver.org) and each release is a Git tag
`vX.Y.Z`. On `main`, with everything committed:

```sh
npm run release -- patch    # 0.1.0 → 0.1.1: fixes only
npm run release -- minor    # 0.1.0 → 0.2.0: new features
npm run release -- major    # 0.1.0 → 1.0.0: breaking changes (e.g. the file format)
npm run release -- 0.3.0    # or an exact version
git push --follow-tags      # publish the commit and the tag
```

Pushing the tag starts the **Release** workflow (`.github/workflows/release.yml`) on GitHub
Actions. It checks that the tag matches `package.json`, runs the type check and tests,
builds the desktop app on GitHub's macOS, Windows and Linux machines and publishes a GitHub
release with:

- `Tile-Hero-macos.dmg`: one app for Apple Silicon and Intel Macs
  (`tinyjs build --universal --dmg`);
- `Tile-Hero-windows.zip`: the portable Windows app (`tilehero.exe` and `launcher.exe`,
  from `tinyjs build`);
- `Tile-Hero-linux-x86_64.tar.gz` and `Tile-Hero-linux-arm64.tar.gz`: the portable Linux
  app (`tilehero`, `launcher` and `icon.png`, from `tinyjs build` on Ubuntu 24.04). It runs
  in the system WebKitGTK 4.1, which users install themselves.

The names carry no version (the release title does), so the download links in the README,
`releases/latest/download/<name>`, always fetch the newest release.

The builds are unsigned, so macOS asks users to allow the app in System Settings → Privacy
& Security, and Windows shows a SmartScreen warning; the release notes explain both.
Signing needs an Apple Developer ID (and notarization) and a Windows code-signing
certificate, stored as repository secrets. The workflow pins the TinyJS version
(`TINYJS_VERSION`); update it there when upgrading TinyJS locally. To try the builds
without releasing, run the workflow by hand (Actions → Release → Run workflow) and
download them from the run's artifacts. Windows and Linux support in TinyJS is in beta,
and those apps are tested only by hand.

`npm run release` is `npm version`: it refuses to run with uncommitted changes, sets the
version in `package.json` and `package-lock.json`, runs `scripts/sync-version.mjs` to copy
it into `tinyjs.json` (where the desktop app reads it), then commits "Release X.Y.Z" and
tags it `vX.Y.Z`. Don't edit the version by hand. To undo a release that hasn't been
pushed: `git tag -d vX.Y.Z && git reset --hard HEAD~1`.

### Betas

A beta is a release with a pre-release version, made from any branch, so it can be tried
without touching `main`:

```sh
npm run release -- 1.2.0-beta.1                  # the first beta of 1.2.0
npm run release -- prerelease --preid beta       # the next: 1.2.0-beta.1 → 1.2.0-beta.2
git push --follow-tags                           # pushes the branch and the tag
```

The workflow publishes it as a GitHub pre-release: `releases/latest/` and the README links
skip it, so only people who download it from the releases page get it. Versions are
ordered by [semantic versioning](https://semver.org): `1.2.0-beta.1` < `1.2.0-beta.2` <
`1.2.0`. When it is ready, `npm run release -- minor` on `main` makes `1.2.0`.

## Code structure

```
src/
  main.ts                  mounts App.svelte; follows the system's light or dark setting
  globals.d.ts             type of __APP_NAME__ (the product name, from tinyjs.json)
  App.svelte               header: tabs, undo/redo, new/open/save, language; error bar
  app.css                  global styles and colour tokens (light/dark)
  core/                    pure TypeScript: no DOM, no words of the interface
    geometry.ts            vectors, areas, point in polygon, boolean operations (polygon-clipping), border band
    model.ts               the project: tiles, rooms, surfaces, zones, grids, variants; example project
    rooms.ts               room outlines (sides, angles, presets), walls made from the sides
    variants.ts            room variants: switching, copying, a room as it is with a variant
    alcoves.ts             finds a room's alcoves; border regions, filling them or not
    extend.ts              continues a drawing made by hand when its grid moves
    grid.ts                patterns as lattices: straight, offset, herringbone, hexagonal; cells with stable keys
    layout.ts              zones clipped to the surface; whole, cut and empty cells
    motifs.ts              motifs repeated over a grid (Flowers, Flowers with centre)
    space.ts               where each surface is in 3D (floor, walls seen from inside)
    count.ts               counting: whole tiles, pieces, offcut reuse, waste, boxes
    core.test.ts           tests
  ui/                      Svelte 5 interface
    i18n.svelte.ts         English and Italian strings, units in use; names of shapes, patterns, surfaces
    state.svelte.ts        open project, selection, undo/redo, saving, unsaved changes
    storage.ts             localStorage and files in the browser; files on disk in the desktop app
    view.svelte.ts         coordinates (cm, y up) ↔ pixels, zoom and pan; lengths and areas as shown
    Canvas.svelte          SVG drawing area with zoom and pan
    Handles.svelte         draggable vertices of a polygon
    Num.svelte             number field with a unit; lengths in cm or inches
    TileIcon.svelte        a tile drawn to scale
    TileLibrary.svelte     tile library
    Rooms.svelte           rooms, their variants and surfaces (sidebar)
    RoomEditor.svelte      a room's shape
    SurfaceEditor.svelte   a surface's layout: zones, palette, grid, motifs, openings, counts
    Summary.svelte         summary and shopping list: overall, per room, variants compared
    PurchaseTable.svelte   the shopping list table
    Tour.svelte            the tutorial: steps that highlight elements marked data-tour="…"
    Toggle3D.svelte, Lazy3D.svelte  2D/3D switch; the 3D view loaded on demand
    View3D.svelte, scene3d.ts       3D view (Three.js)
tiny/backend/main.ts       TinyJS backend (txiki.js, not Node): reads and writes the project file
tinyjs.json                desktop app configuration
scripts/sync-version.mjs   copies the version into tinyjs.json on release
assets/                    app icon (master) and About panel text (desktop)
public/                    files served as they are (icon for the web page)
```

## Testing

- **Unit tests** (`npm test`) cover `src/core`: geometry, grids, layouts and counts,
  room shapes, walls, motifs, 3D frames and variants. Add a test with every change to
  `src/core`, especially to the layout and the counting, where small changes have
  far-reaching effects.
- **Type check** (`npm run check`) must report 0 errors and 0 warnings.
- **In the browser:** there are no automated UI tests yet. Check UI changes by hand, in
  both languages.
- **Desktop app:** build it and open it; for backend changes, check reading and writing a
  project, and **Save as…** / **Open…**.

Before opening a pull request, run:

```sh
npm test && npm run check && npm run build
```

## Conventions

- **Keep `src/core` pure.** No DOM or browser APIs there, and no words of the interface:
  the core describes things with codes (a shape, a pattern, the side a wall stands on)
  and the UI names them. Where the core has to write a name into the project (the example
  project, a new variant), the UI passes it in.
- **Every user-facing string goes in `src/ui/i18n.svelte.ts`**, in both English and
  Italian. Write lengths' units as `{u}` and areas with `area()`, never "cm" or "m²". The
  type check fails if the Italian dictionary misses a key, or if code uses a
  key that doesn't exist. Counts use `tn()`, with a `.one` form of the key for 1.
- **Names the user gives are data.** Rooms, zones, variants, openings and tiles are named
  in the language in use when they are created, and are not translated afterwards.
- **Don't hard-code the product name.** It lives only in `tinyjs.json` (`"title"`): Vite
  injects it as `__APP_NAME__` and into `index.html` (`%APP_NAME%`). Internal identifiers
  (storage keys `tilehero.project`, `tilehero:lang`, app id `org.tilehero.app`, the
  `.tilehero` extension) must not change with a rename: changing them makes users lose
  their projects or settings.
- **Keep the file format compatible.** `normalizeProject` fills in what older files lack;
  extend it when the model changes, rather than breaking old projects.
- **Import Three.js only in the 3D view** (`Lazy3D.svelte` loads `View3D.svelte`
  dynamically), so it stays out of the initial download.
- **The icon** has one master, `assets/tile-hero.png` (1024 px, transparent corners),
  used by the desktop app. After changing it, regenerate the web copy:
  `sips -Z 256 assets/tile-hero.png --out public/tile-hero-256.png`.
- **Never write the user's file without being asked.** Only Save and Save as… write it;
  everything else (new, example, open, undo) changes the project in memory only.
- **Never report a failed save as saved.** Writes must throw on failure; the project then
  keeps its unsaved changes and the error bar says why.
- Match the style of the surrounding code: 2-space indentation, single quotes, short
  comments that explain why rather than what. There is no formatter configured yet.

## Contributing

Contributions are welcome, from code to translations.

1. Open an issue to discuss bigger changes before writing code.
2. Fork, create a branch, make the change with tests, and check it as described above.
3. Open a pull request explaining what changes for users and how you tested it.

By contributing you agree that your contribution is licensed under the GPL-3.0-or-later,
like the rest of the project.

- **Translations:** a new interface language means a new dictionary in
  `src/ui/i18n.svelte.ts` and an entry in `LANGS`.
- **Build output:** `build/`, `dist/` and `.build/` (TinyJS) are not committed.
