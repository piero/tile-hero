// Where each surface lies in the room, in 3D. World axes: x as on the plan, y up, z
// towards the viewer of the plan (a plan point (x, y) is at (x, 0, -y)); centimetres.
// A surface's own coordinates (x, y) map to origin + x·u + y·v, and its tiles face n,
// into the room; n = u × v.

import { signedArea, type Vec } from './geometry';
import type { Room } from './model';
import { ringOf, type SurfaceInfo } from './rooms';

export type Vec3 = [number, number, number];

export interface Frame {
  origin: Vec3;
  u: Vec3;
  v: Vec3;
  n: Vec3;
}

const plan = (p: Vec): Vec3 => [p[0], 0, -p[1]];

export const FLOOR_FRAME: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0] };

/**
 * A wall is seen from inside the room: its x runs from the left end, as you face it, to
 * the right end, and its y is the height from the floor.
 */
export function surfaceFrame(room: Room, info: SurfaceInfo): Frame {
  if (info.kind === 'floor' || !info.wall) return FLOOR_FRAME;
  const pts = room.points;
  const i = pts.findIndex((p) => p.id === info.wall!.edge);
  const a: Vec = [pts[i].x, pts[i].y];
  const b: Vec = [pts[(i + 1) % pts.length].x, pts[(i + 1) % pts.length].y];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const d: Vec = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  // Inward normal: left of the side for a counter-clockwise outline.
  const s = signedArea(ringOf(pts)) >= 0 ? 1 : -1;
  const inward: Vec = [-d[1] * s, d[0] * s];
  // Facing the wall (-inward), your left hand points along `left`.
  const left: Vec = [inward[1], -inward[0]];
  const start = a[0] * left[0] + a[1] * left[1] > b[0] * left[0] + b[1] * left[1] ? a : b;
  return { origin: plan(start), u: plan([-left[0], -left[1]]), v: [0, 1, 0], n: plan(inward) };
}

export function toWorld(f: Frame, p: Vec, depth = 0): Vec3 {
  return [0, 1, 2].map((k) => f.origin[k] + f.u[k] * p[0] + f.v[k] * p[1] + f.n[k] * depth) as Vec3;
}
