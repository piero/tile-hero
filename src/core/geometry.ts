// Plane geometry on plain tuples. Units are centimetres, y points up.
// Boolean operations (union, difference, intersection) go through polygon-clipping;
// a Multi is its format: polygons, each an outer ring followed by its holes.

import * as pcModule from 'polygon-clipping';
import type { MultiPolygon } from 'polygon-clipping';

// The ES build has only a default export, while the typings declare named ones.
const pc = ((pcModule as unknown as { default?: typeof pcModule }).default ?? pcModule) as typeof pcModule;

export type Vec = [number, number];
export type Ring = Vec[];
export type Poly = Ring[];
export type Multi = Poly[];

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const EPS = 1e-7;

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1];
export const cross = (a: Vec, b: Vec) => a[0] * b[1] - a[1] * b[0];
export const len = (a: Vec) => Math.hypot(a[0], a[1]);
export const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;

/** Rotates `p` by `angle` radians (counter-clockwise) about the origin. */
export function rotate(p: Vec, angle: number): Vec {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
}

/** A ring without the repeated closing point that polygon-clipping adds. */
export function open(ring: Ring): Ring {
  if (ring.length > 1) {
    const a = ring[0];
    const b = ring[ring.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1);
  }
  return ring;
}

/** Signed area: positive when the ring runs counter-clockwise. */
export function signedArea(ring: Ring): number {
  const r = open(ring);
  let a = 0;
  for (let i = 0; i < r.length; i++) a += cross(r[i], r[(i + 1) % r.length]);
  return a / 2;
}

export const ringArea = (ring: Ring) => Math.abs(signedArea(ring));

export function polyArea(poly: Poly): number {
  if (!poly.length) return 0;
  return poly.slice(1).reduce((a, h) => a - ringArea(h), ringArea(poly[0]));
}

export const multiArea = (m: Multi) => m.reduce((a, p) => a + polyArea(p), 0);

export function ringBBox(ring: Ring): BBox {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of ring) {
    if (x < b.minX) b.minX = x;
    if (y < b.minY) b.minY = y;
    if (x > b.maxX) b.maxX = x;
    if (y > b.maxY) b.maxY = y;
  }
  return b;
}

export function multiBBox(m: Multi): BBox {
  return unionBBox(m.map((p) => ringBBox(p[0] ?? [])));
}

export function unionBBox(boxes: BBox[]): BBox {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const x of boxes) {
    b.minX = Math.min(b.minX, x.minX);
    b.minY = Math.min(b.minY, x.minY);
    b.maxX = Math.max(b.maxX, x.maxX);
    b.maxY = Math.max(b.maxY, x.maxY);
  }
  return b;
}

export const bboxOverlap = (a: BBox, b: BBox, tol = 0) =>
  a.minX < b.maxX + tol && b.minX < a.maxX + tol && a.minY < b.maxY + tol && b.minY < a.maxY + tol;

export function centroid(ring: Ring): Vec {
  const r = open(ring);
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i];
    const q = r[(i + 1) % r.length];
    const c = cross(p, q);
    a += c;
    cx += (p[0] + q[0]) * c;
    cy += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < EPS) {
    const n = r.length || 1;
    return [r.reduce((s, p) => s + p[0], 0) / n, r.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export function pointInRing(p: Vec, ring: Ring): boolean {
  const r = open(ring);
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPoly(p: Vec, poly: Poly): boolean {
  if (!poly.length || !pointInRing(p, poly[0])) return false;
  return !poly.slice(1).some((h) => pointInRing(p, h));
}

export const pointInMulti = (p: Vec, m: Multi) => m.some((poly) => pointInPoly(p, poly));

/** True when segments ab and cd touch or cross. */
export function segmentsTouch(a: Vec, b: Vec, c: Vec, d: Vec, tol = 1e-6): boolean {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  const qp = sub(c, a);
  if (Math.abs(den) < 1e-12) {
    // Parallel: they touch only if collinear and overlapping.
    if (Math.abs(cross(qp, r)) > tol * Math.max(1, len(r))) return false;
    const rr = dot(r, r) || 1;
    const t0 = dot(qp, r) / rr;
    const t1 = t0 + dot(s, r) / rr;
    return Math.max(t0, t1) >= -tol && Math.min(t0, t1) <= 1 + tol;
  }
  const t = cross(qp, s) / den;
  const u = cross(qp, r) / den;
  return t >= -tol && t <= 1 + tol && u >= -tol && u <= 1 + tol;
}

export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, add(a, scale(ab, t)));
}

/** All edges of a Multi as [start, end] pairs. */
export function multiEdges(m: Multi): [Vec, Vec][] {
  const out: [Vec, Vec][] = [];
  for (const poly of m)
    for (const ring of poly) {
      const r = open(ring);
      for (let i = 0; i < r.length; i++) out.push([r[i], r[(i + 1) % r.length]]);
    }
  return out;
}

// --- Boolean operations -------------------------------------------------------

function clean(m: Multi): Multi {
  return m
    .map((poly) => poly.map(open).filter((r) => r.length >= 3))
    .filter((poly) => poly.length && ringArea(poly[0]) > EPS);
}

/**
 * Runs an operation on its operands. polygon-clipping can fail on points that almost
 * coincide: it is tried again with the points rounded, finely and then to 0.001 cm.
 */
function safe(op: (ms: Multi[]) => unknown, operands: Multi[], fallback: Multi): Multi {
  for (const grid of [0, 1e9, 1e6, 1e3]) {
    try {
      const ms = grid ? operands.map((m) => m.map((p) => p.map((r) => r.map(([x, y]): Vec => [Math.round(x * grid) / grid, Math.round(y * grid) / grid])))) : operands;
      return clean(op(ms) as Multi);
    } catch {
      // Tried again on a coarser grid.
    }
  }
  return fallback;
}

const geom = (m: Multi) => m as unknown as MultiPolygon;

export const union = (...ms: Multi[]): Multi =>
  ms.length ? safe(([a, ...bs]) => pc.union(geom(a), ...bs.map(geom)), ms, ms[0]) : [];

export const intersection = (a: Multi, b: Multi): Multi => safe(([p, q]) => pc.intersection(geom(p), geom(q)), [a, b], []);

export const difference = (a: Multi, ...bs: Multi[]): Multi =>
  bs.length ? safe(([p, ...qs]) => pc.difference(geom(p), ...qs.map(geom)), [a, ...bs], a) : a;

/** A simple ring (any orientation) as a Multi. */
export const ringToMulti = (ring: Ring): Multi => (ring.length >= 3 ? [[ring]] : []);

export const rectRing = (x: number, y: number, w: number, h: number): Ring => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

/** A side of a ring and the strip within `width` of it, inside. */
export interface SideStrip {
  /** Start and end of the side. */
  a: Vec;
  b: Vec;
  /** Unit vectors along the side and across it, inwards. */
  d: Vec;
  n: Vec;
  length: number;
  strip: Multi;
}

/**
 * The strips of `outline` within `width` of each side, measured perpendicularly. At reflex
 * corners the strips are extended just enough to meet (by at most `width`, for corners
 * sharper than 90°); they are not clipped to the outline.
 */
export function sideStrips(outline: Ring, width: number): SideStrip[] {
  const r = open(outline);
  if (r.length < 3 || width <= 0) return [];
  const sign = signedArea(r) >= 0 ? 1 : -1;
  const out: SideStrip[] = [];
  const reach = (i: number) => {
    const p = r[i % r.length];
    const u = sub(p, r[(i - 1 + r.length) % r.length]);
    const v = sub(r[(i + 1) % r.length], p);
    const turn = Math.atan2(cross(u, v), dot(u, v)) * sign;
    return turn < 0 ? width * Math.min(1, Math.tan(Math.min(-turn, Math.PI / 2) / 2)) : 0;
  };
  for (let i = 0; i < r.length; i++) {
    const a = r[i];
    const b = r[(i + 1) % r.length];
    const l = dist(a, b);
    if (l < EPS) continue;
    const d = scale(sub(b, a), 1 / l);
    // Inward normal: left of the side for a counter-clockwise ring.
    const n: Vec = scale([-d[1], d[0]], sign);
    const a2 = sub(a, scale(d, reach(i)));
    const b2 = add(b, scale(d, reach(i + 1)));
    const across = scale(n, width);
    out.push({ a, b, d, n, length: l, strip: [[[a2, b2, add(b2, across), add(a2, across)]]] });
  }
  return out;
}

/**
 * The band of `outline` within `width` of its edges, measured perpendicularly, with
 * mitred inner corners: the union of its side strips, inside the outline.
 */
export function borderBand(outline: Ring, width: number): Multi {
  const strips = sideStrips(outline, width);
  return strips.length ? intersection(ringToMulti(open(outline)), union(...strips.map((s) => s.strip))) : [];
}
