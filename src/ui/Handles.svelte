<!-- Draggable vertices of a polygon, drawn inside a Canvas. Drags snap to whole
     centimetres (inches with imperial units) and to the neighbours' x or y (hold Alt for a free drag); the + in the
     middle of a side adds a vertex there, double-clicking a vertex removes it. -->
<svelte:options namespace="svg" />

<script lang="ts">
  import { CM_PER_INCH, imperial, t } from './i18n.svelte';
  import type { Vec } from '../core/geometry';
  import type { View } from './view.svelte';

  interface Props {
    view: View;
    points: Vec[];
    /** Moves vertex i to p; p is already snapped. */
    move: (i: number, p: Vec) => void;
    toWorld: (e: PointerEvent) => Vec;
    insert?: (afterIndex: number) => void;
    remove?: (i: number) => void;
    labels?: string[];
    color?: string;
    selected?: number;
    onselect?: (i: number) => void;
    ondone?: () => void;
  }
  let { view, points, move, toWorld, insert, remove, labels, color = 'var(--accent)', selected = -1, onselect, ondone }: Props = $props();

  let drag: { i: number; off: Vec } | null = null;

  function down(e: PointerEvent, i: number) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const w = toWorld(e);
    drag = { i, off: [points[i][0] - w[0], points[i][1] - w[1]] };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    onselect?.(i);
  }

  function dragMove(e: PointerEvent) {
    if (!drag) return;
    const w = toWorld(e);
    let p: Vec = [w[0] + drag.off[0], w[1] + drag.off[1]];
    if (!e.altKey) {
      const u = imperial() ? CM_PER_INCH : 1;
      p = [Math.round(p[0] / u) * u, Math.round(p[1] / u) * u];
      const tol = 8 / view.s;
      const n = points.length;
      for (const q of [points[(drag.i - 1 + n) % n], points[(drag.i + 1) % n]]) {
        if (Math.abs(q[0] - p[0]) < tol) p[0] = q[0];
        if (Math.abs(q[1] - p[1]) < tol) p[1] = q[1];
      }
    }
    move(drag.i, p);
  }

  function up() {
    if (drag) ondone?.();
    drag = null;
  }

  function label(i: number): Vec {
    // Outside the polygon, along the bisector at the vertex.
    const n = points.length;
    const [x, y] = view.pt(points[i]);
    const a = view.pt(points[(i - 1 + n) % n]);
    const b = view.pt(points[(i + 1) % n]);
    let dx = x - (a[0] + b[0]) / 2;
    let dy = y - (a[1] + b[1]) / 2;
    const l = Math.hypot(dx, dy) || 1;
    return [x + (dx / l) * 16, y + (dy / l) * 16 + 4];
  }
</script>

{#if insert}
  {#each points as p, i (i)}
    {@const q = points[(i + 1) % points.length]}
    {@const [mx, my] = view.pt([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <g class="add" transform="translate({mx},{my})" onpointerdown={(e) => { e.stopPropagation(); insert(i); }}>
      <title>{t('handles.add')}</title>
      <circle r="7" />
      <path d="M-3.5 0H3.5M0 -3.5V3.5" />
    </g>
  {/each}
{/if}

{#each points as p, i (i)}
  {@const [x, y] = view.pt(p)}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <circle
    class="vertex"
    class:sel={i === selected}
    cx={x}
    cy={y}
    r="7"
    style:--c={color}
    onpointerdown={(e) => down(e, i)}
    onpointermove={dragMove}
    onpointerup={up}
    onpointercancel={up}
    ondblclick={() => remove && points.length > 3 && remove(i)}
  >
    <title>{t(remove ? 'handles.dragRemove' : 'handles.drag', { name: labels?.[i] ?? '' })}</title>
  </circle>
  {#if labels}
    {@const [lx, ly] = label(i)}
    <text class="lbl" x={lx} y={ly}>{labels[i]}</text>
  {/if}
{/each}

<style>
  .vertex {
    fill: var(--bg);
    stroke: var(--c);
    stroke-width: 2.5;
    cursor: move;
  }
  .vertex:hover,
  .vertex.sel {
    fill: var(--c);
  }
  .add {
    cursor: copy;
    opacity: 0.55;
  }
  .add:hover {
    opacity: 1;
  }
  .add circle {
    fill: var(--bg);
    stroke: var(--muted);
  }
  .add path {
    stroke: var(--fg);
    stroke-width: 1.5;
  }
  .lbl {
    font-size: 12px;
    font-weight: 700;
    fill: var(--fg);
    text-anchor: middle;
    pointer-events: none;
    paint-order: stroke;
    stroke: var(--canvas);
    stroke-width: 3px;
  }
</style>
