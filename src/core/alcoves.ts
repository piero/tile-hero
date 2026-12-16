// Alcoves of a room: small recesses in its outline, which a border can fill instead of
// following their walls.

import { add, borderBand, cross, difference, dist, dot, intersection, multiArea, open, ringArea, ringToMulti, scale, signedArea, sub, type Multi, type Ring, type Vec } from './geometry';

export interface Alcove {
  /** Its outline; the last side, from the last point to the first, is the mouth. */
  ring: Ring;
  /** How far it goes in from the mouth. */
  depth: number;
}

/** An alcove takes at most this share of the room… */
const MAX_AREA = 0.25;
/** …and its mouth this share of the room's extent along it: else it is a part of the room. */
const MAX_MOUTH = 0.6;

/**
 * The recesses of an outline. A mouth goes from one inward corner to the next or, for a
 * recess at the end of a wall, carries on the line of a wall to the wall facing it.
 */
export function findAlcoves(outline: Ring): Alcove[] {
  const r = straighten(outline);
  const n = r.length;
  if (n < 5) return [];
  const at = (i: number) => r[((i % n) + n) % n];
  const inward = r.map((p, i) => cross(sub(p, at(i - 1)), sub(at(i + 1), p)) < 0);
  const out: Alcove[] = [];

  const alcove = (ring: Ring): Alcove | undefined => {
    const mouth = sub(ring[0], ring[ring.length - 1]);
    const width = dist(ring[0], ring[ring.length - 1]);
    if (ring.length < 3 || width < 1 || signedArea(ring) <= 0) return;
    const along = scale(mouth, 1 / width);
    const extent = r.map((p) => dot(p, along));
    if (width > MAX_MOUTH * (Math.max(...extent) - Math.min(...extent))) return;
    const area = ringArea(ring);
    if (area > MAX_AREA * ringArea(r)) return;
    const depth = Math.max(...ring.map((p) => Math.abs(cross(along, sub(p, ring[0])))));
    if (depth < 1) return;
    // The mouth must not cross other walls.
    if (multiArea(intersection(ringToMulti(ring), ringToMulti(r))) < area - 1) return;
    return { ring, depth };
  };

  /** Where the line from corner i, going on in direction d, meets a wall: the wall and point. */
  const hit = (i: number, d: Vec): { wall: number; p: Vec } | undefined => {
    let best: { wall: number; p: Vec } | undefined;
    let min = Infinity;
    for (let m = 0; m < n; m++) {
      if (m === i || m === (i - 1 + n) % n) continue;
      const side = sub(at(m + 1), at(m));
      const den = cross(d, side);
      if (Math.abs(den) < 1e-9) continue;
      const to = sub(at(m), at(i));
      const t = cross(to, side) / den;
      const u = cross(to, d) / den;
      if (t > 1e-6 && t < min && u >= -1e-9 && u <= 1 + 1e-9) {
        min = t;
        best = { wall: m, p: add(at(i), scale(d, t)) };
      }
    }
    return best;
  };

  /** The corners from i up to the next inward one, left out. */
  const chainFrom = (i: number) => {
    const chain: Ring = [at(i)];
    for (let k = i + 1; k < i + n && !inward[k % n]; k++) chain.push(at(k));
    return chain;
  };

  // Mouths between two inward corners; those corners have no other.
  const paired = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (!inward[i]) continue;
    const chain = chainFrom(i);
    const next = (i + chain.length) % n;
    const found = next !== i && alcove([...chain, at(next)]);
    if (!found) continue;
    out.push(found);
    paired.add(i).add(next);
  }

  // Mouths on the line of a wall. Either wall of the corner may be the alcove's own: the
  // smaller of the two parts cut off is the alcove.
  for (let i = 0; i < n; i++) {
    if (!inward[i] || paired.has(i)) continue;
    const chain = chainFrom(i);
    const found: (Alcove | undefined)[] = [];
    const ahead = hit(i, sub(at(i), at(i - 1)));
    if (ahead) {
      const count = (ahead.wall - i + n) % n;
      if (count >= 1 && count < chain.length) found.push(alcove([...chain.slice(0, count + 1), ahead.p]));
    }
    const back = hit(i, sub(at(i), at(i + 1)));
    if (back) {
      const count = (i - back.wall - 1 + n) % n;
      const corners = Array.from({ length: count }, (_, c) => (back.wall + 1 + c) % n);
      if (count >= 1 && corners.every((c) => !inward[c])) found.push(alcove([back.p, ...corners.map(at), at(i)]));
    }
    const [smallest] = found.filter((a) => !!a).sort((a, b) => ringArea(a.ring) - ringArea(b.ring));
    if (smallest) out.push(smallest);
  }
  return out;
}

/**
 * The band of a border: within `width` of the walls. Alcoves up to `alcoves` deep are
 * filled, and the border runs straight across their mouths.
 */
export function borderRegion(outline: Ring, width: number, alcoves = 0): Multi {
  const filled = alcoves > 0 && width > 0 ? findAlcoves(outline).filter((a) => a.depth <= alcoves + 0.05) : [];
  if (!filled.length) return borderBand(outline, width);
  const room = ringToMulti(open(outline));
  const main = difference(room, ...filled.map((a) => ringToMulti(a.ring)));
  const inside = main.flatMap((poly) => {
    const ring = straighten(poly[0]);
    return difference(ringToMulti(ring), borderBand(ring, width));
  });
  return inside.length ? difference(room, inside) : room;
}

/** The ring counter-clockwise, without repeated points and points along a straight side. */
function straighten(ring: Ring): Ring {
  let r = open(ring).filter((p, i, all) => dist(p, all[(i + 1) % all.length]) > 1e-3);
  if (signedArea(r) < 0) r = r.reverse();
  return r.filter((p, i) => {
    const a = r[(i - 1 + r.length) % r.length];
    const b = r[(i + 1) % r.length];
    return Math.abs(cross(sub(p, a), sub(b, p))) > 1e-4 * dist(a, p) * dist(p, b);
  });
}
