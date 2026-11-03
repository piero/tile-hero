// Mapping between surface coordinates (cm, y up) and the pixels of a canvas, with zoom
// and pan. Everything is drawn in pixels, so strokes and labels keep their size.

import type { BBox, Multi, Ring, Vec } from '../core/geometry';
import { locale } from './i18n.svelte';

export class View {
  w = $state(800);
  h = $state(600);
  s = $state(1);
  tx = $state(0);
  ty = $state(0);

  fit(b: BBox, pad = 48) {
    const bw = Math.max(1, b.maxX - b.minX);
    const bh = Math.max(1, b.maxY - b.minY);
    this.s = Math.max(0.01, Math.min((this.w - 2 * pad) / bw, (this.h - 2 * pad) / bh));
    this.tx = (this.w - bw * this.s) / 2 - b.minX * this.s;
    this.ty = (this.h + bh * this.s) / 2 + b.minY * this.s;
  }

  x = (x: number) => this.tx + x * this.s;
  y = (y: number) => this.ty - y * this.s;
  pt = (p: Vec): Vec => [this.tx + p[0] * this.s, this.ty - p[1] * this.s];

  toWorld(sx: number, sy: number): Vec {
    return [(sx - this.tx) / this.s, (this.ty - sy) / this.s];
  }

  zoomAt(sx: number, sy: number, factor: number) {
    const s = Math.min(200, Math.max(0.02, this.s * factor));
    const k = s / this.s;
    this.tx = sx - (sx - this.tx) * k;
    this.ty = sy - (sy - this.ty) * k;
    this.s = s;
  }

  points(ring: Ring): string {
    return ring.map((p) => `${(this.tx + p[0] * this.s).toFixed(1)},${(this.ty - p[1] * this.s).toFixed(1)}`).join(' ');
  }

  /** SVG path data for a ring or a whole Multi (use fill-rule evenodd). */
  ringPath(ring: Ring): string {
    if (!ring.length) return '';
    return 'M' + ring.map((p) => `${(this.tx + p[0] * this.s).toFixed(1)} ${(this.ty - p[1] * this.s).toFixed(1)}`).join('L') + 'Z';
  }

  path(m: Multi): string {
    return m.map((poly) => poly.map((r) => this.ringPath(r)).join('')).join('');
  }
}

/** A length in cm as people write it: no needless decimals. */
export function cm(x: number, digits = 1): string {
  return (+x.toFixed(digits)).toLocaleString(locale());
}

export function m2(cm2: number): string {
  return (cm2 / 10000).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Where to write the length of each side: outside the middle of the side, along it. */
export function sideLabels(view: View, ring: Ring): { x: number; y: number; rot: number }[] {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    area += p[0] * q[1] - q[0] * p[1];
  }
  // Outward normal on screen (y down) of a ring that is counter-clockwise in y-up.
  const sign = area > 0 ? 1 : -1;
  return ring.map((p, i) => {
    const a = view.pt(p);
    const b = view.pt(ring[(i + 1) % ring.length]);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    let rot = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (rot > 90) rot -= 180;
    if (rot < -90) rot += 180;
    return { x: (a[0] + b[0]) / 2 + (-dy / l) * sign * 14, y: (a[1] + b[1]) / 2 + (dx / l) * sign * 14 + 4, rot };
  });
}
