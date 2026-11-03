<!-- An SVG canvas with zoom (wheel, pinch) and pan (drag the background, or any drag
     with the middle button or with Space held). Fits `fitBox` when `fitKey` changes. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { BBox, Vec } from '../core/geometry';
  import { View } from './view.svelte';

  interface Props {
    view: View;
    fitBox: BBox;
    fitKey: string;
    children: Snippet;
    /** Pointer down on the background; return true to keep it from panning. */
    onbackground?: (p: Vec, e: PointerEvent) => boolean | void;
    cursor?: string;
  }
  let { view, fitBox, fitKey, children, onbackground, cursor = 'default' }: Props = $props();

  let svg: SVGSVGElement;
  let space = $state(false);
  let pan: { x: number; y: number; tx: number; ty: number } | null = $state(null);

  let fitted = '';
  $effect(() => {
    const key = `${fitKey}|${view.w > 0 && view.h > 0}`;
    if (key !== fitted && view.w > 0 && view.h > 0 && isFinite(fitBox.minX)) {
      fitted = key;
      view.fit(fitBox);
    }
  });

  // Not an onwheel attribute: it must not be passive, to stop the page from scrolling.
  $effect(() => {
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  });

  export function local(e: { clientX: number; clientY: number }): Vec {
    const r = svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  export function world(e: { clientX: number; clientY: number }): Vec {
    const [x, y] = local(e);
    return view.toWorld(x, y);
  }

  export function refit() {
    view.fit(fitBox);
  }

  function wheel(e: WheelEvent) {
    e.preventDefault();
    const [x, y] = local(e);
    // A trackpad pinch arrives as a wheel event with ctrlKey and small deltas.
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    view.zoomAt(x, y, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
  }

  function down(e: PointerEvent) {
    const background = e.target === svg || (e.target as Element).classList?.contains('bg');
    const forced = e.button === 1 || space;
    if (!forced) {
      if (!background || e.button !== 0) return;
      if (onbackground?.(world(e), e)) return;
    }
    e.preventDefault();
    pan = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    svg.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    if (!pan) return;
    view.tx = pan.tx + e.clientX - pan.x;
    view.ty = pan.ty + e.clientY - pan.y;
  }

  function up() {
    pan = null;
  }

  function key(e: KeyboardEvent, on: boolean) {
    if (e.code !== 'Space') return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    space = on;
    if (on) e.preventDefault();
  }
</script>

<svelte:window onkeydown={(e) => key(e, true)} onkeyup={(e) => key(e, false)} />

<div class="wrap" bind:clientWidth={view.w} bind:clientHeight={view.h}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <svg
    bind:this={svg}
    width={view.w}
    height={view.h}
    style:cursor={pan ? 'grabbing' : space ? 'grab' : cursor}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    class:panning={space || !!pan}
  >
    {@render children()}
  </svg>
</div>

<style>
  .wrap {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--canvas);
  }
  svg {
    display: block;
    touch-action: none;
    user-select: none;
  }
  svg.panning :global(*) {
    pointer-events: none;
  }
</style>
