// The layout of a surface: its zones clipped to what is left to tile, the cells of each
// zone's grid, and which of them are laid whole, cut or not at all.

import {
  bboxOverlap,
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
  rotate,
  segmentsTouch,
  sub,
  union,
  type BBox,
  type Multi,
  type Ring,
  type Vec,
} from './geometry';
import { borderRegion } from './alcoves';
import { cellsIn } from './grid';
import { motifTile } from './motifs';
import { compatible, tileArea, type Tile, type Zone } from './model';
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
    const cells = visible && tile && region.length ? placeCells(zone, tile, byId, region, corner) : [];
    return { zone, tile, region, area: multiArea(region), cells };
  });
  return { outline, base, area: multiArea(base), corner, zones };
}

function placeCells(zone: Zone, tile: Tile, byId: Map<string, Tile>, region: Multi, corner: Vec): PlacedCell[] {
  const rb = multiBBox(region);
  const edges = multiEdges(region).map(([a, c]) => ({ a, c, box: ringBBox([a, c]) }));
  const firstPoint = region[0][0][0];
  const whole = tileArea(tile);
  const out: PlacedCell[] = [];
  for (const cell of cellsIn(tile, zone.grid, corner, rb)) {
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
