<!-- A tile drawn to scale in a small box, in its colour. -->
<script lang="ts">
  import { ringBBox } from '../core/geometry';
  import { tileRing } from '../core/grid';
  import type { Tile } from '../core/model';

  let { tile, size = 28 }: { tile: Tile; size?: number } = $props();

  const pts = $derived.by(() => {
    const ring = tileRing(tile);
    const b = ringBBox(ring);
    const k = (size - 4) / Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-9);
    return ring.map(([x, y]) => `${(size / 2 + x * k).toFixed(1)},${(size / 2 - y * k).toFixed(1)}`).join(' ');
  });
</script>

<svg width={size} height={size} viewBox="0 0 {size} {size}" aria-hidden="true">
  <polygon points={pts} fill={tile.color} stroke="rgba(0,0,0,.35)" stroke-width="1" />
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
