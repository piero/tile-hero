<!-- What to buy: for the whole project (offcuts reused across all surfaces, with each room's
     active variant), then room by room (offcuts reused within the room): its variants side
     by side, and the surfaces of the one looked at. -->
<script lang="ts">
  import { countTiles, totals, type TileCount } from '../core/count';
  import { computeLayout, type SurfaceLayout } from '../core/layout';
  import { surfaces } from '../core/rooms';
  import { switchVariant, withVariant } from '../core/variants';
  import { surfaceName, t, tn } from './i18n.svelte';
  import Num from './Num.svelte';
  import PurchaseTable from './PurchaseTable.svelte';
  import { app } from './state.svelte';
  import { area } from './view.svelte';

  interface SurfaceRow {
    surfaceId: string;
    name: string;
    area: number;
    layout: SurfaceLayout;
    counts: TileCount[];
  }

  interface VariantRow {
    id: string;
    name: string;
    area: number;
    surfaces: SurfaceRow[];
    counts: TileCount[];
  }

  interface RoomRow {
    roomId: string;
    name: string;
    /** Id of the active variant. */
    active: string;
    variants: VariantRow[];
  }

  const settings = $derived(app.project.settings);

  // Heavy on big projects: computed after a pause, not on every keystroke.
  let rooms = $state<RoomRow[]>([]);
  let all = $state<TileCount[]>([]);
  let busy = $state(true);
  $effect(() => {
    const project = $state.snapshot(app.project);
    busy = true;
    const timer = setTimeout(() => {
      rooms = project.rooms.map((room) => ({
        roomId: room.id,
        name: room.name,
        active: room.variant,
        variants: room.variants.map((v) => {
          const rows: SurfaceRow[] = [];
          for (const s of surfaces(withVariant(room, v.id))) {
            if (!s.surface.enabled) continue;
            const layout = computeLayout(s, project.tiles);
            rows.push({ surfaceId: s.surface.id, name: surfaceName(s), area: layout.area, layout, counts: countTiles([layout], project.tiles, project.settings) });
          }
          const counts = countTiles(rows.map((r) => r.layout), project.tiles, project.settings);
          return { id: v.id, name: v.name, area: rows.reduce((a, r) => a + r.area, 0), surfaces: rows, counts };
        }),
      }));
      all = countTiles(
        rooms.flatMap((r) => activeOf(r).surfaces.map((s) => s.layout)),
        project.tiles,
        project.settings,
      );
      busy = false;
    }, 150);
    return () => clearTimeout(timer);
  });

  const activeOf = (r: RoomRow) => r.variants.find((v) => v.id === r.active) ?? r.variants[0];

  /** The variant whose details each room shows: the active one unless another is picked here. */
  let picked = $state<Record<string, string>>({});
  const shownOf = (r: RoomRow) => r.variants.find((v) => v.id === picked[r.roomId]) ?? activeOf(r);

  function activate(roomId: string, variantId: string) {
    const room = app.project.rooms.find((x) => x.id === roomId);
    if (room) switchVariant(room, variantId);
  }

  function open(roomId: string, variantId: string, surfaceId: string) {
    activate(roomId, variantId);
    app.roomId = roomId;
    app.surfaceId = surfaceId;
    app.tab = 'rooms';
  }

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
</script>

<div class="page">
  <header>
    <div>
      <h1>{t('sum.title')}</h1>
      <p class="hint">{t('sum.intro')}</p>
    </div>
    <div class="settings noprint">
      <label title={t('sum.wasteHelp')}>{t('sum.waste')} <Num bind:value={settings.waste} min={0} max={100} step={1} unit="%" width="44px" /></label>
      <label title={t('sum.reuseHelp')}><input type="checkbox" bind:checked={settings.reuseOffcuts} /> {t('sum.reuse')}</label>
      <button onclick={() => window.print()}>{t('sum.print')}</button>
    </div>
  </header>

  {#if rooms.length > 1}
    <nav class="jump noprint">
      <button onclick={() => go('general')}>{t('sum.general')}</button>
      {#each rooms as r (r.roomId)}
        <button onclick={() => go(`room-${r.roomId}`)}>{r.name}</button>
      {/each}
    </nav>
  {/if}

  <section id="general" data-tour="buy">
    <h2>{t('sum.generalBuy')} {#if busy}<span class="muted">{t('sum.computing')}</span>{/if}</h2>
    <PurchaseTable counts={all} empty={busy ? '' : t('sum.noSurfaces')} />
    <p class="hint">{t('sum.generalNote')}</p>
  </section>

  {#each rooms as r (r.roomId)}
    {@const shown = shownOf(r)}
    {@const many = r.variants.length > 1}
    <section class="room" id="room-{r.roomId}">
      <div class="room-head">
        <h2>{r.name}</h2>
        <span class="muted">{tn('sum.roomInfo', shown.surfaces.length, { area: area(shown.area) })}{many ? t('sum.variants', { n: r.variants.length }) : ''}</span>
      </div>
      {#if many}
        {@const fewest = Math.min(...r.variants.map((v) => totals(v.counts).tiles))}
        <h3>{t('sum.compare')}</h3>
        <table class="data compare">
          <thead>
            <tr>
              <th>{t('sum.variant')}</th>
              <th class="num">{t('sum.laidArea')}</th>
              <th>{t('sum.tilesAreaPcsBoxes')}</th>
              <th class="num">{t('sum.pieces')}</th>
              <th class="num">{t('sum.boxes')}</th>
              <th class="noprint"></th>
            </tr>
          </thead>
          <tbody>
            {#each r.variants as v (v.id)}
              {@const sum = totals(v.counts)}
              <tr class:shown={v.id === shown.id} onclick={() => (picked[r.roomId] = v.id)} title={t('sum.showDetails')}>
                <td>
                  <b>{v.name}</b>
                  {#if v.id === r.active}<span class="badge" title={t('sum.activeHelp')}>{t('sum.active')}</span>{/if}
                </td>
                <td class="num">{area(v.area)}</td>
                <td>
                  {#each v.counts as c (c.tile.id)}
                    <span class="chip"><span class="swatch" style:background={c.tile.color}></span> {c.tile.name}: <b>{area(c.area)}</b> · {t('sum.pcs', { n: c.total })} · {t('sum.boxesShort', { n: c.boxes })}</span>
                  {:else}
                    <span class="muted">{t('sum.none')}</span>
                  {/each}
                </td>
                <td class="num"><b class:best={sum.tiles === fewest && sum.tiles > 0}>{sum.tiles}</b></td>
                <td class="num"><b>{sum.boxes}</b></td>
                <td class="noprint">
                  {#if v.id !== r.active}
                    <button onclick={(e) => { e.stopPropagation(); activate(r.roomId, v.id); }} title={t('sum.makeActiveHelp')}>{t('sum.makeActive')}</button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        <h3>{t(shown.id === r.active ? 'sum.variantBuyActive' : 'sum.variantBuy', { name: shown.name })}</h3>
      {/if}
      {#if shown.surfaces.length}
        <PurchaseTable counts={shown.counts} empty={t('sum.noCells')} />
        <table class="data surfaces">
          <thead>
            <tr><th>{t('sum.surface')}</th><th class="num">{t('sum.netArea')}</th><th>{t('sum.surfaceTiles')}</th><th></th></tr>
          </thead>
          <tbody>
            {#each shown.surfaces as s (s.surfaceId)}
              <tr>
                <td>{s.name}</td>
                <td class="num">{area(s.area)}</td>
                <td>
                  {#each s.counts as c (c.tile.id)}
                    <span class="chip"><span class="swatch" style:background={c.tile.color}></span> {c.tile.name}: <b>{area(c.area)}</b> · <b>{t('sum.pcs', { n: c.total })}</b></span>
                  {:else}
                    <span class="muted">{t('sum.none')}</span>
                  {/each}
                </td>
                <td class="noprint"><button class="icon" onclick={() => open(r.roomId, shown.id, s.surfaceId)} title={t(shown.id === r.active ? 'sum.openLayout' : 'sum.activateOpen')}>→</button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="hint">{t(many ? 'sum.noSurfacesVariant' : 'sum.noSurfacesRoom')}</p>
      {/if}
    </section>
  {/each}

  <p class="hint">{t('sum.method')}</p>
</div>

<style>
  .page {
    padding: 20px 24px;
    overflow: auto;
    height: 100%;
    box-sizing: border-box;
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: 14px;
  }
  h1 {
    font-size: 20px;
    margin: 0 0 4px;
  }
  .settings {
    display: flex;
    gap: 14px;
    align-items: center;
    flex-wrap: wrap;
  }
  .jump {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  .jump button {
    border-radius: 14px;
    padding: 3px 12px;
  }
  section {
    scroll-margin-top: 12px;
    margin-bottom: 28px;
  }
  .room {
    border-top: 1px solid var(--line);
    padding-top: 18px;
  }
  .room-head {
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 8px;
  }
  .room-head h2 {
    margin: 0;
    font-size: 17px;
    text-transform: none;
    letter-spacing: 0;
    color: var(--fg);
  }
  .surfaces {
    margin-top: 12px;
  }
  h3 {
    font-size: 13px;
    margin: 14px 0 6px;
  }
  .compare tbody tr {
    cursor: pointer;
  }
  .compare tbody tr:hover {
    background: var(--chip-hover);
  }
  .compare button {
    white-space: nowrap;
  }
  .compare tr.shown {
    background: var(--tint);
  }
  .badge {
    margin-left: 6px;
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 8px;
    background: var(--accent);
    color: white;
  }
  .best {
    color: var(--accent);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-right: 12px;
    white-space: nowrap;
  }
  @media print {
    .page {
      height: auto;
      overflow: visible;
    }
    .room {
      break-inside: avoid;
    }
  }
</style>
