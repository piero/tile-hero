<!-- The tile layout of a floor or wall. The surface is split into zones (border, centre,
     drawn zones); each zone has a palette of tiles of one shape and size, and its grid is
     coloured cell by cell with the palette's tiles. -->
<script lang="ts">
  import { findAlcoves } from '../core/alcoves';
  import { countTiles, type TileCount } from '../core/count';
  import { add, multiBBox, rad, ringBBox, rotate, type Vec } from '../core/geometry';
  import { drawingExtender } from '../core/extend';
  import { lattice } from '../core/grid';
  import { alongWalls, computeLayout } from '../core/layout';
  import { canReplace, compatible, newZone, patternsFor, replaceTile, tileSize, uid, type Hole, type Room, type Tile, type Zone } from '../core/model';
  import { MOTIFS, motifsFor, motifTile as motifTileOf, type MotifKind } from '../core/motifs';
  import { findSurface, wallRect } from '../core/rooms';
  import { activeVariant } from '../core/variants';
  import Canvas from './Canvas.svelte';
  import Handles from './Handles.svelte';
  import Help from './Help.svelte';
  import { areaUnit, describeTile, lenValue, motifName, patternName, shapeName, surfaceName, t, tn, type Key } from './i18n.svelte';
  import Lazy3D from './Lazy3D.svelte';
  import Toggle3D from './Toggle3D.svelte';
  import Num from './Num.svelte';
  import { app } from './state.svelte';
  import TileIcon from './TileIcon.svelte';
  import { area, len, sideLabels, View } from './view.svelte';

  let { room, surfaceId }: { room: Room; surfaceId: string } = $props();

  type Tool = 'paint' | 'grid' | 'shape';
  /** The palette's eraser: leaves cells without a tile. */
  const EMPTY = '';

  const view = new View();
  let canvas = $state<Canvas>()!;
  let tool = $state<Tool>('paint');
  let zoneId = $state('');
  let holeId = $state('');
  let brushId = $state<string | null>(null);
  let showCuts = $state(true);

  const info = $derived(findSurface(room, surfaceId)!);
  const name = $derived(surfaceName(info));
  const surface = $derived(info.surface);
  const tiles = $derived(app.project.tiles);
  /** What is drawn: hidden zones are left out, and the zones below them fill their place. */
  const layout = $derived(computeLayout(info, tiles, app.hiddenZones));
  /** What is laid, for counting: every zone. */
  const laid = $derived(app.hiddenZones.size ? computeLayout(info, tiles) : layout);
  const zone = $derived(surface.zones.find((z) => z.id === zoneId) ?? surface.zones.at(-1));
  const zoneIndex = $derived(zone ? surface.zones.indexOf(zone) : -1);
  const zoneTile = $derived(zone ? app.tile(zone.grid.tileId) : undefined);
  const palette = $derived(zone ? zone.tiles.map((id) => app.tile(id)).filter((t): t is Tile => !!t) : []);
  /** Library tiles that can join the zone's palette. */
  const addable = $derived(zone ? tiles.filter((t) => !zone.tiles.includes(t.id) && (!zoneTile || compatible(t, zoneTile))) : []);
  const brush = $derived(brushId === EMPTY ? EMPTY : (palette.find((t) => t.id === brushId) ?? palette[0])?.id ?? EMPTY);
  const fitBox = $derived(ringBBox(info.outline));
  const alcoveDepth = $derived(Math.ceil(Math.max(0, ...findAlcoves(info.outline).map((a) => a.depth))));
  const dims = $derived(sideLabels(view, info.outline));
  const tileColor = $derived(new Map(tiles.map((t) => [t.id, t.color])));
  /** A border laid along the walls has no grid of its own to move. */
  const walled = $derived(!!zone && !!zoneTile && alongWalls(zone, zoneTile));
  $effect(() => {
    if (walled && tool === 'grid') tool = 'paint';
  });
  const origin = $derived(zone && zoneTile && !walled ? view.pt([layout.corner[0] + zone.grid.originX, layout.corner[1] + zone.grid.originY]) : null);
  const painted = $derived(laid.zones[zoneIndex]?.cells.filter((c) => c.tileId).length ?? 0);
  const cellCount = $derived(laid.zones[zoneIndex]?.cells.length ?? 0);

  // Counting can take a moment on large surfaces: done after a pause, not on every stroke.
  let counts = $state<TileCount[]>([]);
  $effect(() => {
    const l = laid;
    const s = $state.snapshot(app.project.settings);
    const timer = setTimeout(() => (counts = countTiles([l], tiles, s)), 200);
    return () => clearTimeout(timer);
  });

  // --- zones ---------------------------------------------------------------------

  function addZone(kind: 'border' | 'all' | 'polygon') {
    let z: Zone;
    if (kind === 'border') {
      z = newZone(t('zone.border'), { kind: 'border', width: 20 });
      surface.zones.push(z);
    } else if (kind === 'all') {
      // The centre is what the other zones leave: it goes under them.
      z = newZone(t('zone.centre'), { kind: 'all' });
      surface.zones.unshift(z);
    } else {
      const b = fitBox;
      const w = Math.round((b.maxX - b.minX) / 3);
      const h = Math.round((b.maxY - b.minY) / 3);
      const x = Math.round(b.minX + w);
      const y = Math.round(b.minY + h);
      z = newZone(t('zone.drawn', { n: surface.zones.length + 1 }), { kind: 'polygon', points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
      surface.zones.push(z);
    }
    selectZone(z);
  }

  function selectZone(z: Zone) {
    zoneId = z.id;
    brushId = null;
    if (tool === 'shape') tool = 'paint';
  }

  function moveZone(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= surface.zones.length) return;
    const [z] = surface.zones.splice(i, 1);
    surface.zones.splice(j, 0, z);
  }

  function removeZone(i: number) {
    const z = surface.zones[i];
    if (z.tiles.length && !confirm(t('zone.confirmDelete', { name: z.name }))) return;
    surface.zones.splice(i, 1);
  }

  function addTile(z: Zone, id: string) {
    const t = app.tile(id);
    if (!t) return;
    const first = !z.tiles.length;
    z.tiles.push(id);
    if (first) {
      z.grid.tileId = id;
      if (!patternsFor(t.shape).includes(z.grid.pattern)) z.grid.pattern = patternsFor(t.shape)[0];
      // A border starts from the corner, so its first row is whole along two walls; other
      // zones are centred, so their cuts are the same on opposite sides.
      if (z.region.kind === 'border') z.region.width = rows(z, 1);
      else centre(z, 'joint');
    }
    brushId = id;
  }

  function removeTile(z: Zone, id: string) {
    const used = Object.values(z.paint).includes(id) || z.fill === id;
    if (used && !confirm(t('zone.confirmRemoveTile', { name: app.tile(id)?.name ?? t('zone.theTile') }))) return;
    z.tiles = z.tiles.filter((x) => x !== id);
    for (const [k, v] of Object.entries(z.paint)) if (v === id) delete z.paint[k];
    if (z.fill === id) z.fill = '';
    if (z.motif?.tile === id || z.motif?.centre === id) z.motif = null;
    if (z.grid.tileId === id) z.grid.tileId = z.tiles[0] ?? '';
    if (brushId === id) brushId = null;
  }

  /** Swaps a tile of the palette for another of the library; the drawing stays. */
  function swapTile(z: Zone, from: string, to: string) {
    if (!app.tile(to)) return;
    const wasBrush = brush === from;
    replaceTile(z, from, to);
    if (wasBrush) brushId = to;
    if (motifTile === from) motifTile = to;
    if (motifFill === from) motifFill = to;
    if (motifCentre === from) motifCentre = to;
  }

  function fillZone(z: Zone, id: string) {
    const others = Object.values(z.paint).some((v) => v !== id);
    if (others && !confirm(t(id ? 'zone.confirmFill' : 'zone.confirmEmpty'))) return;
    z.fill = id;
    z.motif = null;
    z.paint = {};
    z.extended = [];
  }

  /** Notes the zone's drawing; call the result after moving its grid, to continue the drawing. */
  function keepDrawing(z: Zone): () => void {
    const tile = app.tile(z.grid.tileId);
    const l = app.hiddenZones.has(z.id) ? laid : layout;
    const zl = l.zones.find((x) => x.zone.id === z.id);
    if (!tile || !zl?.region.length) return () => {};
    const { corner } = l;
    const box = multiBBox(zl.region);
    const extend = drawingExtender(z, tile, zl.cells);
    return () => extend(corner, box);
  }

  /** Changes the zone's area, continuing the drawing over the cells that appear. */
  function reshape(z: Zone, change: () => void) {
    const of = (l: typeof layout) => l.zones.find((x) => x.zone.id === z.id);
    const shown = () => (app.hiddenZones.has(z.id) ? laid : layout);
    const tile = app.tile(z.grid.tileId);
    const extend = tile && drawingExtender(z, tile, of(shown())?.cells ?? []);
    change();
    const l = shown();
    const region = of(l)?.region;
    if (extend && region?.length) extend(l.corner, multiBBox(region));
  }

  /** Changes how the zone's grid lies, continuing the drawing over the cells that appear. */
  function moveGrid(z: Zone, change: () => void) {
    const extend = keepDrawing(z);
    change();
    extend();
  }

  /** Width of n rows of the zone's tile, joints included. */
  function rows(z: Zone, n: number): number {
    const t = app.tile(z.grid.tileId);
    if (!t) return 20 * n;
    // Pointy-top hexagons: rows 1.5 sides apart, the first one 2 sides tall.
    if (t.shape === 'hex') return +(t.width * (2 + 1.5 * (n - 1)) + n * z.grid.grout).toFixed(2);
    const { w, h } = tileSize(t);
    const across = Math.round(z.grid.rotation / 90) % 2 ? w : h;
    return +(n * (across + z.grid.grout)).toFixed(2);
  }

  /** Puts the middle of a tile, or a joint crossing, at the middle of the zone. */
  function centre(z: Zone, on: 'tile' | 'joint') {
    const zl = layout.zones.find((x) => x.zone.id === z.id);
    const t = app.tile(z.grid.tileId);
    if (!zl?.region.length || !t) return;
    const b = multiBBox(zl.region);
    const c: Vec = [(b.minX + b.maxX) / 2 - layout.corner[0], (b.minY + b.maxY) / 2 - layout.corner[1]];
    let o = c;
    if (on === 'tile') o = add(c, rotate(lattice(t, z.grid).motif[0].c, rad(z.grid.rotation)).map((v) => -v) as Vec);
    else o = add(c, [z.grid.grout / 2, z.grid.grout / 2]);
    z.grid.originX = +o[0].toFixed(2);
    z.grid.originY = +o[1].toFixed(2);
  }

  // --- motifs --------------------------------------------------------------------

  let motifKind = $state<MotifKind | ''>('');
  let motifTile = $state('');
  let motifFill = $state('');
  let motifCentre = $state('');
  const motifs = $derived(palette.length >= 2 ? motifsFor(palette[0].shape, palette.length) : []);
  /** With three tiles or more, the motif with a centre of its own comes first. */
  const kind = $derived(motifKind && motifs.includes(motifKind) ? motifKind : (motifs.find((m) => MOTIFS[m].centre) ?? motifs[0]));
  const petal = $derived(palette.find((t) => t.id === motifTile) ?? palette[0]);
  const ground = $derived(palette.find((t) => t.id === motifFill && t.id !== petal?.id) ?? palette.find((t) => t.id !== petal?.id));
  /** The third colour: by default the palette's third tile. */
  const middle = $derived.by(() => {
    if (!kind || !MOTIFS[kind].centre) return undefined;
    const free = palette.filter((t) => t.id !== petal?.id && t.id !== ground?.id);
    return free.find((t) => t.id === motifCentre) ?? free.find((t) => t.id === palette[2]?.id) ?? free[0];
  });

  function applyMotif(z: Zone) {
    if (!kind || !petal || !ground) return;
    if (Object.keys(z.paint).length && !confirm(t('zone.confirmMotif'))) return;
    z.fill = ground.id;
    z.motif = middle ? { kind, tile: petal.id, centre: middle.id } : { kind, tile: petal.id };
    z.paint = {};
    z.extended = [];
  }

  // --- holes ---------------------------------------------------------------------

  function addHole(kind: 'door' | 'window' | 'rect') {
    const b = fitBox;
    const cx = (b.minX + b.maxX) / 2;
    const presets = {
      door: { name: t('hole.door'), w: 80, h: 210, y: b.minY },
      window: { name: t('hole.window'), w: 100, h: 120, y: b.minY + 100 },
      rect: { name: t(info.kind === 'floor' ? 'hole.obstacle' : 'hole.opening'), w: 60, h: 60, y: (b.minY + b.maxY) / 2 - 30 },
    }[kind];
    const holeKind = info.kind === 'floor' ? 'obstacle' : kind === 'rect' ? 'opening' : kind;
    const h: Hole = { id: uid('h'), name: presets.name, kind: holeKind, x: Math.round(cx - presets.w / 2), y: Math.round(presets.y), w: presets.w, h: presets.h };
    surface.holes.push(h);
    holeId = h.id;
  }

  // --- pointer -------------------------------------------------------------------

  let painting: { zone: Zone } | null = null;
  let dragHole: { hole: Hole; off: Vec } | null = null;
  let dragGrid: { zone: Zone; start: Vec; ox: number; oy: number; extend: () => void } | null = null;

  function cellAt(e: PointerEvent): { z: number; key: string } | null {
    const el = document.elementFromPoint(e.clientX, e.clientY) as SVGElement | null;
    const k = el?.dataset?.k;
    const z = el?.dataset?.z;
    return k !== undefined && z !== undefined ? { z: +z, key: k } : null;
  }

  /** Paints a cell; a cell painted as the motif or the fill would have it is not kept. */
  function paint(z: Zone, key: string) {
    const own = (z.motif && motifTileOf(z.motif, key)) ?? z.fill;
    if (brush === own) delete z.paint[key];
    else z.paint[key] = brush;
    if (z.extended?.includes(key)) z.extended = z.extended.filter((k) => k !== key);
  }

  function cellsDown(e: PointerEvent) {
    if (e.button !== 0 || tool !== 'paint') return;
    const hit = cellAt(e);
    if (!hit) return;
    e.stopPropagation();
    holeId = '';
    const z = layout.zones[hit.z].zone;
    // A click in another zone selects it; painting is within the selected zone.
    if (z.id !== zone?.id) {
      selectZone(z);
      return;
    }
    painting = { zone: z };
    paint(z, hit.key);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function cellsMove(e: PointerEvent) {
    if (!painting) return;
    const hit = cellAt(e);
    if (hit && layout.zones[hit.z]?.zone.id === painting.zone.id) paint(painting.zone, hit.key);
  }

  function holeDown(e: PointerEvent, h: Hole) {
    if (e.button !== 0) return;
    e.stopPropagation();
    holeId = h.id;
    const w = canvas.world(e);
    dragHole = { hole: h, off: [h.x - w[0], h.y - w[1]] };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function holeMove(e: PointerEvent) {
    if (!dragHole) return;
    const w = canvas.world(e);
    dragHole.hole.x = Math.round(w[0] + dragHole.off[0]);
    dragHole.hole.y = Math.round(w[1] + dragHole.off[1]);
  }

  function gridDown(e: PointerEvent) {
    if (e.button !== 0 || !zone) return;
    dragGrid = { zone, start: canvas.world(e), ox: zone.grid.originX, oy: zone.grid.originY, extend: keepDrawing(zone) };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function gridMove(e: PointerEvent) {
    if (!dragGrid) return;
    const w = canvas.world(e);
    const step = e.altKey ? 0.1 : 0.5;
    const snap = (v: number) => Math.round(v / step) * step;
    const { grid } = dragGrid.zone;
    const x = +snap(dragGrid.ox + w[0] - dragGrid.start[0]).toFixed(2);
    const y = +snap(dragGrid.oy + w[1] - dragGrid.start[1]).toFixed(2);
    if (x === grid.originX && y === grid.originY) return;
    grid.originX = x;
    grid.originY = y;
    dragGrid.extend();
  }

  function up() {
    painting = null;
    dragHole = null;
    dragGrid = null;
  }

  // --- wall shape ----------------------------------------------------------------

  function customShape(on: boolean) {
    const wall = info.wall;
    if (!wall) return;
    if (on) {
      wall.outline = wallRect(room, wall);
      tool = 'shape';
    } else if (confirm(t('wall.confirmRect'))) {
      wall.outline = null;
      if (tool === 'shape') tool = 'paint';
    }
  }

  const label = (z: Zone) => t(z.region.kind === 'border' ? 'zone.kindBorder' : z.region.kind === 'all' ? 'zone.kindCentre' : 'zone.kindDrawn');
  /** The zone's kind and, once it has tiles, their shape and size. */
  const zoneTitle = (z: Zone) => {
    const tile = app.tile(z.grid.tileId);
    return tile ? `${z.name}: ${label(z)} · ${shapeName(tile.shape).toLowerCase()}, ${describeTile(tile)}` : `${z.name}: ${label(z)}`;
  };
  /** Text made safe to put in {@html}. */
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  /** Words of a motif: its tile, fill and centre roles, and its description. */
  const motifWord = (k: string, part: 'tile' | 'fill' | 'centre' | 'help') => t(`motif.${k}.${part}` as Key);
</script>

<div class="editor">
  <div class="main">
    <div class="toolbar noprint" data-tour="palette">
      <Toggle3D />
      <span class="vsep"></span>
      {#if app.view3d}
        <span class="muted">{room.name} · {name}{room.variants.length > 1 ? ` · ${activeVariant(room).name}` : ''}</span>
      {:else if zone && app.hiddenZones.has(zone.id)}
        <span class="muted">{@html t('editor.hidden', { name: esc(zone.name) })}</span>
        <button onclick={() => app.hiddenZones.delete(zone.id)}>{t('editor.show')}</button>
      {:else if zone}
        <span class="zlabel" title={t('editor.painting')}>{zone.name}:</span>
        {#if palette.length}
          {#each palette as tile (tile.id)}
            <button class="swatch-btn" class:on={tool === 'paint' && brush === tile.id} title={t('editor.paintWith', { name: tile.name })} onclick={() => { brushId = tile.id; tool = 'paint'; }}>
              <TileIcon {tile} size={22} />
            </button>
          {/each}
          <button class="swatch-btn" class:on={tool === 'paint' && brush === EMPTY} title={t('editor.eraser')} onclick={() => { brushId = EMPTY; tool = 'paint'; }}>
            <span class="eraser">∅</span>
          </button>
        {:else}
          <span class="muted">{t('editor.pickTiles')}</span>
        {/if}
        <span class="vsep"></span>
        <button class:on={tool === 'grid'} disabled={!zoneTile || walled} title={t(walled ? 'editor.wallsHelp' : 'editor.moveGridHelp')} onclick={() => (tool = tool === 'grid' ? 'paint' : 'grid')}>{t('editor.moveGrid')}</button>
      {/if}
      {#if info.wall?.outline && !app.view3d}
        <button class:on={tool === 'shape'} title={t('editor.wallShapeHelp')} onclick={() => (tool = tool === 'shape' ? 'paint' : 'shape')}>{t('editor.wallShape')}</button>
      {/if}
      <span class="sep"></span>
      {#if !app.view3d}
        <label class="muted" title={t('editor.highlightZoneHelp')}><input type="checkbox" bind:checked={app.highlightZone} /> {t('editor.highlightZone')}</label>
        <label class="muted"><input type="checkbox" bind:checked={showCuts} /> {t('editor.showCuts')}</label>
        <button title={t('view.fit')} onclick={() => canvas.refit()}>⤢</button>
      {/if}
    </div>

    <div class="plan">
      {#if app.view3d}
        <Lazy3D {room} focusId={surfaceId} focusName={name} />
      {:else}
      <Canvas bind:this={canvas} {view} {fitBox} fitKey={surfaceId} onbackground={() => void (holeId = '')} cursor={tool === 'paint' && palette.length ? 'crosshair' : 'default'}>
        <defs>
          <pattern id="cut" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--cut)" stroke-width="2" />
          </pattern>
          <pattern id="hole" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect width="8" height="8" fill="var(--hole)" />
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--muted)" stroke-width="1" opacity="0.5" />
          </pattern>
          <pattern id="todo" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="10" stroke="var(--tint-line)" stroke-width="3" />
          </pattern>
        </defs>

        <path class="base" d={view.path(layout.base)} fill-rule="evenodd" />

        {#each layout.zones as zl (zl.zone.id)}
          {#if app.hiddenZones.has(zl.zone.id)}
            <!-- Hidden: the zones below take its place; its outline is drawn over them. -->
          {:else if zl.tile}
            <path class="joints" d={view.path(zl.region)} fill-rule="evenodd" />
          {:else}
            <!-- A zone without tiles yet: its area, waiting for a palette. -->
            <path class="todo" d={view.path(zl.region)} fill="url(#todo)" fill-rule="evenodd" />
          {/if}
        {/each}

        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <g class="cells" class:painting={tool === 'paint'} onpointerdown={cellsDown} onpointermove={cellsMove} onpointerup={up} onpointercancel={up}>
          {#each layout.zones as zl, zi (zl.zone.id)}
            <!-- With the zone highlighted, the others are dimmed, unless the selected one is hidden. -->
            <g class:other={app.highlightZone && zl.zone.id !== zone?.id && !app.hiddenZones.has(zone?.id ?? '')}>
              {#each zl.cells as c (c.key)}
                {#if c.full}
                  <polygon data-z={zi} data-k={c.key} class="tile" class:empty={!c.tileId} points={view.points(c.ring)} fill={c.tileId ? tileColor.get(c.tileId) : undefined} />
                {:else}
                  <path data-z={zi} data-k={c.key} class="tile" class:empty={!c.tileId} d={view.path(c.pieces)} fill={c.tileId ? tileColor.get(c.tileId) : undefined} fill-rule="evenodd" />
                  {#if showCuts && c.tileId}<path class="cutmark" d={view.path(c.pieces)} fill="url(#cut)" fill-rule="evenodd" />{/if}
                {/if}
              {/each}
            </g>
          {/each}
        </g>

        {#each layout.zones as zl (zl.zone.id)}
          {#if app.hiddenZones.has(zl.zone.id)}<path class="hiddenzone" d={view.path(zl.region)} fill-rule="evenodd" />{/if}
        {/each}

        {#if app.highlightZone && zone && layout.zones[zoneIndex]}
          <path class="zonesel" d={view.path(layout.zones[zoneIndex].region)} fill-rule="evenodd" />
        {/if}

        {#each surface.holes as h (h.id)}
          {@const [x, y] = view.pt([h.x, h.y + h.h])}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g class="hole" class:sel={h.id === holeId} onpointerdown={(e) => holeDown(e, h)} onpointermove={holeMove} onpointerup={up}>
            <rect {x} {y} width={h.w * view.s} height={h.h * view.s} fill="url(#hole)" />
            <text x={x + (h.w * view.s) / 2} y={y + (h.h * view.s) / 2 + 4}>{h.name}</text>
          </g>
        {/each}

        <polygon class="outline" points={view.points(info.outline)} />
        {#each dims as l, i (i)}
          <text class="dim" x={l.x} y={l.y} transform="rotate({l.rot} {l.x} {l.y - 4})">{len(Math.hypot(info.outline[(i + 1) % info.outline.length][0] - info.outline[i][0], info.outline[(i + 1) % info.outline.length][1] - info.outline[i][1]))}</text>
        {/each}

        {#each layout.zones as zl (zl.zone.id)}
          {#if !zl.tile && zl.region.length}
            {@const b = multiBBox(zl.region)}
            {@const [x, y] = view.pt([(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2])}
            <text class="zonetag" {x} {y}>{t('editor.zoneTag', { name: zl.zone.name })}</text>
          {/if}
        {/each}

        {#if zone?.region.kind === 'polygon' && tool !== 'grid'}
          {@const pts = zone.region.points}
          <Handles
            {view}
            points={pts}
            toWorld={(e) => canvas.world(e)}
            move={(i, p) => (pts[i] = p)}
            insert={(i) => pts.splice(i + 1, 0, [(pts[i][0] + pts[(i + 1) % pts.length][0]) / 2, (pts[i][1] + pts[(i + 1) % pts.length][1]) / 2])}
            remove={(i) => pts.splice(i, 1)}
            color="#e0802f"
          />
        {/if}

        {#if tool === 'shape' && info.wall?.outline}
          {@const pts = info.wall.outline}
          <Handles
            {view}
            points={pts}
            toWorld={(e) => canvas.world(e)}
            move={(i, p) => (pts[i] = p)}
            insert={(i) => pts.splice(i + 1, 0, [(pts[i][0] + pts[(i + 1) % pts.length][0]) / 2, (pts[i][1] + pts[(i + 1) % pts.length][1]) / 2])}
            remove={(i) => pts.splice(i, 1)}
          />
        {/if}

        {#if origin && tool === 'grid'}
          <g class="origin" transform="translate({origin[0]},{origin[1]})">
            <circle r="5" />
            <path d="M-12 0H12M0 -12V12" />
          </g>
        {/if}

        {#if tool === 'grid'}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <rect class="gridgrab" width={view.w} height={view.h} onpointerdown={gridDown} onpointermove={gridMove} onpointerup={up} />
        {/if}
      </Canvas>
      {/if}
      {#if !surface.zones.length && !app.view3d}
        <div class="empty-msg">
          <p>{@html t('editor.noZones', { what: t(info.kind === 'floor' ? 'editor.theFloor' : 'editor.theWall') })}</p>
          <div class="row">
            <button class="primary" onclick={() => addZone('all')}>{t('editor.wholeSurface')}</button>
            <button onclick={() => addZone('border')}>{t('editor.addBorder')}</button>
          </div>
          <p class="hint">{t('editor.bothHint')}</p>
        </div>
      {/if}
    </div>
  </div>

  <aside>
    <div class="title">
      <h2>{name}</h2>
      <span class="muted">{room.variants.length > 1 ? `${activeVariant(room).name} · ` : ''}{t('editor.net', { area: area(layout.area) })}</span>
    </div>
    {#if info.wall}
      {@const wall = info.wall}
      <div class="row">
        {#if wall.outline}
          <span class="muted">{t('editor.freeShape')}</span>
          <button onclick={() => customShape(false)}>{t('editor.backToRect')}</button>
        {:else}
          <label title={t('editor.tiledHeight')}>
            {t('editor.height')}
            <Num value={wall.height ?? room.wallHeight} min={1} len="cm" unit="cm" onchange={(v) => (wall.height = v)} />
          </label>
          {#if wall.height !== null}<button class="icon" title={t('editor.roomHeight', { h: lenValue(room.wallHeight) })} onclick={() => (wall.height = null)}>↺</button>{/if}
          <button onclick={() => customShape(true)} title={t('editor.freeShapeHelp')}>{t('editor.freeShape')}</button>
        {/if}
      </div>
    {/if}

    <h2 data-tour="zones"><span class="step">1</span> {t('editor.zones')} <Help text={t('editor.zonesIntro')} /></h2>
    {#if surface.zones.length}
      <div class="zones">
        {#each [...surface.zones].reverse() as z (z.id)}
          {@const i = surface.zones.indexOf(z)}
          {@const zl = laid.zones[i]}
          {@const hidden = app.hiddenZones.has(z.id)}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="zone" class:sel={z.id === zone?.id} class:hidden onclick={() => selectZone(z)} title={zoneTitle(z)}>
            <button
              class="icon eye"
              title={t(hidden ? 'editor.showZone' : 'editor.hideZone')}
              aria-pressed={!hidden}
              onclick={(e) => {
                e.stopPropagation();
                if (hidden) app.hiddenZones.delete(z.id);
                else app.hiddenZones.add(z.id);
              }}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
                <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z" />
                {#if hidden}<path d="M2.5 13.5l11-11" />{:else}<circle cx="8" cy="8" r="2" />{/if}
              </svg>
            </button>
            <span class="minis">
              {#each z.tiles.slice(0, 4) as id (id)}
                {@const tile = app.tile(id)}
                {#if tile}<TileIcon {tile} size={16} />{/if}
              {:else}
                <span class="muted small">—</span>
              {/each}
            </span>
            <span class="zname">{z.name} <span class="muted small">{label(z)}</span></span>
            <span class="muted small">{area(zl ? zl.area : 0)}</span>
            <button class="icon" title={t('editor.up')} disabled={i === surface.zones.length - 1} onclick={(e) => { e.stopPropagation(); moveZone(i, 1); }}>↑</button>
            <button class="icon" title={t('editor.down')} disabled={i === 0} onclick={(e) => { e.stopPropagation(); moveZone(i, -1); }}>↓</button>
            <button class="icon" title={t('editor.deleteZone')} onclick={(e) => { e.stopPropagation(); removeZone(i); }}>✕</button>
          </div>
        {/each}
      </div>
    {/if}
    <div class="row adds">
      <button onclick={() => addZone('border')} title={t('editor.borderHelp')}>{t('editor.addBorder')}</button>
      <button onclick={() => addZone('all')} title={t('editor.centreHelp')}>{t('editor.addCentre')}</button>
      <button onclick={() => addZone('polygon')} title={t('editor.drawnHelp')}>{t('editor.addDrawn')}</button>
    </div>

    {#if zone}
      <div class="box">
        <div class="row tight name-row">
          <input class="zone-title" bind:value={zone.name} title={t('editor.zoneName')} />
          {#if zone.region.kind === 'polygon'}<Help text={t('editor.polygonHelp')} />{:else if zone.region.kind === 'all'}<Help text={t('editor.allHelp')} />{/if}
        </div>
        {#if zone.region.kind === 'border'}
          {@const region = zone.region}
          <div class="row">
            <label>{t('editor.width')} <Num bind:value={region.width} min={0.5} digits={2} len="cm" unit="cm" /></label>
            {#if zoneTile}
              {#each [1, 2, 3] as n (n)}
                <button class="small-btn" title={tn('editor.rowsHelp', n)} onclick={() => (region.width = rows(zone, n))}>{tn('editor.rows', n)}</button>
              {/each}
            {/if}
          </div>
          {#if alcoveDepth || region.alcoves}
            <div class="row">
              <label>
                <input
                  type="checkbox"
                  checked={!!region.alcoves}
                  onchange={(e) => {
                    const on = e.currentTarget.checked;
                    reshape(zone, () => (region.alcoves = on ? alcoveDepth || 60 : 0));
                  }}
                />
                {t('editor.alcoves')}
              </label>
              {#if region.alcoves}
                <label>{t('editor.alcovesDepth')} <Num value={region.alcoves} min={1} step={1} len="cm" unit="cm" width="52px" onchange={(v) => reshape(zone, () => (region.alcoves = v))} /></label>
              {/if}
              <Help text={t('editor.alcovesHelp')} />
            </div>
          {/if}
        {/if}

        <h3>
          <span class="step">2</span> {t('editor.zoneTiles')}
          {#if palette.length}<Help text={t('editor.onlyThis', { shape: shapeName(palette[0].shape), size: describeTile(palette[0]) })} />{/if}
        </h3>
        {#if palette.length}
          <div class="palette">
            {#each palette as tile (tile.id)}
              {@const others = tiles.filter((x) => canReplace(zone, tile.id, x, tiles))}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
              <div class="chip" class:on={brush === tile.id} onclick={() => { brushId = tile.id; tool = 'paint'; }} title={t('editor.paintWith', { name: tile.name })}>
                <TileIcon {tile} size={22} />
                <span class="cname">{tile.name}</span>
                <span class="replace" class:off={!others.length} title={t(others.length ? 'editor.replaceTile' : 'editor.replaceNone')}>
                  <span aria-hidden="true">⇄</span>
                  <select
                    value=""
                    disabled={!others.length}
                    aria-label={t('editor.replaceWith', { name: tile.name })}
                    onclick={(e) => e.stopPropagation()}
                    onchange={(e) => swapTile(zone, tile.id, e.currentTarget.value)}
                  >
                    <option value="" disabled>{t('editor.replaceWith', { name: tile.name })}</option>
                    {#each others as x (x.id)}<option value={x.id}>{x.name} — {describeTile(x)}</option>{/each}
                  </select>
                </span>
                <button class="icon" title={t('editor.removeFromZone')} onclick={(e) => { e.stopPropagation(); removeTile(zone, tile.id); }}>✕</button>
              </div>
            {/each}
          </div>
        {:else}
          <p class="hint">{t('editor.firstTile')}</p>
        {/if}
        {#if addable.length}
          <select
            class="add-tile"
            value=""
            onchange={(e) => {
              addTile(zone, e.currentTarget.value);
              e.currentTarget.value = '';
            }}
          >
            <option value="" disabled>{t('editor.addFromLibrary')}</option>
            {#each addable as tile (tile.id)}<option value={tile.id}>{tile.name} — {describeTile(tile)}</option>{/each}
          </select>
        {:else if !palette.length}
          <p class="hint">{t('editor.libraryEmpty')}</p>
        {/if}

        {#if palette.length}
          <h3><span class="step">3</span> {t('editor.colour')} <Help text={t('editor.colourHelp')} /></h3>
          <p class="muted small count">{t('editor.painted', { n: painted, total: cellCount })}</p>
          <div class="row">
            {#if brush}
              <button onclick={() => fillZone(zone, brush)}>{t('editor.fill', { name: app.tile(brush)?.name ?? '' })}</button>
            {/if}
            <button onclick={() => fillZone(zone, '')} disabled={!painted}>{t('editor.empty')}</button>
          </div>

          {#if kind && petal && ground}
            <h3>{t('editor.motifs')} {#if !zone.motif}<Help text={motifWord(kind, 'help')} />{/if}</h3>
            {#if zone.motif}
              <div class="row">
                <span>
                  {@html t('editor.motifOn', { name: esc(motifName(zone.motif.kind)) })}
                  <span class="muted small">{t('editor.motifFix')}</span>
                </span>
                <button class="small-btn" onclick={() => (zone.motif = null)} title={t('editor.motifOff')}>{t('editor.remove')}</button>
              </div>
            {:else}
              <div class="grid2 motif">
                <span>{t('editor.motif')}</span>
                <select value={kind} onchange={(e) => (motifKind = e.currentTarget.value as MotifKind)}>
                  {#each motifs as m (m)}<option value={m}>{motifName(m)}</option>{/each}
                </select>
                <span>{motifWord(kind, 'tile')}</span>
                <select value={petal.id} onchange={(e) => (motifTile = e.currentTarget.value)}>
                  {#each palette as tile (tile.id)}<option value={tile.id}>{tile.name}</option>{/each}
                </select>
                <span>{motifWord(kind, 'fill')}</span>
                <select value={ground.id} onchange={(e) => (motifFill = e.currentTarget.value)}>
                  {#each palette.filter((x) => x.id !== petal.id) as tile (tile.id)}<option value={tile.id}>{tile.name}</option>{/each}
                </select>
                {#if middle}
                  <span>{motifWord(kind, 'centre')}</span>
                  <select value={middle.id} onchange={(e) => (motifCentre = e.currentTarget.value)}>
                    {#each palette.filter((x) => x.id !== petal.id && x.id !== ground.id) as tile (tile.id)}<option value={tile.id}>{tile.name}</option>{/each}
                  </select>
                {/if}
                <span></span>
                <span class="row tight">
                  <button class="primary" onclick={() => applyMotif(zone)}>{t('editor.apply')}</button>
                  <button class="small-btn" title={t('editor.swap')} onclick={() => { const p = petal.id; motifTile = ground.id; motifFill = p; }}>⇄</button>
                </span>
              </div>
            {/if}
          {/if}

          <details>
            <summary>{t('editor.layout')} <Help text={t('editor.gridHelp')} /></summary>
            <div class="grid2">
              <span>{t('editor.pattern')}</span>
              <select bind:value={zone.grid.pattern}>
                {#each patternsFor(palette[0].shape) as p (p)}<option value={p}>{patternName(p)}</option>{/each}
              </select>
              {#if zone.grid.pattern === 'offset'}
                <span>{t('editor.offset')}</span>
                <span class="row tight">
                  {#each [[1 / 2, '½'], [1 / 3, '⅓'], [1 / 4, '¼']] as [f, l] (l)}
                    <button class:on={Math.abs(zone.grid.offset - (f as number)) < 1e-3} onclick={() => (zone.grid.offset = f as number)}>{l}</button>
                  {/each}
                  <Num value={zone.grid.offset * 100} min={0} max={100} step={1} unit="%" width="44px" onchange={(v) => (zone.grid.offset = v / 100)} />
                </span>
              {/if}
              <span>{t('editor.rotation')}</span>
              <span class="row tight">
                <Num value={zone.grid.rotation} min={-360} max={360} step={1} unit="°" width="48px" onchange={(v) => moveGrid(zone, () => (zone.grid.rotation = v))} />
                {#each [0, 45, 90] as a (a)}<button class:on={zone.grid.rotation === a} onclick={() => moveGrid(zone, () => (zone.grid.rotation = a))}>{a}°</button>{/each}
              </span>
              <span>{t('editor.grout')}</span>
              <Num value={zone.grid.grout} min={0} max={50} step={0.5} factor={10} len="mm" unit="mm" width="48px" onchange={(v) => moveGrid(zone, () => (zone.grid.grout = v))} />
{#if walled}
                <span></span>
                <span class="muted small">{t('editor.wallsHelp')}</span>
              {:else}
              <span>{t('editor.origin')}</span>
              <span class="row tight">
                <Num value={zone.grid.originX} step={0.5} digits={2} len="cm" unit="x" width="52px" onchange={(v) => moveGrid(zone, () => (zone.grid.originX = v))} />
                <Num value={zone.grid.originY} step={0.5} digits={2} len="cm" unit="y cm" width="52px" onchange={(v) => moveGrid(zone, () => (zone.grid.originY = v))} />
              </span>
              <span></span>
              <span class="row tight">
                <button title={t('editor.cornerHelp')} onclick={() => moveGrid(zone, () => { zone.grid.originX = 0; zone.grid.originY = 0; })}>{t('editor.corner')}</button>
                <button title={t('editor.centreTileHelp')} onclick={() => moveGrid(zone, () => centre(zone, 'tile'))}>{t('editor.centreTile')}</button>
                <button title={t('editor.centreJointHelp')} onclick={() => moveGrid(zone, () => centre(zone, 'joint'))}>{t('editor.centreJoint')}</button>
              </span>
              {/if}
            </div>
          </details>
        {/if}
      </div>
    {/if}

    <h2>{t(info.kind === 'floor' ? 'editor.obstacles' : 'editor.openings')} <Help text={t('editor.notTiledHelp')} /></h2>
    {#each surface.holes as h, i (h.id)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="hole-row" class:sel={h.id === holeId} onclick={() => (holeId = h.id)}>
        <div class="row tight">
          <input class="hname" bind:value={h.name} />
          {#if info.kind === 'wall'}
            <select class="hkind" bind:value={h.kind} title={t('editor.holeKind')}>
              <option value="door">{t('hole.door')}</option>
              <option value="window">{t('hole.window')}</option>
              <option value="opening">{t('hole.opening')}</option>
            </select>
          {/if}
          <button class="icon" title={t('editor.delete')} onclick={() => surface.holes.splice(i, 1)}>✕</button>
        </div>
        <div class="hgrid">
          <span class="muted small">{t(info.kind === 'wall' ? 'editor.fromLeftGround' : 'editor.position')}</span>
          <span class="row tight">
            <Num bind:value={h.x} step={1} len="cm" unit="," width="50px" title={t('editor.fromLeft')} />
            <Num bind:value={h.y} step={1} len="cm" unit="cm" width="50px" title={t(info.kind === 'wall' ? 'editor.fromFloor' : 'editor.fromBottom')} />
          </span>
          <span class="muted small">{t('editor.widthHeight')}</span>
          <span class="row tight">
            <Num bind:value={h.w} min={1} step={1} len="cm" unit="×" width="50px" title={t('editor.widthCm')} />
            <Num bind:value={h.h} min={1} step={1} len="cm" unit="cm" width="50px" title={t('editor.heightCm')} />
          </span>
        </div>
      </div>
    {/each}
    <div class="row adds">
      {#if info.kind === 'wall'}
        <button onclick={() => addHole('door')}>{t('editor.addDoor')}</button>
        <button onclick={() => addHole('window')}>{t('editor.addWindow')}</button>
      {/if}
      <button onclick={() => addHole('rect')}>{t(info.kind === 'floor' ? 'editor.addObstacle' : 'editor.addOther')}</button>
    </div>

    <h2>{t('editor.counts')} <Help text={t('editor.totalNote', { reuse: app.project.settings.reuseOffcuts ? t('editor.reusing') : '', waste: app.project.settings.waste })} /></h2>
    {#if counts.length}
      <table class="data counts">
        <thead><tr><th></th><th class="num">{areaUnit()}</th><th class="num" title={t('editor.fullHelp')}>{t('editor.full')}</th><th class="num" title={t('editor.cutsHelp')}>{t('editor.cuts')}</th><th class="num" title={t('editor.totalHelp')}>{t('editor.total')}</th></tr></thead>
        <tbody>
          {#each counts as c (c.tile.id)}
            <tr>
              <td><span class="row tight"><TileIcon tile={c.tile} size={16} /> {c.tile.name}</span></td>
              <td class="num">{area(c.area, false)}</td>
              <td class="num">{c.full}</td>
              <td class="num" title={t('editor.cutsOf', { cuts: c.cuts, tiles: c.cutTiles })}>{c.cuts}</td>
              <td class="num"><b>{c.total}</b></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="hint">{t('editor.noneYet')}</p>
    {/if}
  </aside>
</div>

<style>
  .editor {
    display: flex;
    height: 100%;
    min-height: 0;
  }
  .main {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
    min-height: 34px;
  }
  .toolbar button.on,
  .grid2 button.on {
    background: var(--tint);
    border-color: var(--tint-line);
  }
  .zlabel {
    font-weight: 600;
  }
  .swatch-btn {
    padding: 2px;
    border-width: 2px;
    border-color: transparent;
    line-height: 0;
  }
  .toolbar .swatch-btn.on {
    border-color: var(--accent);
    background: var(--tint);
  }
  .eraser {
    display: inline-block;
    width: 22px;
    height: 22px;
    line-height: 22px;
    font-size: 16px;
    color: var(--muted);
  }
  .vsep {
    width: 1px;
    align-self: stretch;
    background: var(--line);
    margin: 0 4px;
  }
  .sep {
    flex: 1;
  }
  .plan {
    flex: 1;
    position: relative;
    min-height: 0;
  }
  .empty-msg {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 16px 20px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.15);
    max-width: 380px;
  }
  .empty-msg p {
    margin: 0 0 10px;
  }
  aside {
    width: 380px;
    border-left: 1px solid var(--line);
    padding: 16px 18px 24px;
    overflow: auto;
    box-sizing: border-box;
  }
  .title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .title h2 {
    margin: 0;
  }
  aside > h2 {
    margin-top: 30px;
    margin-bottom: 10px;
  }
  .step {
    display: inline-block;
    width: 16px;
    height: 16px;
    line-height: 16px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 10px;
    text-align: center;
    margin-right: 4px;
    vertical-align: 1px;
  }
  h3 {
    font-size: 12px;
    margin: 18px 0 10px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .small {
    font-size: 11px;
    text-transform: none;
    letter-spacing: 0;
    font-weight: normal;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin: 10px 0;
  }
  .adds {
    margin-top: 12px;
  }
  .name-row {
    flex-wrap: nowrap;
    gap: 6px;
  }
  .count {
    margin: 0 0 8px;
  }
  .row.tight {
    margin: 0;
    gap: 4px;
  }
  .adds button {
    font-size: 12px;
  }
  .zones {
    border: 1px solid var(--line);
    border-radius: 6px;
    overflow: hidden;
  }
  .zone {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px;
    cursor: pointer;
    border-bottom: 1px solid var(--line);
  }
  .zone:last-child {
    border-bottom: none;
  }
  .zone.sel {
    background: var(--tint);
  }
  .zone.hidden .minis,
  .zone.hidden .zname {
    opacity: 0.45;
  }
  .eye {
    width: 24px;
    padding: 0;
    line-height: 0;
  }
  .zone.hidden .eye {
    color: var(--muted);
  }
  .minis {
    display: inline-flex;
    gap: 2px;
    min-width: 30px;
  }
  .zname {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .box {
    border: 1px solid var(--tint-line);
    background: color-mix(in srgb, var(--tint) 50%, transparent);
    border-radius: 8px;
    padding: 14px;
    margin-top: 16px;
  }
  .zone-title {
    flex: 1;
    min-width: 0;
    width: 100%;
    box-sizing: border-box;
    font-weight: 600;
    font-size: 15px;
  }
  .small-btn {
    font-size: 12px;
    padding: 2px 6px;
  }
  .palette {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 3px 6px;
    border: 2px solid transparent;
    border-radius: 6px;
    background: var(--bg);
    cursor: pointer;
  }
  .chip.on {
    border-color: var(--accent);
  }
  .cname {
    flex: 1;
  }
  /* An icon with an invisible select over it, so a click opens the list of tiles. */
  .replace {
    position: relative;
    padding: 2px 6px;
    color: var(--muted);
    border-radius: 4px;
  }
  .replace:hover:not(.off) {
    color: var(--fg);
  }
  .replace:focus-within {
    outline: 2px solid var(--accent);
  }
  .replace.off {
    opacity: 0.45;
  }
  .replace select {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .replace.off select {
    cursor: default;
  }
  .add-tile {
    width: 100%;
    margin-top: 8px;
    color: var(--accent);
    border-style: dashed !important;
  }
  details {
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  summary {
    cursor: pointer;
    color: var(--muted);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    font-weight: 600;
  }
  .grid2 {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 10px 12px;
    align-items: center;
    margin-top: 12px;
  }
  .grid2 > span:nth-child(odd):not(.row) {
    color: var(--muted);
    font-size: 12px;
  }
  .grid2 button {
    font-size: 12px;
    padding: 2px 6px;
  }
  .hole-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 6px;
    border: 1px solid var(--line);
    margin-bottom: 8px;
  }
  .hole-row.sel {
    background: var(--tint);
  }
  .hname {
    flex: 1;
  }
  .hkind {
    font-size: 12px;
  }
  .hgrid {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 8px;
    align-items: center;
  }
  .counts td {
    font-size: 12px;
  }

  .base {
    fill: var(--surface);
  }
  .joints {
    fill: var(--grout);
  }
  .todo {
    opacity: 0.6;
  }
  .hiddenzone {
    fill: none;
    pointer-events: none;
    stroke: var(--muted);
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
  }
  .tile {
    stroke: rgba(0, 0, 0, 0.18);
    stroke-width: 0.5;
  }
  .tile.empty {
    fill: var(--surface);
    stroke: var(--muted);
    stroke-opacity: 0.45;
    stroke-width: 0.75;
  }
  .painting .tile:hover {
    stroke: var(--accent);
    stroke-width: 2;
    stroke-opacity: 1;
  }
  .other {
    opacity: 0.55;
  }
  .cutmark {
    pointer-events: none;
  }
  .zonesel {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.5;
    stroke-dasharray: 6 4;
    pointer-events: none;
  }
  .outline {
    fill: none;
    stroke: var(--fg);
    stroke-width: 2;
    pointer-events: none;
  }
  .hole rect {
    stroke: var(--fg);
    stroke-width: 1.5;
    cursor: move;
  }
  .hole.sel rect {
    stroke: var(--accent);
    stroke-width: 2.5;
  }
  .hole text,
  .dim,
  .zonetag {
    font-size: 12px;
    text-anchor: middle;
    fill: var(--fg);
    pointer-events: none;
  }
  .zonetag {
    font-weight: 600;
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 4px;
  }
  .dim {
    fill: var(--muted);
  }
  .origin {
    pointer-events: none;
  }
  .origin circle {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
  }
  .origin path {
    stroke: var(--accent);
    stroke-width: 1.5;
  }
  .gridgrab {
    fill: transparent;
    cursor: move;
  }
</style>
