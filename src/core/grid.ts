// Laying patterns as lattices: a motif of one or more tiles repeated along two vectors.
// A cell is one tile of the motif at one lattice point, keyed "i,j,m", so the cells keep
// their key (and their paint) when the grid is moved or turned.

import { add, rad, ringBBox, rotate, type BBox, type Ring, type Vec } from './geometry';
import type { Grid, Tile } from './model';
import { tileSize } from './model';

/** A tile of the motif: centre and turn (radians) in the grid's frame. */
interface MotifTile {
  c: Vec;
  rot: number;
}

export interface Lattice {
  motif: MotifTile[];
  a1: Vec;
  a2: Vec;
}

export interface Cell {
  key: string;
  /** Outline in surface coordinates. */
  ring: Ring;
  bbox: BBox;
  /** Centre and turn of the tile in surface coordinates: the tile's own frame. */
  center: Vec;
  angle: number;
}

/** The tile's outline in its own frame, centred on the origin. */
export function tileRing(t: Tile): Ring {
  if (t.shape === 'hex') {
    const out: Ring = [];
    for (let k = 0; k < 6; k++) out.push(rotate([t.width, 0], rad(30 + 60 * k)));
    return out;
  }
  const { w, h } = tileSize(t);
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ];
}

export function lattice(t: Tile, grid: Grid): Lattice {
  const g = Math.max(0, grid.grout);
  if (t.shape === 'hex') {
    // Pointy-top hexagons: neighbours across the flat sides, at 0° and 60°. The origin
    // is the corner of a tile's bounding box, as for the other shapes.
    const d = Math.sqrt(3) * t.width + g;
    return { motif: [{ c: [(Math.sqrt(3) * t.width) / 2, t.width], rot: 0 }], a1: [d, 0], a2: [d / 2, (d * Math.sqrt(3)) / 2] };
  }
  const { w, h } = tileSize(t);
  if (grid.pattern === 'herringbone') {
    // Long side L, short side S; a horizontal and a vertical tile per lattice point,
    // climbing in steps of (S+g, S+g).
    const L = Math.max(w, h);
    const S = Math.min(w, h);
    const flat = w >= h ? 0 : Math.PI / 2;
    return {
      motif: [
        { c: [L / 2, S / 2], rot: flat },
        { c: [S / 2, S + g + L / 2], rot: flat + Math.PI / 2 },
      ],
      a1: [S + g, S + g],
      a2: [L + g, -(L + g)],
    };
  }
  const shift = grid.pattern === 'offset' ? (((grid.offset % 1) + 1) % 1) * (w + g) : 0;
  return { motif: [{ c: [w / 2, h / 2], rot: 0 }], a1: [w + g, 0], a2: [shift, h + g] };
}

/**
 * The cells of the grid that may overlap `area` (a box in surface coordinates).
 * `base` is the corner the grid origin is measured from.
 */
export function cellsIn(t: Tile, grid: Grid, base: Vec, area: BBox): Cell[] {
  const lat = lattice(t, grid);
  const turn = rad(grid.rotation);
  const origin: Vec = [base[0] + grid.originX, base[1] + grid.originY];
  const shape = tileRing(t);
  // Area corners in lattice coordinates.
  const det = lat.a1[0] * lat.a2[1] - lat.a1[1] * lat.a2[0];
  const corners: Vec[] = [
    [area.minX, area.minY],
    [area.maxX, area.minY],
    [area.maxX, area.maxY],
    [area.minX, area.maxY],
  ];
  let iMin = Infinity;
  let iMax = -Infinity;
  let jMin = Infinity;
  let jMax = -Infinity;
  for (const p of corners) {
    const [x, y] = rotate([p[0] - origin[0], p[1] - origin[1]], -turn);
    const i = (x * lat.a2[1] - y * lat.a2[0]) / det;
    const j = (lat.a1[0] * y - lat.a1[1] * x) / det;
    iMin = Math.min(iMin, i);
    iMax = Math.max(iMax, i);
    jMin = Math.min(jMin, j);
    jMax = Math.max(jMax, j);
  }
  // Margin for motif tiles that stick out of their lattice cell.
  const m = 2;
  const out: Cell[] = [];
  const limit = 200_000;
  for (let j = Math.floor(jMin) - m; j <= Math.ceil(jMax) + m; j++) {
    for (let i = Math.floor(iMin) - m; i <= Math.ceil(iMax) + m; i++) {
      for (let k = 0; k < lat.motif.length; k++) {
        const mt = lat.motif[k];
        const local = add(add([lat.a1[0] * i, lat.a1[1] * i], [lat.a2[0] * j, lat.a2[1] * j]), mt.c);
        const center = add(origin, rotate(local, turn));
        const angle = turn + mt.rot;
        const ring = shape.map((p) => add(center, rotate(p, angle)));
        const bbox = ringBBox(ring);
        if (bbox.maxX < area.minX || bbox.minX > area.maxX || bbox.maxY < area.minY || bbox.minY > area.maxY) continue;
        out.push({ key: `${i},${j},${k}`, ring, bbox, center, angle });
        if (out.length > limit) return out;
      }
    }
  }
  return out;
}
