// Variants of a room: different ways to tile the same room, to compare them. The surfaces
// hold the active variant's tiling; switching swaps it with the stored one.

import { newVariant, uid, type Room, type Tiling, type Variant, type Zone } from './model';
import { surfaces } from './rooms';

export function activeVariant(room: Room): Variant {
  return room.variants.find((v) => v.id === room.variant) ?? room.variants[0];
}

/** The tiling the surfaces hold now. */
function current(room: Room): Record<string, Tiling> {
  const out: Record<string, Tiling> = {};
  for (const s of surfaces(room)) out[s.surface.id] = { enabled: s.surface.enabled, zones: s.surface.zones };
  return out;
}

/** Puts a stored tiling on the surfaces; surfaces it does not know (new walls) are not tiled. */
function apply(room: Room, tiling: Record<string, Tiling>) {
  for (const s of surfaces(room)) {
    const t = tiling[s.surface.id];
    s.surface.enabled = t?.enabled ?? false;
    s.surface.zones = t?.zones ?? [];
  }
}

const copyZones = (zones: Zone[]): Zone[] => JSON.parse(JSON.stringify(zones)).map((z: Zone) => ({ ...z, id: uid('z') }));

export function switchVariant(room: Room, id: string): void {
  const to = room.variants.find((v) => v.id === id);
  if (!to || id === room.variant) return;
  activeVariant(room).tiling = current(room);
  apply(room, to.tiling);
  to.tiling = {};
  room.variant = id;
}

/** A new variant, a copy of the active one (or empty), made active; named "<prefix> B", C… */
export function addVariant(room: Room, copy: boolean, prefix = 'Variant'): Variant {
  const v = newVariant(nextName(room, prefix));
  const tiling = current(room);
  for (const t of Object.values(tiling)) {
    t.enabled = copy && t.enabled;
    t.zones = copy ? copyZones(t.zones) : [];
  }
  v.tiling = tiling;
  room.variants.push(v);
  switchVariant(room, v.id);
  return v;
}

/** Removes a variant; the room keeps at least one. */
export function removeVariant(room: Room, id: string): void {
  if (room.variants.length < 2) return;
  const i = room.variants.findIndex((v) => v.id === id);
  if (i < 0) return;
  if (id === room.variant) switchVariant(room, room.variants[i === 0 ? 1 : i - 1].id);
  room.variants.splice(i, 1);
}

/** The room as it is with the given variant, without changing it (a copy if not active). */
export function withVariant(room: Room, id: string): Room {
  if (id === room.variant) return room;
  const v = room.variants.find((x) => x.id === id);
  if (!v) return room;
  const copy: Room = JSON.parse(JSON.stringify(room));
  apply(copy, v.tiling);
  copy.variant = id;
  return copy;
}

/** After the room is copied with fresh surface ids: the stored tilings follow the new ids. */
export function renameSurfaces(room: Room, ids: Map<string, string>): void {
  const active = room.variants.indexOf(activeVariant(room));
  for (const v of room.variants) {
    v.id = uid('n');
    const tiling: Record<string, Tiling> = {};
    for (const [k, t] of Object.entries(v.tiling)) {
      const id = ids.get(k);
      if (id) tiling[id] = { enabled: t.enabled, zones: copyZones(t.zones) };
    }
    v.tiling = tiling;
  }
  room.variant = room.variants[active].id;
}

function nextName(room: Room, prefix: string): string {
  const used = new Set(room.variants.map((v) => v.name));
  for (let i = 0; ; i++) {
    const name = `${prefix} ${i < 26 ? String.fromCharCode(65 + i) : i + 1}`;
    if (!used.has(name)) return name;
  }
}
