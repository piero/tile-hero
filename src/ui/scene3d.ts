// The room in 3D (Three.js): each surface's tiles extruded by their thickness, laid on
// a recessed joint layer, with the untiled parts as plaster. Tiles of one kind on one
// surface are merged into a single mesh, so thousands of tiles stay smooth. Doors and
// windows are set back in the wall; obstacles on the floor are low white blocks.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { intersection, rectRing, ringToMulti, type Multi } from '../core/geometry';
import { computeLayout } from '../core/layout';
import type { Hole, HoleKind, Room, Tile } from '../core/model';
import { surfaces } from '../core/rooms';
import { surfaceFrame, type Frame } from '../core/space';

export interface SurfaceObject {
  id: string;
  group: THREE.Group;
  frame: Frame;
  /** Middle of the surface, in world coordinates. */
  centre: THREE.Vector3;
  size: number;
}

const PLASTER = '#efebe4';
const JOINT = '#cdc8be';
/** Joints sit this far below the tiles' face, as a fraction of the thickness. */
const JOINT_DEPTH = 0.35;
/** How each kind of hole looks; an opening is left empty. */
const HOLES: Partial<Record<HoleKind, { color: string; roughness: number; opacity?: number; z: number; depth?: number }>> = {
  door: { color: '#8a6648', roughness: 0.7, z: -4 },
  window: { color: '#a8cde0', roughness: 0.1, opacity: 0.45, z: -8 },
  obstacle: { color: '#f4f3ef', roughness: 0.3, z: 0, depth: 4 },
};

function shapes(m: Multi): THREE.Shape[] {
  return m.map((poly) => {
    const shape = new THREE.Shape(poly[0].map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of poly.slice(1)) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    return shape;
  });
}

function flat(m: Multi, depth: number): THREE.BufferGeometry | null {
  if (!m.length) return null;
  const g = new THREE.ShapeGeometry(shapes(m));
  g.translate(0, 0, depth);
  return g;
}

function basis(f: Frame): THREE.Matrix4 {
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.u), new THREE.Vector3(...f.v), new THREE.Vector3(...f.n));
  return m.setPosition(...f.origin);
}

const materials = new Map<string, THREE.MeshStandardMaterial>();
function material(color: string, roughness = 0.55, opacity = 1): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${opacity}`;
  let m = materials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, side: THREE.DoubleSide, transparent: opacity < 1, opacity });
    materials.set(key, m);
  }
  return m;
}

/** A door, a window or an obstacle, inside the surface's outline; nothing for an opening. */
function holeMesh(h: Hole, outline: Multi): THREE.Mesh | null {
  const look = HOLES[h.kind];
  const area = intersection(ringToMulti(rectRing(h.x, h.y, h.w, h.h)), outline);
  if (!look || !area.length) return null;
  const g = look.depth ? new THREE.ExtrudeGeometry(shapes(area), { depth: look.depth, bevelEnabled: false, curveSegments: 1 }) : flat(area, 0)!;
  g.translate(0, 0, look.z);
  const m = mesh(g, material(look.color, look.roughness, look.opacity));
  if (look.opacity) m.castShadow = false;
  return m;
}

function mesh(g: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const out = new THREE.Mesh(g, mat);
  out.castShadow = true;
  out.receiveShadow = true;
  return out;
}

/** All the surfaces of the room: tiled ones with their tiles, the others as plaster. */
export function buildRoom(room: Room, tiles: Tile[], hidden: ReadonlySet<string> = new Set()): SurfaceObject[] {
  const byId = new Map(tiles.map((t) => [t.id, t]));
  return surfaces(room).map((info) => {
    const frame = surfaceFrame(room, info);
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.matrix.copy(basis(frame));
    const layout = computeLayout(info, tiles, hidden);
    const tiled = info.surface.enabled ? layout.zones.filter((z) => !hidden.has(z.zone.id) && z.cells.some((c) => c.tileId)) : [];
    // Plaster where nothing is laid, joints under the tiles.
    const plaster = flat(layout.base, 0);
    if (plaster) group.add(mesh(plaster, material(PLASTER, 0.9)));
    const outline = ringToMulti(info.outline);
    for (const h of info.surface.holes) {
      const m = holeMesh(h, outline);
      if (m) group.add(m);
    }
    const byTile = new Map<string, THREE.BufferGeometry[]>();
    for (const z of tiled) {
      for (const c of z.cells) {
        const t = byId.get(c.tileId);
        if (!t) continue;
        const depth = Math.max(0.3, t.thickness / 10);
        const g = new THREE.ExtrudeGeometry(shapes(c.pieces), { depth, bevelEnabled: false, curveSegments: 1 });
        if (!byTile.has(t.id)) byTile.set(t.id, []);
        byTile.get(t.id)!.push(g);
      }
      const joints = flat(z.region, (1 - JOINT_DEPTH) * Math.max(0.3, (z.tile?.thickness ?? 8) / 10));
      if (joints) group.add(mesh(joints, material(JOINT, 0.95)));
    }
    for (const [id, list] of byTile) {
      const merged = mergeGeometries(list.map((g) => g.toNonIndexed()));
      list.forEach((g) => g.dispose());
      if (merged) group.add(mesh(merged, material(byId.get(id)!.color, 0.45)));
    }
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = Math.max(1, box.getSize(new THREE.Vector3()).length());
    return { id: info.surface.id, group, frame, centre: box.getCenter(new THREE.Vector3()), size };
  });
}

export function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}
