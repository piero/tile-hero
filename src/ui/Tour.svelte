<!-- The tutorial: a walk through the app, one part of the screen at a time. Each step can
     first switch page or open a surface, then highlights its element (marked with
     data-tour="…") and explains it. Started only from the Tutorial button. -->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { surfaces } from '../core/rooms';
  import { t, type Key } from './i18n.svelte';
  import { app } from './state.svelte';

  let { onclose }: { onclose: () => void } = $props();

  interface Step {
    id: string;
    /** data-tour of the element to highlight; none for a message in the middle. */
    target?: string;
    /** Puts the screen in the state the step talks about. */
    before?: () => void;
  }

  const rooms = () => {
    app.tab = 'rooms';
    app.view3d = false;
  };
  /** The open room's floor, or its first tiled wall. */
  const tiled = () => surfaces(app.room).find((s) => s.surface.enabled);
  const openSurface = () => {
    rooms();
    app.surfaceId = tiled()?.surface.id ?? '';
  };

  const STEPS: Step[] = [
    { id: 'welcome' },
    { id: 'tabs', target: 'tabs' },
    { id: 'tiles', target: 'tiles', before: () => (app.tab = 'library') },
    { id: 'libraryFiles', target: 'library-files', before: () => (app.tab = 'library') },
    { id: 'rooms', target: 'rooms', before: rooms },
    { id: 'shape', target: 'shape', before: () => (rooms(), (app.surfaceId = '')) },
    { id: 'surfaces', target: 'surfaces', before: rooms },
    { id: 'zones', target: 'zones', before: openSurface },
    { id: 'palette', target: 'palette', before: openSurface },
    { id: 'view3d', target: 'view3d', before: openSurface },
    { id: 'variants', target: 'variants', before: rooms },
    { id: 'summary', target: 'buy', before: () => (app.tab = 'summary') },
    { id: 'actions', target: 'actions' },
    { id: 'end' },
  ];

  let i = $state(0);
  const step = $derived(STEPS[i]);
  /** The highlighted element's box, or null for a step in the middle of the screen. */
  let box = $state<DOMRect | null>(null);
  let card = $state<HTMLElement>();
  let pos = $state({ x: 0, y: 0 });

  const PAD = 6;
  const GAP = 12;

  /** The first visible element with this data-tour (the same mark can be in a hidden editor). */
  function find(name: string): Element | null {
    for (const el of document.querySelectorAll(`[data-tour="${name}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
    return null;
  }

  async function show() {
    step.before?.();
    await tick();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const el = step.target ? find(step.target) : null;
    el?.scrollIntoView({ block: 'nearest' });
    box = el ? el.getBoundingClientRect() : null;
    await tick();
    place();
  }

  /** Next to the element: below, above, beside it, or over it if it fills the screen. */
  function place() {
    const w = card?.offsetWidth ?? 340;
    const h = card?.offsetHeight ?? 160;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const clampX = (x: number) => Math.max(12, Math.min(x, vw - w - 12));
    const clampY = (y: number) => Math.max(12, Math.min(y, vh - h - 12));
    if (!box) return void (pos = { x: (vw - w) / 2, y: (vh - h) / 2 });
    const b = box;
    const cx = clampX(b.left + b.width / 2 - w / 2);
    if (b.bottom + PAD + GAP + h < vh) pos = { x: cx, y: b.bottom + PAD + GAP };
    else if (b.top - PAD - GAP - h > 0) pos = { x: cx, y: b.top - PAD - GAP - h };
    else if (b.right + PAD + GAP + w < vw) pos = { x: b.right + PAD + GAP, y: clampY(b.top) };
    else if (b.left - PAD - GAP - w > 0) pos = { x: b.left - PAD - GAP - w, y: clampY(b.top) };
    else pos = { x: cx, y: clampY(b.top + b.height / 2 - h / 2) };
  }

  // Again at every step; what show() reads on the way (the project, the page) isn't a reason to.
  $effect(() => {
    void i;
    untrack(show);
  });

  const go = (d: number) => {
    const n = i + d;
    if (n < 0) return;
    if (n >= STEPS.length) onclose();
    else i = n;
  };

  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape') onclose();
    else if (e.key === 'ArrowRight' || e.key === 'Enter') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const text = (part: 'title' | 'text') => t(`tour.${step.id}.${part}` as Key);
</script>

<svelte:window onkeydown={keys} onresize={show} />

<!-- Clicks outside the card are caught, so the tutorial isn't left half way by accident. -->
<div class="veil" class:dim={!box}></div>
{#if box}
  <div class="hole" style:left="{box.left - PAD}px" style:top="{box.top - PAD}px" style:width="{box.width + 2 * PAD}px" style:height="{box.height + 2 * PAD}px"></div>
{/if}
<div class="card" bind:this={card} role="dialog" aria-modal="true" aria-labelledby="tour-title" style:left="{pos.x}px" style:top="{pos.y}px">
  <div class="head">
    <b id="tour-title">{text('title')}</b>
    <button class="icon" title={t('tour.close')} aria-label={t('tour.close')} onclick={onclose}>✕</button>
  </div>
  <p>{@html text('text')}</p>
  <div class="foot">
    <span class="muted small">{t('tour.count', { n: i + 1, total: STEPS.length })}</span>
    <span class="grow"></span>
    {#if i > 0}<button onclick={() => go(-1)}>{t('tour.back')}</button>{/if}
    <!-- svelte-ignore a11y_autofocus -->
    <button class="primary" autofocus onclick={() => go(1)}>{t(i === STEPS.length - 1 ? 'tour.done' : 'tour.next')}</button>
  </div>
</div>

<style>
  .veil {
    position: fixed;
    inset: 0;
    z-index: 300;
  }
  .veil.dim {
    background: rgba(0, 0, 0, 0.45);
  }
  .hole {
    position: fixed;
    z-index: 300;
    border-radius: 8px;
    box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.45);
    outline: 2px solid var(--accent);
    pointer-events: none;
    transition: all 0.2s ease;
  }
  .card {
    position: fixed;
    z-index: 301;
    width: 340px;
    box-sizing: border-box;
    padding: 14px 16px 12px;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
    transition:
      left 0.2s ease,
      top 0.2s ease;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 15px;
  }
  p {
    margin: 8px 0 12px;
    line-height: 1.5;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .grow {
    flex: 1;
  }
</style>
