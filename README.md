<p align="center"><img src="public/tile-hero-256.png" alt="" width="160"></p>

# Tile Hero

Plan floor and wall tiling room by room, and work out how many tiles to buy.

- **Tile library**: shape (square, rectangular, hexagonal), size, colour, thickness, brand,
  model and pieces per box.
- **Rooms** of any shape: drag the corners, or type each side's length and each corner's
  angle. Every side is also a wall, rectangular or of any shape (attics, sloping walls).
- **Layouts**: divide each floor or wall into zones (a border, a centre, zones you draw),
  each with its own grid: straight, offset, herringbone or hexagonal, rotated and moved as
  you like. Colour the cells with tiles from the library; cells at the edges, around
  doors and windows and between zones are cut.
- **Motifs**: hexagon flowers over a whole zone, in two or three colours.
- **3D view** of the room, with the tiles' thickness and the joints.
- **Variants**: several ways to tile the same room, compared side by side.
- **Shopping list**: whole tiles, cut pieces, the tiles the cuts come from (reusing
  offcuts), waste and boxes to buy, for the whole house and room by room.
- Interface in **English and Italian**, with **metric or imperial** units.
- Free software (GPL v3).

## Choose how to use it

| | Where your project is kept | Good for |
|---|---|---|
| **Desktop app** (macOS; Windows and Linux in beta) | `.tilehero` files, wherever you save them | real projects |
| **Website** (any modern browser) | inside the browser, until you export it | trying it out |

Download the latest desktop app
[![latest release](https://img.shields.io/github/v/release/piero/tile-hero?label=)](https://github.com/piero/tile-hero/releases/latest):

- [**macOS**](https://github.com/piero/tile-hero/releases/latest/download/Tile-Hero-macos.dmg) (Apple Silicon and Intel)
- [**Windows**](https://github.com/piero/tile-hero/releases/latest/download/Tile-Hero-windows.zip) (beta)
- **Linux** (beta): [x86_64](https://github.com/piero/tile-hero/releases/latest/download/Tile-Hero-linux-x86_64.tar.gz)
  or [ARM](https://github.com/piero/tile-hero/releases/latest/download/Tile-Hero-linux-arm64.tar.gz)

Older versions and what changed in each are on the
[releases page](https://github.com/piero/tile-hero/releases).

**macOS:** open the `.dmg` and drag Tile Hero to Applications. The app isn't signed by
Apple yet, so the first time you open it macOS says *"Tile Hero.app" Not Opened: Apple
could not verify…*. Click **Done** (not Move to Bin), then either:

- open System Settings → Privacy & Security, scroll down to *"Tile Hero.app" was
  blocked*, click **Open Anyway** and confirm with your password; or
- in Terminal, take the app out of quarantine:

  ```sh
  xattr -dr com.apple.quarantine "/Applications/Tile Hero.app"
  ```

After that it opens normally. Each new version you download needs this once again.

**Windows:** unzip it anywhere and run `tilehero.exe` (keep `launcher.exe` next to it). If
Windows says it protected your PC, click **More info → Run anyway**.

**Linux:** unpack it anywhere and run `tilehero` (keep `launcher` and `icon.png` next to
it). It needs WebKitGTK 4.1: `sudo apt install libwebkit2gtk-4.1-0` on Debian/Ubuntu 24.04
or newer.

To run the website on your own computer, see the [developer guide](docs/DEVELOPMENT.md).

## How to use it

**Tutorial** (next to the page tabs) walks you through the app in a minute; it is best
with the **Example** project open.

The language and the units (metric: cm and m²; imperial: inches and ft²) are chosen at
the top right. With imperial units, lengths can be typed as `5' 3 1/2"`, `63.5` or `3/16`. The **?**
icons explain what is next to them when you hover over them.

1. **Tile library**: add the tiles you can buy. Two tiles of the same shape and size can
   share a grid, for example in different colours. **Export library…** saves them in a
   `.tilelib` file; **Import tiles…** adds the tiles of a `.tilelib` file or of another
   project to this one, so you can reuse them across projects.
2. **Add a room** (＋ at the top left) and in **Shape and size** give it its shape:
   Rectangle or L-shaped, then drag the corners (they snap to whole centimetres or inches, and to
   their neighbours; hold Alt to move them freely), add a corner with **+** in the middle
   of a side, delete one with a double click. In the table, type lengths and angles:
   changing a side moves the following corners up to the first parallel side, so a
   rectangle stays a rectangle.
3. **Add the surfaces** to tile, one at a time: **+ Add surface…** under the room offers
   the floor and a wall for each side. A wall can have its own height or any shape.
4. **Add the zones** of the surface: **+ Centre** (lies under the others and covers what
   they leave), **+ Border** (a strip along the edge, above the others), **+ Drawn zone**
   (you drag its corners). For a border of squares around hexagons: a Centre and a
   Border. A border of straight rows is laid along each wall: its rows are whole across it
   on every side, the corners are whole, and the tiles between them are centred on the wall. If the room has alcoves, **Fill alcoves** makes the border cover them and run
   straight across their openings, up to the depth you set. The eye next to a zone hides it from the drawing and the 3D view, and the zones
   below spread over its area; it still counts in the shopping list.
5. **Choose the zone's tiles** from the library. The first one sets the shape and size,
   and the zone's grid appears, empty; after that only tiles of the same shape and size
   can join, in other colours. They are the zone's palette. **⇄** next to a tile replaces it
   with another one wherever the zone uses it, keeping the drawing.
6. **Colour the grid**: pick a tile of the palette (in the panel or in the bar over the
   drawing) and click or drag over the cells. The eraser ∅ leaves a cell empty; **Fill the
   zone** covers it all. Clicking a cell of another zone switches to that zone.
   Turn off **Highlight zone** over the drawing to see every zone in its real colours,
   without the others dimmed.
   **Motifs**: with two or more hexagonal tiles in the palette, **Flowers** lays rings of
   6 petals around a centre over the whole zone; with three or more, **Flowers with
   centre** gives the centres a third colour. Clicks on cells correct the motif.
7. **Laying and grid** (at the bottom of the zone): pattern, offset, rotation, joint width
   and origin. **✥ Move grid** drags it on the drawing; coloured cells move with it, and
   the cells that come into view continue your pattern. If the drawing doesn't repeat,
   they take the tile of the nearest cell.
8. **Openings and obstacles**: doors, windows, a shower tray… are not tiled. Drag them on
   the drawing or type their size and position. In 3D, doors show as wood, windows as
   glass, other openings as empty, and obstacles on the floor as low white blocks.
9. **2D | 3D** (top left of the editor): the room in 3D. Drag to turn, scroll to zoom,
   right-drag or Shift-drag to move; the walls on your side hide themselves. **Only
   &lt;surface&gt;** shows the open surface alone, face on.
10. **Variants**: in the room's **Variants** section, ⧉ creates a variant copying the
    active one, ＋ an empty one, ✕ deletes the active one; double-click a variant to
    rename it. All variants share the room's shape, walls and openings; they differ in
    which surfaces are tiled and how.
11. **Summary**: what to buy, with adjustable waste and offcut reuse: first for the whole
    project, then room by room, with each surface and the m² of each tile. A room with
    several variants shows them side by side (**Compare variants**); click one to see its
    details, **Make active** to choose it for the overall total. **Print** it to take to
    the shop.

Mouse wheel or trackpad pinch: zoom. Drag the background (or hold Space): move the view.
⌘Z / ⇧⌘Z (Ctrl on Windows and Linux): undo and redo.

### How tiles are counted

- A cell entirely inside its zone is a **whole** tile.
- A cell cut by an edge is a **piece**. Each piece needs a tile, unless, turned by the
  tile's symmetries (180° for rectangles, 90° for squares, 60° for hexagons) and set
  against an edge or the other pieces, it fits in what is left of a tile already cut.
  Offcuts are reused across the surfaces of a room, and across rooms in the overall
  total. It is an estimate: it ignores the width of the saw cut and the order of the cuts.
- **Waste** (10% by default) is added and rounded up, then the boxes are worked out.
- The area of each tile is the area its tiles cover, without the joints.

### Save, share and back up

Nothing is saved until you click **Save** (⌘S). Next to the buttons you see the project's
name and, if it has any, *Unsaved changes* (also a • in the window's title).

| To | Use |
|---|---|
| keep your changes | **Save** (⌘S): on the desktop, to the project's file (the first time, it asks where); on the website, in the browser's storage |
| save a copy, or send it to someone | **Save as…** (desktop, ⇧⌘S: the app goes on saving to the copy) or **Export** (website: downloads a `.tilehero` file) |
| open a project | **Open…** (desktop, or double-click a `.tilehero` file) or **Import…** (website) |
| start again | **New**, or **Example** for a bathroom (two variants, tiled walls with a window, a door and a sloping ceiling) and an L-shaped kitchen. Neither is saved anywhere until you save it. |

New, Example and Open ask before discarding unsaved changes, and so does quitting the
desktop app with ⌘Q, or leaving the website. If the desktop app closes some other way
(its window's close button, logging out), it keeps the unsaved changes aside and offers
them again the next time it opens. **Quit Without Saving**, in the application menu,
drops the unsaved changes and quits without asking.

In the browser, the project lives in the site's storage: it is lost if you clear the
browser's data or use a private window. Export it now and then.

Names you give (rooms, zones, variants, tiles) stay as you wrote them when you change the
interface language.

## More

- [Technical overview](docs/TECHNICAL.md): architecture, geometry, counting, file format,
  distribution.
- [Developer guide](docs/DEVELOPMENT.md): running, testing, releasing, code structure,
  contributing.

## Licence

Tile Hero is free software under the [GNU General Public License v3.0 or later](LICENSE).
Projects you make with it are yours and are not covered by the GPL.
