// The layout of a surface: its zones clipped to what is left to tile, the cells of each
// zone's grid, and which of them are laid whole, cut or not at all.

import {
  add,
  bboxOverlap,
  dot,
  difference,
  intersection,
  multiArea,
  multiBBox,
  multiEdges,
  open,
  pointInMulti,
  pointInRing,
  rectRing,
  ringBBox,
  ringToMulti,
  rad,
  rotate,
  scale,
  segmentsTouch,
  sideStrips,
  sub,
  union,
  type BBox,
  type Multi,
  type Ring,
  type Vec,
} from './geometry';
import { borderRegion } from './alcoves';
import { cellsIn, tileRing, type Cell } from './grid';
import { motifTile } from './motifs';
import { compatible, tileArea, tileSize, type Tile, type Zone } from './model';
import type { SurfaceInfo } from './rooms';

export interface PlacedCell {
  key: string;
  /** '' when the cell is left empty. */
  tileId: string;
  /** Whole outline of the cell's tile. */
  ring: Ring;
  /** The part that is laid; the whole ring for a whole tile. */
  pieces: Multi;
  full: boolean;
  area: number;
  center: Vec;
  angle: number;
}

export interface ZoneLayout {
  zone: Zone;
  tile: Tile | undefined;
  region: Multi;
  area: number;
  cells: PlacedCell[];
}

export interface SurfaceLayout {
  outline: Ring;
  /** Outline less the holes: what there is to tile. */
  base: Multi;
  area: number;
  /** Corner the grid origins are measured from. */
  corner: Vec;
  zones: ZoneLayout[];
}

/** Pieces smaller than this (cm²) are ignored as rounding noise. */
const MIN_PIECE = 0.5;

export function surfaceBase(info: SurfaceInfo): Multi {
  const holes = info.surface.holes.filter((h) => h.w > 0 && h.h > 0).map((h) => ringToMulti(rectRing(h.x, h.y, h.w, h.h)));
  return difference(ringToMulti(open(info.outline)), ...holes);
}

/** The zone's own region before the zones above it are taken out. */
export function zoneRegion(zone: Zone, outline: Ring, base: Multi): Multi {
  const r = zone.region;
  if (r.kind === 'all') return base;
  if (r.kind === 'border') return intersection(borderRegion(outline, r.width, r.alcoves), base);
  return intersection(ringToMulti(r.points), base);
}

/** Each zone's region with the zones above it taken out. */
export function zoneRegions(zones: Zone[], outline: Ring, base: Multi): Multi[] {
  const raw = zones.map((z) => zoneRegion(z, outline, base));
  return raw.map((r, k) => (k < raw.length - 1 ? difference(r, union(...raw.slice(k + 1))) : r));
}

/**
 * The surface's layout. Zones in `hidden` are left out of the stack, as if they were not
 * there, so the zones below them cover their area too; they keep their own region (to
 * show where they are) but no cells.
 */
export function computeLayout(info: SurfaceInfo, tiles: Tile[], hidden: ReadonlySet<string> = new Set()): SurfaceLayout {
  const outline = open(info.outline);
  const base = surfaceBase(info);
  const b = ringBBox(outline);
  const corner: Vec = [b.minX, b.minY];
  const byId = new Map(tiles.map((t) => [t.id, t]));
  const shown = info.surface.zones.filter((z) => !hidden.has(z.id));
  const regions = new Map(zoneRegions(shown, outline, base).map((r, k) => [shown[k].id, r]));
  const zones = info.surface.zones.map((zone) => {
    const visible = regions.has(zone.id);
    const region = regions.get(zone.id) ?? zoneRegion(zone, outline, base);
    const tile = byId.get(zone.grid.tileId);
    const cells = !visible || !tile || !region.length ? [] : alongWalls(zone, tile) ? placeBorderCells(zone, tile, byId, region, outline, corner) : placeCells(zone, tile, byId, region, corner);
    return { zone, tile, region, area: multiArea(region), cells };
  });
  return { outline, base, area: multiArea(base), corner, zones };
}

function placeCells(zone: Zone, tile: Tile, byId: Map<string, Tile>, region: Multi, corner: Vec): PlacedCell[] {
  return fillCells(zone, tile, byId, region, cellsIn(tile, zone.grid, corner, multiBBox(region)));
}

/**
 * Whether the zone is a border laid along the walls: straight rows of square or
 * rectangular tiles, square to the walls. Other borders (hexagons, herringbone, offset or
 * turned rows) follow the zone's one grid.
 */
export function alongWalls(zone: Zone, tile: Tile): boolean {
  const g = zone.grid;
  return zone.region.kind === 'border' && tile.shape !== 'hex' && g.pattern === 'straight' && Math.abs(g.rotation / 90 - Math.round(g.rotation / 90)) < 1e-9;
}

/**
 * A border laid along the walls: each wall has its own rows, from the wall inwards, so
 * the rows are whole across the border on every side. A wall's strip takes the corner
 * where it starts, laid from that corner; the tiles between the two corners are centred
 * on the wall, so a wall's two cuts are the same. Cells are keyed "w<side>:<i>,<j>,0"
 * (row j from the wall, i along it). What lies beyond the strips (a filled alcove) is
 * laid on the zone's grid.
 */
function placeBorderCells(zone: Zone, tile: Tile, byId: Map<string, Tile>, region: Multi, outline: Ring, corner: Vec): PlacedCell[] {
  if (zone.region.kind !== 'border') return [];
  const width = zone.region.width;
  const g = Math.max(0, zone.grid.grout);
  const turn = rad(zone.grid.rotation);
  const { w, h } = tileSize(tile);
  const [along, across] = Math.round(zone.grid.rotation / 90) % 2 ? [h, w] : [w, h];
  const pitch = along + g;
  const shape = tileRing(tile);
  const sides = sideStrips(outline, width);
  const out: PlacedCell[] = [];
  const taken: Multi[] = [];
  sides.forEach((side, k) => {
    const next = sides[(k + 1) % sides.length];
    let piece = difference(intersection(region, side.strip), next.strip, ...taken);
    if (multiArea(piece) < MIN_PIECE) return;
    taken.push(piece);
    // In the wall's frame: x along it from its start, y inwards from it.
    const xs = piece.flatMap((poly) => poly.flatMap((ring) => ring.map((p) => dot(sub(p, side.a), side.d))));
    const s = Math.min(...xs);
    const t = Math.max(...xs);
    const toWorld = (x: number, y: number): Vec => add(side.a, add(scale(side.d, x), scale(side.n, y)));
    const window = (x0: number, x1: number): Multi => intersection(piece, [[[toWorld(x0, -1), toWorld(x1, -1), toWorld(x1, width + 1), toWorld(x0, width + 1)]]]);
    const angle = Math.atan2(side.d[1], side.d[0]) + turn;
    const rowCount = Math.ceil(width / (across + g)) + 1;
    // Tiles along the wall whose left ends are x0 + i * pitch, for i in [i0, i1].
    const cells = (prefix: string, x0: number, from: number, to: number): Cell[] => {
      const list: Cell[] = [];
      const i0 = Math.floor((from - x0) / pitch) - 1;
      const i1 = Math.ceil((to - x0) / pitch) + 1;
      for (let j = 0; j < rowCount; j++) {
        for (let i = i0; i <= i1; i++) {
          const center = toWorld(x0 + i * pitch + along / 2, j * (across + g) + across / 2);
          const ring = shape.map((p) => add(center, rotate(p, angle)));
          list.push({ key: `w${k}:${prefix}${i},${j},0`, ring, bbox: ringBBox(ring), center, angle });
        }
      }
      return list;
    };
    const cornerEnd = s + width;
    if (t - cornerEnd < 0.5) {
      out.push(...fillCells(zone, tile, byId, piece, cells('', s, s, t)));
      return;
    }
    out.push(...fillCells(zone, tile, byId, window(s, cornerEnd), cells('', s, s, cornerEnd)));
    // Between the corners: a tile or a joint on the middle, whichever leaves larger cuts.
    const mid = (cornerEnd + t) / 2;
    const endCut = (x0: number) => {
      const left = x0 + Math.floor((t - x0) / pitch) * pitch;
      const cut = Math.min(along, t - left);
      return cut < 0.5 || cut > along - 0.5 ? along : cut;
    };
    const onTile = mid - along / 2;
    const onJoint = mid + g / 2;
    const x0 = endCut(onJoint) > endCut(onTile) + 1e-6 ? onJoint : onTile;
    out.push(...fillCells(zone, tile, byId, window(cornerEnd, t), cells('m', x0, cornerEnd, t)));
  });
  const rest = difference(region, ...taken);
  if (multiArea(rest) >= MIN_PIECE) out.push(...placeCells(zone, tile, byId, rest, corner));
  return out;
}

/** The cells laid over the region: whole, cut, or left out when they miss it. */
function fillCells(zone: Zone, tile: Tile, byId: Map<string, Tile>, region: Multi, cells: Cell[]): PlacedCell[] {
  if (!region.length) return [];
  const rb = multiBBox(region);
  const edges = multiEdges(region).map(([a, c]) => ({ a, c, box: ringBBox([a, c]) }));
  const firstPoint = region[0][0][0];
  const whole = tileArea(tile);
  const out: PlacedCell[] = [];
  for (const cell of cells) {
    if (cell.bbox.maxX < rb.minX || cell.bbox.minX > rb.maxX || cell.bbox.maxY < rb.minY || cell.bbox.minY > rb.maxY) continue;
    let pieces: Multi;
    let full = false;
    if (!touchesEdges(cell.ring, cell.bbox, edges)) {
      if (pointInMulti(cell.center, region)) {
        pieces = [[cell.ring]];
        full = true;
      } else if (pointInRing(firstPoint, cell.ring)) {
        pieces = region; // the region lies inside this one tile
      } else continue;
    } else {
      pieces = intersection([[cell.ring]], region);
    }
    let area = full ? whole : multiArea(pieces);
    if (area < MIN_PIECE) continue;
    if (!full && area > whole * 0.999) {
      full = true;
      pieces = [[cell.ring]];
      area = whole;
    }
    // Painted by hand, else the motif's, else the fill; a tile that no longer fits the
    // grid gives way to the next.
    const fits = (id: string | undefined): id is string => id === '' || (!!id && !!byId.get(id) && compatible(byId.get(id)!, tile));
    const painted = zone.paint[cell.key];
    const motif = zone.motif ? motifTile(zone.motif, cell.key) : undefined;
    const tileId = fits(painted) ? painted : fits(motif) ? motif : fits(zone.fill) ? zone.fill : '';
    out.push({ key: cell.key, tileId, ring: cell.ring, pieces, full, area, center: cell.center, angle: cell.angle });
  }
  return out;
}

function touchesEdges(ring: Ring, box: BBox, edges: { a: Vec; c: Vec; box: BBox }[]): boolean {
  for (const e of edges) {
    if (!bboxOverlap(box, e.box, 1e-6)) continue;
    for (let i = 0; i < ring.length; i++) {
      if (segmentsTouch(ring[i], ring[(i + 1) % ring.length], e.a, e.c)) return true;
    }
  }
  return false;
}

/** A cut piece in the frame of its tile (centred, unturned), for matching with offcuts. */
export function toTileFrame(cell: PlacedCell): Multi {
  return cell.pieces.map((poly) => poly.map((ring) => ring.map((p) => rotate(sub(p, cell.center), -cell.angle))));
}
