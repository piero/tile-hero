// Rooms: their outline edited by sides and angles, and the surfaces (floor and walls)
// that can be tiled.

import { dist, open, rectRing, rotate, signedArea, sub, type Ring, type Vec } from './geometry';
import { newWall, uid, type Room, type Surface, type Vertex, type Wall } from './model';

export const vertexName = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `V${i + 1}`);

export const ringOf = (points: Vertex[]): Ring => points.map((p) => [p.x, p.y]);

export function sideLengths(points: Vertex[]): number[] {
  return points.map((p, i) => dist([p.x, p.y], [points[(i + 1) % points.length].x, points[(i + 1) % points.length].y]));
}

/** Signed turn at vertex i (radians, counter-clockwise positive). */
function turn(points: Vertex[], i: number): number {
  const n = points.length;
  const a = points[(i - 1 + n) % n];
  const b = points[i];
  const c = points[(i + 1) % n];
  const e1: Vec = [b.x - a.x, b.y - a.y];
  const e2: Vec = [c.x - b.x, c.y - b.y];
  return Math.atan2(e1[0] * e2[1] - e1[1] * e2[0], e1[0] * e2[0] + e1[1] * e2[1]);
}

const orientation = (points: Vertex[]) => (signedArea(ringOf(points)) >= 0 ? 1 : -1);

/** Interior angle at each vertex, in degrees. */
export function interiorAngles(points: Vertex[]): number[] {
  const s = orientation(points);
  return points.map((_, i) => 180 - (s * turn(points, i) * 180) / Math.PI);
}

const direction = (points: Vertex[], i: number): Vec => {
  const a = points[i];
  const b = points[(i + 1) % points.length];
  const l = dist([a.x, a.y], [b.x, b.y]);
  return l > 1e-9 ? [(b.x - a.x) / l, (b.y - a.y) / l] : [0, 0];
};

/**
 * Sets the length of side i (from vertex i to i+1) by sliding the vertices after it
 * along the side, up to the next side parallel to it, which takes up the difference: a
 * rectangle stays a rectangle and the other angles do not change. Without a parallel
 * side, the side before i takes it up.
 */
export function setSideLength(points: Vertex[], i: number, length: number): void {
  const n = points.length;
  if (length <= 0) return;
  const a = points[i];
  const b = points[(i + 1) % n];
  const l = dist([a.x, a.y], [b.x, b.y]);
  const d: Vec = l > 1e-9 ? [(b.x - a.x) / l, (b.y - a.y) / l] : [1, 0];
  let last = (i - 1 + n) % n;
  for (let k = (i + 1) % n; k !== i; k = (k + 1) % n) {
    const e = direction(points, k);
    if (Math.abs(d[0] * e[1] - d[1] * e[0]) < 1e-6 && (e[0] || e[1])) {
      last = k;
      break;
    }
  }
  const dx = d[0] * (length - l);
  const dy = d[1] * (length - l);
  for (let k = (i + 1) % n; ; k = (k + 1) % n) {
    points[k].x += dx;
    points[k].y += dy;
    if (k === last) break;
  }
}

/**
 * Sets the interior angle at vertex i by turning the vertices after it about it; the
 * last side takes up the difference. Not available for the first vertex.
 */
export function setInteriorAngle(points: Vertex[], i: number, angle: number): void {
  const n = points.length;
  if (i < 1 || i >= n - 1 || angle <= 0 || angle >= 360) return;
  const s = orientation(points);
  const wanted = (s * (180 - angle) * Math.PI) / 180;
  const delta = wanted - turn(points, i);
  const c: Vec = [points[i].x, points[i].y];
  for (let k = i + 1; k < n; k++) {
    const [x, y] = rotate(sub([points[k].x, points[k].y], c), delta);
    points[k].x = c[0] + x;
    points[k].y = c[1] + y;
  }
}

export function rectPoints(w: number, h: number): Vertex[] {
  return rectRing(0, 0, w, h).map(([x, y]) => ({ id: uid('v'), x, y }));
}

export function lShapePoints(w: number, h: number): Vertex[] {
  const pts: Vec[] = [
    [0, 0],
    [w, 0],
    [w, h / 2],
    [w / 2, h / 2],
    [w / 2, h],
    [0, h],
  ];
  return pts.map(([x, y]) => ({ id: uid('v'), x, y }));
}

/** Inserts a vertex in the middle of side i. */
export function splitSide(points: Vertex[], i: number): void {
  const a = points[i];
  const b = points[(i + 1) % points.length];
  points.splice(i + 1, 0, { id: uid('v'), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
}

/** One wall for each side of the floor, keyed by the side's first vertex; others are dropped. */
export function syncWalls(room: Room): void {
  const byEdge = new Map(room.walls.map((w) => [w.edge, w]));
  room.walls = room.points.map((p) => byEdge.get(p.id) ?? newWall(p.id));
}

export interface SurfaceInfo {
  surface: Surface;
  kind: 'floor' | 'wall';
  /** For a wall, the indices of the vertices its side runs between. */
  side?: [number, number];
  outline: Ring;
  wall?: Wall;
}

export function wallLength(room: Room, wall: Wall): number {
  const i = room.points.findIndex((p) => p.id === wall.edge);
  if (i < 0) return 0;
  return sideLengths(room.points)[i];
}

/** The rectangle a wall has when it is not drawn by hand: its side's length × tiled height. */
export function wallRect(room: Room, wall: Wall): Ring {
  return rectRing(0, 0, wallLength(room, wall), wall.height ?? room.wallHeight);
}

export function surfaces(room: Room): SurfaceInfo[] {
  const out: SurfaceInfo[] = [{ surface: room.floor, kind: 'floor', outline: ringOf(room.points) }];
  for (const wall of room.walls) {
    const i = room.points.findIndex((p) => p.id === wall.edge);
    if (i < 0) continue;
    const side: [number, number] = [i, (i + 1) % room.points.length];
    out.push({ surface: wall, kind: 'wall', wall, side, outline: wall.outline ?? wallRect(room, wall) });
  }
  return out;
}

export function findSurface(room: Room, id: string): SurfaceInfo | undefined {
  return surfaces(room).find((s) => s.surface.id === id);
}

export function roomArea(room: Room): number {
  return Math.abs(signedArea(open(ringOf(room.points))));
}
