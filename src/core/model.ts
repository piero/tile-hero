// The project: tile library, rooms and their surfaces. Plain JSON-serialisable data.
// Lengths are in centimetres (tile thickness in millimetres), angles in degrees.

import type { Vec } from './geometry';
import type { Motif } from './motifs';

export type TileShape = 'square' | 'rect' | 'hex';

export interface Tile {
  id: string;
  name: string;
  shape: TileShape;
  /** Side of a square, width of a rectangle, side of a regular hexagon. */
  width: number;
  /** Height of a rectangle (ignored for the other shapes). */
  height: number;
  color: string;
  /** Millimetres. */
  thickness: number;
  brand: string;
  model: string;
  perBox: number;
}

export type Pattern = 'straight' | 'offset' | 'herringbone' | 'hex';

export interface Grid {
  /** The tile the grid is built on: its shape and size are those of every tile of the zone. */
  tileId: string;
  pattern: Pattern;
  /** Row offset of the offset (running bond) pattern, as a fraction of a tile. */
  offset: number;
  rotation: number;
  /** Grid origin, from the bottom-left corner of the surface's bounding box. */
  originX: number;
  originY: number;
  /** Joint width. */
  grout: number;
}

/** A border can fill the room's alcoves up to a depth (`alcoves`, in cm), instead of following their walls. */
export type ZoneRegion = { kind: 'all' } | { kind: 'border'; width: number; alcoves?: number } | { kind: 'polygon'; points: Vec[] };

export interface Zone {
  id: string;
  name: string;
  region: ZoneRegion;
  grid: Grid;
  /** The zone's palette: tiles of the same shape and size, in different colours. */
  tiles: string[];
  /** Tile of the cells not painted one by one ('' = left empty). */
  fill: string;
  /** Pattern over the whole zone, under the cells painted one by one. */
  motif?: Motif | null;
  /** Cells painted one by one: cell key → tile id ('' = left empty). */
  paint: Record<string, string>;
  /** Keys of `paint` added to continue the drawing when the grid moved, not painted by hand. */
  extended?: string[];
}

/** What a hole is, for the 3D view: a door, a window, an opening left empty (walls), or
 *  something standing on the floor (shower tray, kitchen island…). */
export type HoleKind = 'door' | 'window' | 'opening' | 'obstacle';

/** A rectangular part of a surface that is not tiled: door, window, shower tray… */
export interface Hole {
  id: string;
  name: string;
  kind: HoleKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Surface {
  id: string;
  /** Added to the room's surfaces to tile. */
  enabled: boolean;
  /** Later zones lie on top of earlier ones. */
  zones: Zone[];
  holes: Hole[];
}

export interface Wall extends Surface {
  /** Id of the room vertex the wall's edge starts from. */
  edge: string;
  /** Tiled height, or null for the room's. */
  height: number | null;
  /** Shape drawn by hand, or null for the rectangle given by the edge and the height. */
  outline: Vec[] | null;
}

export interface Vertex {
  id: string;
  x: number;
  y: number;
}

/** What a variant changes in a surface: whether it is tiled, and how. */
export interface Tiling {
  enabled: boolean;
  zones: Zone[];
}

/**
 * One way to tile the room. The room's shape, walls and openings are shared; the surfaces
 * hold the tiling of the active variant, and the other variants keep theirs here, by
 * surface id (the active variant's own record is left empty).
 */
export interface Variant {
  id: string;
  name: string;
  tiling: Record<string, Tiling>;
}

export interface Room {
  id: string;
  name: string;
  /** Floor outline, as seen from above. */
  points: Vertex[];
  wallHeight: number;
  floor: Surface;
  walls: Wall[];
  variants: Variant[];
  /** Id of the active variant: the one being edited and bought. */
  variant: string;
}

export interface Settings {
  /** Extra tiles for breakage and mistakes, in percent. */
  waste: number;
  /** Estimate cut pieces taken from the offcuts of other cuts. */
  reuseOffcuts: boolean;
}

export interface Project {
  version: 1;
  tiles: Tile[];
  rooms: Room[];
  settings: Settings;
}

let counter = 0;
export function uid(prefix = 'x'): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function patternsFor(shape: TileShape): Pattern[] {
  if (shape === 'hex') return ['hex'];
  if (shape === 'square') return ['straight', 'offset'];
  return ['straight', 'offset', 'herringbone'];
}

/** Width and height of the tile as laid in its own frame (hexagon: pointy-top). */
export function tileSize(t: Tile): { w: number; h: number } {
  if (t.shape === 'hex') return { w: Math.sqrt(3) * t.width, h: 2 * t.width };
  if (t.shape === 'square') return { w: t.width, h: t.width };
  return { w: t.width, h: t.height };
}

export function tileArea(t: Tile): number {
  if (t.shape === 'hex') return ((3 * Math.sqrt(3)) / 2) * t.width * t.width;
  if (t.shape === 'square') return t.width * t.width;
  return t.width * t.height;
}

/** Tiles that can share a grid: same shape and size, so any of them fits any cell. */
export function compatible(a: Tile, b: Tile): boolean {
  if (a.shape !== b.shape) return false;
  const close = (x: number, y: number) => Math.abs(x - y) < 0.05;
  if (a.shape === 'rect') return close(a.width, b.width) && close(a.height, b.height);
  return close(a.width, b.width);
}

/**
 * Whether `to` can take the place of `from` in the zone's palette: it must share the grid
 * with the other tiles. A tile on its own can also change size, as the cells keep their keys.
 */
export function canReplace(zone: Zone, from: string, to: Tile, tiles: Tile[]): boolean {
  if (zone.tiles.includes(to.id)) return false;
  const others = tiles.filter((t) => t.id !== from && zone.tiles.includes(t.id));
  if (others.length) return others.every((t) => compatible(t, to));
  return tiles.find((t) => t.id === from)?.shape === to.shape;
}

/** Puts a tile in the place of another all over the zone: palette, grid, fill, motif, cells. */
export function replaceTile(zone: Zone, from: string, to: string): void {
  const swap = (id: string) => (id === from ? to : id);
  zone.tiles = zone.tiles.map(swap);
  zone.grid.tileId = swap(zone.grid.tileId);
  zone.fill = swap(zone.fill);
  if (zone.motif) {
    zone.motif.tile = swap(zone.motif.tile);
    if (zone.motif.centre) zone.motif.centre = swap(zone.motif.centre);
  }
  for (const [k, id] of Object.entries(zone.paint)) if (id === from) zone.paint[k] = to;
}

export function newTile(partial: Partial<Tile> = {}): Tile {
  return {
    id: uid('t'),
    name: 'New tile',
    shape: 'square',
    width: 30,
    height: 30,
    color: '#c9c4bb',
    thickness: 9,
    brand: '',
    model: '',
    perBox: 10,
    ...partial,
  };
}

export function newGrid(tile: Tile | undefined): Grid {
  return {
    tileId: tile?.id ?? '',
    pattern: tile ? patternsFor(tile.shape)[0] : 'straight',
    offset: 0.5,
    rotation: 0,
    originX: 0,
    originY: 0,
    grout: 0.2,
  };
}

/** A zone; with a tile, that tile makes its palette and fills it. */
export function newZone(name: string, region: ZoneRegion, tile?: Tile): Zone {
  return { id: uid('z'), name, region, grid: newGrid(tile), tiles: tile ? [tile.id] : [], fill: tile?.id ?? '', paint: {} };
}

export function newSurface(): Surface {
  return { id: uid('s'), enabled: false, zones: [], holes: [] };
}

export function newWall(edge: string): Wall {
  return { ...newSurface(), edge, height: null, outline: null };
}

export function newVariant(name: string): Variant {
  return { id: uid('n'), name, tiling: {} };
}

/** A room; its first variant is called "<variantPrefix> A". */
export function newRoom(name: string, w: number, h: number, variantPrefix = 'Variant'): Room {
  const points: Vertex[] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ].map(([x, y]) => ({ id: uid('v'), x, y }));
  const variant = newVariant(`${variantPrefix} A`);
  const room: Room = { id: uid('r'), name, points, wallHeight: 120, floor: newSurface(), walls: [], variants: [variant], variant: variant.id };
  room.walls = points.map((p) => newWall(p.id));
  return room;
}

/** The words of the example project, in the language of the interface. */
export interface SampleNames {
  room: string;
  kitchen: string;
  grey: string;
  anthracite: string;
  oak: string;
  white: string;
  green: string;
  black: string;
  metroWhite: string;
  metroGreen: string;
  brand: string;
  stone: string;
  wood: string;
  centre: string;
  border: string;
  band: string;
  backsplash: string;
  flowers: string;
  checkerboard: string;
  door: string;
  window: string;
  shower: string;
  island: string;
  variantPrefix: string;
}

export const SAMPLE_EN: SampleNames = {
  room: 'Bathroom',
  kitchen: 'Kitchen',
  grey: 'Grey stoneware 30×30',
  anthracite: 'Anthracite stoneware 30×30',
  oak: 'Oak plank 60×15',
  white: 'White hexagon 15',
  green: 'Green hexagon 15',
  black: 'Black hexagon 15',
  metroWhite: 'White metro 20×10',
  metroGreen: 'Green metro 20×10',
  brand: 'Example',
  stone: 'Stone',
  wood: 'Wood',
  centre: 'Centre',
  border: 'Border',
  band: 'Band',
  backsplash: 'Backsplash',
  flowers: 'Hexagon flowers',
  checkerboard: 'Checkerboard',
  door: 'Door',
  window: 'Window',
  shower: 'Shower tray',
  island: 'Island',
  variantPrefix: 'Variant',
};

const hole = (name: string, kind: HoleKind, x: number, y: number, w: number, h: number): Hole => ({ id: uid('h'), name, kind, x, y, w, h });

/**
 * The example: something of everything. A bathroom with two variants (hexagon flowers in a
 * border, or a checkerboard) and its walls: a wainscot with a band, a herringbone shower
 * wall, a wall with a window, a sloping wall with a door; an L-shaped kitchen with a
 * herringbone floor around an island and a backsplash drawn on a wall.
 */
export function defaultProject(n: SampleNames = SAMPLE_EN): Project {
  const tile = (name: string, shape: TileShape, width: number, height: number, color: string, thickness: number, model: string, perBox: number) =>
    newTile({ name, shape, width, height, color, thickness, brand: n.brand, model, perBox });
  const grey = tile(n.grey, 'square', 30, 30, '#b9b6b0', 9, n.stone, 11);
  const anthracite = tile(n.anthracite, 'square', 30, 30, '#4d4f53', 9, n.stone, 11);
  const oak = tile(n.oak, 'rect', 60, 15, '#b88a5a', 10, n.wood, 14);
  const white = tile(n.white, 'hex', 15, 15, '#e9e6df', 8, 'Hexa', 25);
  const green = tile(n.green, 'hex', 15, 15, '#5e8a74', 8, 'Hexa', 25);
  const black = tile(n.black, 'hex', 15, 15, '#2b2c2e', 8, 'Hexa', 25);
  const metroWhite = tile(n.metroWhite, 'rect', 20, 10, '#f1efe9', 7, 'Metro', 50);
  const metroGreen = tile(n.metroGreen, 'rect', 20, 10, '#4f7d68', 7, 'Metro', 50);
  const tiles = [grey, anthracite, oak, white, green, black, metroWhite, metroGreen];

  const zone = (name: string, region: ZoneRegion, fill: Tile, more: Tile[] = []): Zone => {
    const z = newZone(name, region, fill);
    z.tiles.push(...more.map((t) => t.id));
    return z;
  };
  const room = (name: string, xy: Vec[], height: number): Room => {
    const r = newRoom(name, 0, 0, n.variantPrefix);
    r.points = xy.map(([x, y]) => ({ id: uid('v'), x, y }));
    r.walls = r.points.map((p) => newWall(p.id));
    r.wallHeight = height;
    return r;
  };

  // Bathroom, 260 × 200, walls A–B, B–C, C–D, D–A.
  const bath = room(n.room, [[0, 0], [260, 0], [260, 200], [0, 200]], 250);
  const [ab, bc, cd, da] = bath.walls;
  bath.floor.holes.push(hole(n.shower, 'obstacle', 170, 110, 90, 90));
  ab.height = 120;
  cd.holes.push(hole(n.window, 'window', 90, 130, 80, 70));
  da.outline = [[0, 0], [200, 0], [200, 250], [0, 190]];
  da.holes.push(hole(n.door, 'door', 105, 0, 80, 185));
  // The walls are the same in both variants.
  const walls = (): [Wall, Zone[]][] => {
    const wainscot = zone(n.centre, { kind: 'all' }, metroWhite);
    wainscot.grid.pattern = 'offset';
    const band = zone(n.band, { kind: 'polygon', points: [[0, 100], [260, 100], [260, 120], [0, 120]] }, metroGreen);
    band.grid.originY = 100;
    const shower = zone(n.centre, { kind: 'all' }, metroWhite, [metroGreen]);
    shower.grid.pattern = 'herringbone';
    const plain = () => {
      const z = zone(n.centre, { kind: 'all' }, metroWhite);
      z.grid.pattern = 'offset';
      return z;
    };
    return [[ab, [wainscot, band]], [bc, [shower]], [cd, [plain()]], [da, [plain()]]];
  };
  const flowers = zone(n.centre, { kind: 'all' }, white, [green, black]);
  flowers.motif = { kind: 'flowersCentre', tile: green.id, centre: black.id };
  const frame = zone(n.border, { kind: 'border', width: 30.2 }, grey, [anthracite]);
  bath.floor.enabled = true;
  bath.floor.zones = [flowers, frame];
  for (const [w, zones] of walls()) {
    w.enabled = true;
    w.zones = zones;
  }
  bath.variants[0].name = n.flowers;
  const checker = newVariant(n.checkerboard);
  const squares = zone(n.centre, { kind: 'all' }, grey, [anthracite]);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2) squares.paint[`${i},${j},0`] = anthracite.id;
  checker.tiling[bath.floor.id] = { enabled: true, zones: [squares] };
  for (const [w, zones] of walls()) checker.tiling[w.id] = { enabled: true, zones };
  bath.variants.push(checker);

  // Kitchen, L-shaped: a herringbone floor around the island, a backsplash on wall A–B.
  const kitchen = room(n.kitchen, [[0, 0], [400, 0], [400, 150], [200, 150], [200, 300], [0, 300]], 270);
  const parquet = zone(n.centre, { kind: 'all' }, oak);
  parquet.grid.pattern = 'herringbone';
  parquet.grid.rotation = 45;
  kitchen.floor.enabled = true;
  kitchen.floor.zones = [parquet];
  kitchen.floor.holes.push(hole(n.island, 'obstacle', 40, 190, 120, 70));
  const back = kitchen.walls[0];
  back.enabled = true;
  back.outline = [[0, 90], [400, 90], [400, 150], [0, 150]];
  const splash = zone(n.backsplash, { kind: 'all' }, metroGreen);
  splash.grid.pattern = 'offset';
  splash.grid.originY = 90;
  back.zones = [splash];

  return { version: 1, tiles, rooms: [bath, kitchen], settings: { waste: 10, reuseOffcuts: true } };
}

/** A tile library saved on its own (a .tilelib file), to use the same tiles in several projects. */
export interface LibraryFile {
  kind: 'tilehero-tiles';
  version: 1;
  tiles: Tile[];
}

export const libraryFile = (tiles: Tile[]): LibraryFile => ({ kind: 'tilehero-tiles', version: 1, tiles });

export class NotALibraryError extends Error {
  constructor() {
    super('The file is neither a tile library nor a Tile Hero project.');
  }
}

/** The tiles of a library file, or of a whole project; throws NotALibraryError otherwise. */
export function readLibrary(data: unknown): Tile[] {
  const tiles = (data as { tiles?: unknown } | null)?.tiles;
  if (!Array.isArray(tiles)) throw new NotALibraryError();
  return tiles.filter((t) => t && typeof t === 'object' && typeof t.id === 'string').map((t) => ({ ...newTile(), ...t }));
}

const SAME_FIELDS = ['name', 'shape', 'width', 'height', 'color', 'thickness', 'brand', 'model', 'perBox'] as const;
const sameTile = (a: Tile, b: Tile) => SAME_FIELDS.every((k) => a[k] === b[k]);

/**
 * Adds a library's tiles to a project's. A tile with the same id (it came from the same
 * library) takes the library's details; a tile identical to one already there is left out.
 */
export function mergeTiles(into: Tile[], incoming: Tile[]): { added: number; updated: number; same: number } {
  const out = { added: 0, updated: 0, same: 0 };
  for (const tile of incoming) {
    const mine = into.find((t) => t.id === tile.id);
    if (mine) {
      if (sameTile(mine, tile)) out.same++;
      else (Object.assign(mine, tile), out.updated++);
    } else if (into.some((t) => sameTile(t, tile))) out.same++;
    else (into.push({ ...tile }), out.added++);
  }
  return out;
}

export class NotAProjectError extends Error {
  constructor() {
    super('The file is not a Tile Hero project.');
  }
}

/** Fills in what an older or hand-edited file may lack; throws NotAProjectError if it is not a project. */
export function normalizeProject(data: unknown, variantPrefix = 'Variant'): Project {
  const p = data as Project;
  if (!p || typeof p !== 'object' || !Array.isArray(p.tiles) || !Array.isArray(p.rooms)) throw new NotAProjectError();
  p.version = 1;
  p.settings = Object.assign({ waste: 10, reuseOffcuts: true }, p.settings);
  for (const r of p.rooms) {
    r.walls ??= [];
    r.wallHeight ??= 120;
    if (!r.variants?.length) r.variants = [newVariant(`${variantPrefix} A`)];
    if (!r.variants.some((v) => v.id === r.variant)) r.variant = r.variants[0].id;
    const tilings = r.variants.flatMap((v) => Object.values(v.tiling ??= {}));
    for (const s of [r.floor, ...r.walls]) s.holes ??= [];
    // Holes made before they had a kind: on a wall, a door if it starts at the floor.
    for (const h of r.floor.holes) h.kind ??= 'obstacle';
    for (const w of r.walls) for (const h of w.holes) h.kind ??= h.y <= 0 ? 'door' : 'window';
    for (const s of [r.floor, ...r.walls, ...tilings]) {
      s.zones ??= [];
      for (const z of s.zones) {
        z.paint ??= {};
        // Before palettes, the grid's tile filled the zone and painted tiles were extra.
        z.fill ??= z.grid.tileId;
        z.tiles ??= [...new Set([z.grid.tileId, ...Object.values(z.paint)].filter(Boolean))];
      }
    }
  }
  return p;
}
