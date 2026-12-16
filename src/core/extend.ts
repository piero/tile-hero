// Extending a drawing made by hand: when the grid moves, the cells that come into view take
// the tiles that continue the drawing. Its repeat is worked out from the cells in view; a
// drawing that doesn't repeat is continued with the tile of the nearest cell.

import type { BBox, Vec } from './geometry';
import { cellsIn, lattice } from './grid';
import type { Grid, Tile, Zone } from './model';
import { isMotifRepeat, motifTile } from './motifs';

export interface KnownCell {
  key: string;
  /** '' when the cell is left empty. */
  tileId: string;
}

/** Largest repeat looked for, in lattice points. */
const MAX_REPEAT = 72;
/** What a cell that breaks the repeat costs, in cells of a larger repeat that would include it. */
const EXCEPTION_COST = 6;
/** Share of the cells that may break the repeat (details added by hand). */
const MAX_EXCEPTIONS = 0.1;
/** Share of the cells that must have a counterpart in view one repeat away. */
const MIN_COUNTERPARTS = 0.25;
/** Share of empty cells up to which they are taken as gaps in the drawing, not part of it. */
const MAX_GAPS = 0.25;

const parse = (key: string) => key.split(',').map(Number);
const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * The repeat that explains the cells best, as the tile it gives any cell; undefined if they
 * don't repeat. A repeat is a sublattice with basis (a, 0), (b, d): every sublattice has
 * exactly one such basis with 0 ≤ b < a. Small repeats with few exceptions win.
 */
export function findRepeat(cells: KnownCell[]): ((key: string) => string | undefined) | undefined {
  if (!cells.length) return undefined;
  const ids = [...new Set(cells.map((c) => c.tileId))];
  const at = cells.map((c) => parse(c.key));
  const tile = cells.map((c) => ids.indexOf(c.tileId));
  const motif = Math.max(...at.map((p) => p[2])) + 1;
  const n = cells.length;
  const slot = (i: number, j: number, m: number, a: number, b: number, d: number) =>
    (mod(j, d) * a + mod(i - b * Math.floor(j / d), a)) * motif + m;

  // A repeat counts only if it is seen: shifting the drawing along it, in two directions,
  // must land on cells in view. Otherwise one as large as the view would explain anything.
  const keys = new Set(cells.map((c) => c.key));
  const is = at.map((p) => p[0]);
  const js = at.map((p) => p[1]);
  const spanI = Math.max(...is) - Math.min(...is);
  const spanJ = Math.max(...js) - Math.min(...js);
  const [i0, j0] = at[0];
  const far = at.find((p) => p[0] !== i0 || p[1] !== j0) ?? at[0];
  const line = at.every((p) => (p[0] - i0) * (far[1] - j0) === (p[1] - j0) * (far[0] - i0));
  const shifts = new Map<string, boolean>();
  const visible = (di: number, dj: number) => {
    const k = `${di},${dj}`;
    let ok = shifts.get(k);
    if (ok === undefined) {
      let pairs = 0;
      for (const [i, j, m] of at) if (keys.has(`${i + di},${j + dj},${m}`) || keys.has(`${i - di},${j - dj},${m}`)) pairs++;
      shifts.set(k, (ok = pairs >= n * MIN_COUNTERPARTS));
    }
    return ok;
  };
  const isSeen = (a: number, b: number, d: number) => {
    let first: [number, number] | undefined;
    for (let dj = 0; dj <= spanJ; dj += d) {
      for (let di = dj ? -spanI : 1; di <= spanI; di++) {
        if (mod(di - (b * dj) / d, a) || (first && first[0] * dj === first[1] * di) || !visible(di, dj)) continue;
        if (first || line) return true;
        first = [di, dj];
      }
    }
    return false;
  };

  let best: { a: number; b: number; d: number; winners: Int32Array } | undefined;
  let bestCost = Infinity;
  // Every cell of the repeat should be seen twice on average, to be a repeat at all.
  const max = Math.min(MAX_REPEAT, Math.floor(n / (2 * motif)));
  for (let size = 1; size <= max && size < bestCost; size++) {
    for (let d = 1; d <= size; d++) {
      if (size % d) continue;
      const a = size / d;
      for (let b = 0; b < a; b++) {
        const votes = new Int32Array(size * motif * ids.length);
        for (let k = 0; k < n; k++) votes[slot(at[k][0], at[k][1], at[k][2], a, b, d) * ids.length + tile[k]]++;
        const winners = new Int32Array(size * motif).fill(-1);
        let agree = 0;
        for (let s = 0; s < winners.length; s++) {
          let top = 0;
          for (let t = 0; t < ids.length; t++) {
            const v = votes[s * ids.length + t];
            if (v > top) {
              top = v;
              winners[s] = t;
            }
          }
          agree += top;
        }
        const cost = size + EXCEPTION_COST * (n - agree);
        if (n - agree <= n * MAX_EXCEPTIONS && cost < bestCost && isSeen(a, b, d)) {
          best = { a, b, d, winners };
          bestCost = cost;
        }
      }
    }
  }
  if (!best) return undefined;
  const { a, b, d, winners } = best;
  return (key) => {
    const [i, j, m] = parse(key);
    return m < motif ? ids[winners[slot(i, j, m, a, b, d)]] : undefined;
  };
}

/**
 * The tile of the known cell nearest to another one; over a motif, the nearest in the same
 * place of a flower, so a motif that fades into a plain colour keeps both flowers and fade.
 */
function nearest(cells: KnownCell[], tile: Tile, grid: Grid, overMotif: boolean): (key: string) => string | undefined {
  const { a1, a2, motif } = lattice(tile, grid);
  const place = (key: string): Vec => {
    const [i, j, m] = parse(key);
    const c = motif[m]?.c ?? [0, 0];
    return [a1[0] * i + a2[0] * j + c[0], a1[1] * i + a2[1] * j + c[1]];
  };
  const known = cells.map((c) => ({ p: place(c.key), at: parse(c.key), id: c.tileId }));
  return (key) => {
    const [x, y] = place(key);
    const [i, j] = parse(key);
    let id: string | undefined;
    let min = Infinity;
    for (const k of known) {
      if (overMotif && !isMotifRepeat(i - k.at[0], j - k.at[1])) continue;
      const dist = (k.p[0] - x) ** 2 + (k.p[1] - y) ** 2;
      if (dist < min - 1e-6) {
        min = dist;
        id = k.id;
      }
    }
    return id;
  };
}

/**
 * Takes note of a zone's drawing before its grid moves. Call the result after each move,
 * with the corner the grid is measured from and the zone's box, to paint the cells that came
 * into view. Cells in view at the start and those painted by hand are never changed, so
 * moving the grid back brings back the same drawing.
 */
export function drawingExtender(zone: Zone, tile: Tile, cells: KnownCell[]): (corner: Vec, area: BBox) => void {
  // Without cells painted by hand there is nothing to add: the fill and the motifs have no
  // end. With them, the drawing in view counts, not the motif that may lie under it.
  if (!Object.keys(zone.paint).length || !cells.length) return () => {};
  const seen = new Set(cells.map((c) => c.key));
  // Cells added by an earlier move and now out of view are worked out again, as the
  // drawing may have changed since.
  const added = (zone.extended ?? []).filter((k) => seen.has(k));
  const start = { ...zone.paint };
  for (const k of zone.extended ?? []) if (!seen.has(k)) delete start[k];

  const filled = cells.filter((c) => c.tileId);
  const gaps = cells.length - filled.length;
  const repeat = findRepeat(cells) ?? (gaps && gaps <= cells.length * MAX_GAPS ? findRepeat(filled) : undefined);
  const near = nearest(cells, tile, zone.grid, !!zone.motif);
  const own = (key: string) => (zone.motif && motifTile(zone.motif, key)) ?? zone.fill;
  const known = new Map<string, string>();
  const guess = (key: string) => {
    let id = known.get(key);
    if (id === undefined) known.set(key, (id = repeat?.(key) ?? near(key) ?? own(key)));
    return id;
  };

  return (corner, area) => {
    const paint = { ...start };
    const extended = [...added];
    for (const { key } of cellsIn(tile, zone.grid, corner, area)) {
      if (seen.has(key) || key in start) continue;
      const id = guess(key);
      if (id === own(key)) continue;
      paint[key] = id;
      extended.push(key);
    }
    zone.paint = paint;
    zone.extended = extended;
  };
}
