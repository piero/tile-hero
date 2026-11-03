// How many tiles to buy: whole tiles, tiles to cut pieces from (reusing offcuts when a
// piece fits in what is left of a tile already cut), extra for waste, boxes.

import { add, bboxOverlap, intersection, multiArea, multiBBox, pointInRing, rotate, type BBox, type Multi } from './geometry';
import { tileRing } from './grid';
import type { SurfaceLayout } from './layout';
import { toTileFrame } from './layout';
import { tileArea, type Settings, type Tile } from './model';

export interface TileCount {
  tile: Tile;
  /** Area covered, cm². */
  area: number;
  full: number;
  /** Number of cut pieces. */
  cuts: number;
  /** Tiles the cut pieces are taken from. */
  cutTiles: number;
  /** full + cutTiles. */
  net: number;
  /** net plus waste, rounded up. */
  total: number;
  boxes: number;
}

interface Piece {
  m: Multi;
  area: number;
}

interface Used {
  m: Multi;
  box: BBox;
}

export function countTiles(layouts: SurfaceLayout[], tiles: Tile[], settings: Settings): TileCount[] {
  const byTile = new Map<string, { area: number; full: number; pieces: Piece[] }>();
  for (const layout of layouts)
    for (const z of layout.zones)
      for (const c of z.cells) {
        if (!c.tileId) continue;
        let e = byTile.get(c.tileId);
        if (!e) byTile.set(c.tileId, (e = { area: 0, full: 0, pieces: [] }));
        e.area += c.area;
        if (c.full) e.full++;
        else e.pieces.push({ m: toTileFrame(c), area: c.area });
      }
  const out: TileCount[] = [];
  for (const tile of tiles) {
    const e = byTile.get(tile.id);
    if (!e) continue;
    const cutTiles = tilesForPieces(tile, e.pieces, settings.reuseOffcuts);
    const net = e.full + cutTiles;
    const total = Math.ceil(net * (1 + Math.max(0, settings.waste) / 100) - 1e-9);
    out.push({ tile, area: e.area, full: e.full, cuts: e.pieces.length, cutTiles, net, total, boxes: tile.perBox > 0 ? Math.ceil(total / tile.perBox) : 0 });
  }
  return out;
}

/** Turns under which a piece can be taken from a tile of this shape. */
function symmetries(tile: Tile): number[] {
  if (tile.shape === 'hex') return [0, 1, 2, 3, 4, 5].map((k) => (k * Math.PI) / 3);
  if (tile.shape === 'square') return [0, 1, 2, 3].map((k) => (k * Math.PI) / 2);
  return [0, Math.PI];
}

const moveMulti = (m: Multi, f: (p: [number, number]) => [number, number]): Multi => m.map((poly) => poly.map((r) => r.map(f)));

/**
 * Tiles needed for the cut pieces. Each piece is cut from a fresh tile unless, turned by
 * one of the tile's symmetries and possibly slid against a tile edge or an earlier piece,
 * it fits beside the pieces already taken from a tile. An estimate: the saw's width and
 * the order of cutting are not considered.
 */
export function tilesForPieces(tile: Tile, pieces: Piece[], reuse: boolean): number {
  if (!reuse) return pieces.length;
  const whole = tileArea(tile);
  const shape = tileRing(tile);
  const tb = multiBBox([[shape]]);
  const turns = symmetries(tile);
  const open: { used: Used[]; free: number }[] = [];
  const sorted = [...pieces].sort((a, b) => b.area - a.area);
  for (const piece of sorted) {
    let placed = false;
    for (const t of open) {
      if (t.free + 0.01 < piece.area) continue;
      const fit = findFit(piece.m, t.used, turns, tb, tile.shape === 'hex' ? shape : null);
      if (fit) {
        t.used.push(fit);
        t.free -= piece.area;
        placed = true;
        break;
      }
    }
    if (!placed) open.push({ used: [{ m: piece.m, box: multiBBox(piece.m) }], free: whole - piece.area });
  }
  return open.length;
}

function findFit(m: Multi, used: Used[], turns: number[], tb: BBox, hex: [number, number][] | null): Used | null {
  const tol = 1e-6;
  for (const a of turns) {
    const turned = a ? moveMulti(m, (p) => rotate(p, a)) : m;
    const cb = multiBBox(turned);
    const xs = new Set([0, tb.minX - cb.minX, tb.maxX - cb.maxX, ...used.flatMap((u) => [u.box.maxX - cb.minX, u.box.minX - cb.maxX])]);
    const ys = new Set([0, tb.minY - cb.minY, tb.maxY - cb.maxY, ...used.flatMap((u) => [u.box.maxY - cb.minY, u.box.minY - cb.maxY])]);
    for (const dx of xs)
      for (const dy of ys) {
        const box = { minX: cb.minX + dx, maxX: cb.maxX + dx, minY: cb.minY + dy, maxY: cb.maxY + dy };
        if (box.minX < tb.minX - tol || box.maxX > tb.maxX + tol || box.minY < tb.minY - tol || box.maxY > tb.maxY + tol) continue;
        const cand = dx || dy ? moveMulti(turned, (p) => add(p, [dx, dy])) : turned;
        if (hex && !cand.every((poly) => poly[0].every((p) => pointInRing(p, hex) || nearRing(p, hex)))) continue;
        let clash = false;
        for (const u of used) {
          if (!bboxOverlap(box, u.box, -1e-4)) continue;
          if (multiArea(intersection(cand, u.m)) > 0.05) {
            clash = true;
            break;
          }
        }
        if (!clash) return { m: cand, box };
      }
  }
  return null;
}

function nearRing(p: [number, number], ring: [number, number][]): boolean {
  // Points on the outline count as inside (pointInRing is strict).
  const s = 1 - 1e-6;
  return pointInRing([p[0] * s, p[1] * s], ring);
}

export interface Totals {
  area: number;
  tiles: number;
  boxes: number;
}

export function totals(counts: TileCount[]): Totals {
  return counts.reduce((t, c) => ({ area: t.area + c.area, tiles: t.tiles + c.total, boxes: t.boxes + c.boxes }), { area: 0, tiles: 0, boxes: 0 });
}
