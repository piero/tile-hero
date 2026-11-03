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

export type ZoneRegion = { kind: 'all' } | { kind: 'border'; width: number } | { kind: 'polygon'; points: Vec[] };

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
}

/** A rectangular part of a surface that is not tiled: door, window, shower tray… */
export interface Hole {
  id: string;
  name: string;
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
  grey: string;
  anthracite: string;
  oak: string;
  white: string;
  green: string;
  brand: string;
  stone: string;
  wood: string;
  centre: string;
  border: string;
  variantPrefix: string;
}

export const SAMPLE_EN: SampleNames = {
  room: 'Bathroom',
  grey: 'Grey stoneware 30×30',
  anthracite: 'Anthracite stoneware 30×30',
  oak: 'Oak plank 60×15',
  white: 'White hexagon 15',
  green: 'Green hexagon 15',
  brand: 'Example',
  stone: 'Stone',
  wood: 'Wood',
  centre: 'Centre',
  border: 'Border',
  variantPrefix: 'Variant',
};

export function defaultProject(n: SampleNames = SAMPLE_EN): Project {
  const tiles = [
    newTile({ name: n.grey, shape: 'square', width: 30, height: 30, color: '#b9b6b0', brand: n.brand, model: n.stone, perBox: 11 }),
    newTile({ name: n.anthracite, shape: 'square', width: 30, height: 30, color: '#4d4f53', brand: n.brand, model: n.stone, perBox: 11 }),
    newTile({ name: n.oak, shape: 'rect', width: 60, height: 15, color: '#b88a5a', thickness: 10, brand: n.brand, model: n.wood, perBox: 14 }),
    newTile({ name: n.white, shape: 'hex', width: 15, height: 15, color: '#e9e6df', thickness: 8, brand: n.brand, model: 'Hexa', perBox: 25 }),
    newTile({ name: n.green, shape: 'hex', width: 15, height: 15, color: '#5e8a74', thickness: 8, brand: n.brand, model: 'Hexa', perBox: 25 }),
  ];
  const room = newRoom(n.room, 240, 180, n.variantPrefix);
  room.floor.enabled = true;
  const centre = newZone(n.centre, { kind: 'all' }, tiles[3]);
  centre.tiles.push(tiles[4].id);
  centre.paint = { '6,1,0': tiles[4].id, '5,3,0': tiles[4].id, '4,5,0': tiles[4].id };
  const border = newZone(n.border, { kind: 'border', width: 30.2 }, tiles[0]);
  border.tiles.push(tiles[1].id);
  room.floor.zones.push(centre, border);
  return { version: 1, tiles, rooms: [room], settings: { waste: 10, reuseOffcuts: true } };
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
