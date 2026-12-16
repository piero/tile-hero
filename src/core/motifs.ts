// Motifs: patterns of colours over a zone's grid, repeated without end, so they follow
// the zone when it or its grid changes. A motif gives some cells a tile of their own; the
// others take the zone's fill. Cells painted by hand win over the motif.

import type { TileShape } from './model';

export type MotifKind = 'flowers' | 'flowersCentre';

export interface Motif {
  kind: MotifKind;
  /** Tile of the cells the motif picks out (the petals); the rest take the zone's fill. */
  tile: string;
  /** Tile of the flowers' centres, for motifs with a third colour. */
  centre?: string;
}

export interface MotifInfo {
  shape: TileShape;
  /** Whether the flowers' centres take a third tile. */
  centre: boolean;
}

export const MOTIFS: Record<MotifKind, MotifInfo> = {
  flowers: { shape: 'hex', centre: false },
  flowersCentre: { shape: 'hex', centre: true },
};

// Hexagonal cells are keyed "i,j,0" along the lattice vectors at 0° and 60°; their six
// neighbours are these offsets.
const HEX_NEIGHBOURS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Flower centres sit 6 cells apart along a row and 3 cells across every 2 rows: the
 * lattice (6, 0), (2, 2). Centres are 4 cells apart, so the rings never touch.
 */
const isFlowerCentre = (i: number, j: number) => mod(j, 2) === 0 && mod(i - j, 6) === 0;

/** Whether moving by (i, j) cells lands on the same place of another flower. */
export const isMotifRepeat = (i: number, j: number) => isFlowerCentre(i, j);

/** The tile the motif gives the cell, or undefined for the zone's fill. */
export function motifTile(m: Motif, key: string): string | undefined {
  const [i, j] = key.split(',').map(Number);
  if (m.kind === 'flowersCentre' && m.centre && isFlowerCentre(i, j)) return m.centre;
  return HEX_NEIGHBOURS.some(([di, dj]) => isFlowerCentre(i - di, j - dj)) ? m.tile : undefined;
}

/** The motifs for a palette of this shape and size: those with a centre need three tiles. */
export const motifsFor = (shape: TileShape, tiles: number) =>
  (Object.keys(MOTIFS) as MotifKind[]).filter((k) => MOTIFS[k].shape === shape && tiles >= (MOTIFS[k].centre ? 3 : 2));
