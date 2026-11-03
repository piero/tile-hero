<!-- A room's outline: drag the vertices on the plan, or type each side's length and
     each corner's angle. -->
<script lang="ts">
  import { ringBBox, type Vec } from '../core/geometry';
  import type { Room } from '../core/model';
  import { interiorAngles, lShapePoints, rectPoints, ringOf, roomArea, setInteriorAngle, setSideLength, sideLengths, splitSide, syncWalls, vertexName } from '../core/rooms';
  import Canvas from './Canvas.svelte';
  import Handles from './Handles.svelte';
  import { t } from './i18n.svelte';
  import Lazy3D from './Lazy3D.svelte';
  import { app } from './state.svelte';
  import Toggle3D from './Toggle3D.svelte';
  import Num from './Num.svelte';
  import { area, len, num, sideLabels, View } from './view.svelte';

  let { room }: { room: Room } = $props();

  const view = new View();
  let canvas = $state<Canvas>()!;
  let selected = $state(-1);
  let presetW = $state(400);
  let presetH = $state(300);

  const ring = $derived(ringOf(room.points));
  const sides = $derived(sideLengths(room.points));
  const angles = $derived(interiorAngles(room.points));
  const labels = $derived(room.points.map((_, i) => vertexName(i)));
  const n = $derived(room.points.length);
  const fitBox = $derived.by(() => ringBBox(ring));
  const fitKey = $derived(`${room.id}`);


  function preset(kind: 'rect' | 'L') {
    const hasLayouts = room.walls.some((w) => w.enabled);
    if (hasLayouts && !confirm(t('room.confirmShape'))) return;
    room.points = kind === 'rect' ? rectPoints(presetW, presetH) : lShapePoints(presetW, presetH);
    syncWalls(room);
    selected = -1;
    canvas.refit();
  }

  function insert(i: number) {
    splitSide(room.points, i);
    syncWalls(room);
    selected = i + 1;
  }

  function remove(i: number) {
    if (room.points.length <= 3) return;
    room.points.splice(i, 1);
    syncWalls(room);
    selected = -1;
  }

  function move(i: number, p: Vec) {
    room.points[i].x = p[0];
    room.points[i].y = p[1];
  }

  const dims = $derived(sideLabels(view, ring));
</script>

<div class="editor">
  <div class="top">
    <Toggle3D />
    <label>{t('room.name')} <input bind:value={room.name} /></label>
    <label title={t('room.wallHeightHelp')}>
      {t('room.wallHeight')} <Num bind:value={room.wallHeight} min={1} len="cm" unit="cm" />
    </label>
    <span class="muted">{t('room.area', { area: area(roomArea(room)) })}</span>
    <span class="sep"></span>
    <span class="preset">
      {t('room.newShape')}
      <Num bind:value={presetW} min={10} len="cm" unit="×" width="52px" />
      <Num bind:value={presetH} min={10} len="cm" unit="cm" width="52px" />
      <button onclick={() => preset('rect')}>{t('room.rect')}</button>
      <button onclick={() => preset('L')}>{t('room.L')}</button>
    </span>
  </div>

  <div class="body">
    <div class="plan" data-tour="shape">
      {#if app.view3d}
        <Lazy3D {room} />
      {:else}
      <Canvas bind:this={canvas} {view} {fitBox} {fitKey}>
        <path class="floor" d={view.ringPath(ring)} />
        {#each dims as l, i (i)}
          <text class="dim" x={l.x} y={l.y} transform="rotate({l.rot} {l.x} {l.y - 4})">{len(sides[i])}</text>
        {/each}
        <Handles {view} points={ring} {move} toWorld={(e) => canvas.world(e)} {insert} {remove} {labels} {selected} onselect={(i) => (selected = i)} />
      </Canvas>
      <div class="help hint noprint">{@html t('room.help')}</div>
      <button class="fit" onclick={() => canvas.refit()} title={t('view.fit')}>⤢</button>
      {/if}
    </div>

    <aside>
      <h2>{t('room.sides')}</h2>
      <table class="data">
        <thead><tr><th>{t('room.vertex')}</th><th class="num">{t('room.angle')}</th><th>{t('room.side')}</th><th class="num">{t('room.length')}</th><th></th></tr></thead>
        <tbody>
          {#each room.points as p, i (p.id)}
            <tr class:sel={i === selected} onclick={() => (selected = i)}>
              <td><b>{labels[i]}</b></td>
              <td class="num">
                {#if i >= 1 && i < n - 1}
                  <Num value={angles[i]} min={1} max={359} step={1} unit="°" width="52px" onchange={(v) => setInteriorAngle(room.points, i, v)} />
                {:else}
                  <span class="muted" title={t('room.derived')}>{num(angles[i])}°</span>
                {/if}
              </td>
              <td class="nowrap">{labels[i]}–{labels[(i + 1) % n]}</td>
              <td class="num"><Num value={sides[i]} min={0.5} step={1} len="cm" unit="cm" width="60px" onchange={(v) => setSideLength(room.points, i, v)} /></td>
              <td class="act">
                <button class="icon" title={t('room.insert')} onclick={() => insert(i)}>+</button>
                <button class="icon" title={t('room.removeVertex')} disabled={n <= 3} onclick={() => remove(i)}>✕</button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="hint">{t('room.sidesHelp', { first: labels[0], last: labels[n - 1] })}</p>
    </aside>
  </div>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .top {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--line);
  }
  .sep {
    flex: 1;
  }
  .preset {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .body {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .plan {
    flex: 1;
    position: relative;
    min-width: 0;
  }
  aside {
    width: 340px;
    border-left: 1px solid var(--line);
    padding: 14px;
    overflow: auto;
  }
  .floor {
    fill: var(--surface);
    stroke: var(--fg);
    stroke-width: 2;
  }
  .dim {
    font-size: 12px;
    text-anchor: middle;
    fill: var(--muted);
    pointer-events: none;
  }
  .help {
    position: absolute;
    left: 10px;
    bottom: 8px;
    pointer-events: none;
  }
  .fit {
    position: absolute;
    right: 10px;
    top: 10px;
  }
  tr.sel td {
    background: var(--tint);
  }
  .act,
  .nowrap {
    white-space: nowrap;
  }
</style>
