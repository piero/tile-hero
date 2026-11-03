<!-- The tile library: the tiles that can be laid, with what is needed to buy them. -->
<script lang="ts">
  import { mergeTiles, newTile, tileArea, uid, type TileShape } from '../core/model';
  import { surfaces } from '../core/rooms';
  import { area, num } from './view.svelte';
  import { lenValue, shapeName, surfaceName, t } from './i18n.svelte';
  import Num from './Num.svelte';
  import { app } from './state.svelte';
  import { exportLibrary, importLibrary } from './storage';
  import TileIcon from './TileIcon.svelte';

  const SHAPES: TileShape[] = ['square', 'rect', 'hex'];

  const tiles = $derived(app.project.tiles);

  /** Where each tile is used, as "Room · surface" names. */
  const uses = $derived.by(() => {
    const out = new Map<string, Set<string>>();
    for (const room of app.project.rooms)
      for (const s of surfaces(room)) {
        if (!s.surface.enabled) continue;
        for (const z of s.surface.zones) {
          const ids = new Set(z.tiles);
          for (const id of ids) {
            if (!id) continue;
            if (!out.has(id)) out.set(id, new Set());
            out.get(id)!.add(`${room.name} · ${surfaceName(s)}`);
          }
        }
      }
    return out;
  });

  async function importTiles() {
    try {
      const incoming = await importLibrary();
      if (!incoming) return;
      app.notice = t('lib.imported', mergeTiles(app.project.tiles, incoming));
    } catch (e) {
      app.error = (e as Error).message;
    }
  }

  function exportTiles() {
    exportLibrary($state.snapshot(app.project.tiles)).catch((e) => (app.error = (e as Error).message));
  }

  function add() {
    app.project.tiles.push(newTile({ name: t('sample.newTile') }));
  }

  function duplicate(i: number) {
    const tile = tiles[i];
    app.project.tiles.splice(i + 1, 0, { ...$state.snapshot(tile), id: uid('t'), name: t('lib.copy', { name: tile.name }) });
  }

  function remove(i: number) {
    const tile = tiles[i];
    const used = uses.get(tile.id);
    if (used && !confirm(t('lib.confirmDelete', { name: tile.name, uses: [...used].join(', ') }))) return;
    app.project.tiles.splice(i, 1);
  }

  function setShape(i: number, shape: TileShape) {
    const tile = tiles[i];
    if (tile.shape === shape) return;
    if (uses.has(tile.id) && !confirm(t('lib.confirmShape'))) return;
    tile.shape = shape;
    if (shape === 'rect' && tile.height === tile.width) tile.height = tile.width / 2;
    if (shape === 'hex') tile.width = Math.min(tile.width, 20);
  }
</script>

<div class="page">
  <header>
    <div>
      <h1>{t('lib.title')}</h1>
      <p class="hint">{t('lib.intro')}</p>
    </div>
    <div class="tools" data-tour="library-files">
      <button onclick={importTiles} title={t('lib.importHelp')}>{t('lib.import')}</button>
      <button onclick={exportTiles} title={t('lib.exportHelp')} disabled={!tiles.length}>{t('lib.export')}</button>
      <button class="primary" onclick={add}>{t('lib.add')}</button>
    </div>
  </header>

  <table class="data" data-tour="tiles">
    <thead>
      <tr>
        <th></th>
        <th>{t('lib.name')}</th>
        <th>{t('lib.shape')}</th>
        <th>{t('lib.size')}</th>
        <th>{t('lib.colour')}</th>
        <th class="num">{t('lib.thickness')}</th>
        <th>{t('lib.brand')}</th>
        <th>{t('lib.model')}</th>
        <th class="num">{t('lib.perBox')}</th>
        <th class="num">{t('lib.m2PerBox')}</th>
        <th></th>
      </tr>
    </thead>
    <tbody>
      {#each tiles as tile, i (tile.id)}
        <tr>
          <td><TileIcon tile={tile} /></td>
          <td><input class="name" bind:value={tile.name} /></td>
          <td>
            <select value={tile.shape} onchange={(e) => setShape(i, e.currentTarget.value as TileShape)}>
              {#each SHAPES as k (k)}<option value={k}>{shapeName(k)}</option>{/each}
            </select>
          </td>
          <td class="dims">
            {#if tile.shape === 'rect'}
              <Num bind:value={tile.width} min={0.5} len="cm" unit="×" width="52px" title={t('lib.width')} />
              <Num bind:value={tile.height} min={0.5} len="cm" unit="cm" width="52px" title={t('lib.height')} />
            {:else if tile.shape === 'square'}
              <Num bind:value={tile.width} min={0.5} len="cm" unit="cm" width="52px" title={t('lib.side')} /> <span class="muted">{t('lib.sideShort')}</span>
            {:else}
              <Num bind:value={tile.width} min={0.5} len="cm" unit="cm" width="52px" title={t('lib.hexSide')} />
              <span class="muted">{t('lib.hexAcross', { d: num(lenValue(Math.sqrt(3) * tile.width), 2) })}</span>
            {/if}
          </td>
          <td><input type="color" bind:value={tile.color} /></td>
          <td class="num"><Num bind:value={tile.thickness} min={0} step={0.5} len="mm" unit="mm" width="44px" /></td>
          <td><input bind:value={tile.brand} size="10" /></td>
          <td><input bind:value={tile.model} size="10" /></td>
          <td class="num"><Num bind:value={tile.perBox} min={0} step={1} width="44px" /></td>
          <td class="num muted">{tile.perBox > 0 ? area(tileArea(tile) * tile.perBox) : '—'}</td>
          <td class="actions">
            <button class="icon" title={t('lib.duplicate')} onclick={() => duplicate(i)}>⧉</button>
            <button class="icon danger" title={t('lib.delete')} onclick={() => remove(i)}>✕</button>
          </td>
        </tr>
        {#if uses.get(tile.id)}
          <tr class="uses"><td></td><td colspan="10" class="hint">{t('lib.usedIn', { uses: [...uses.get(tile.id)!].join(' · ') })}</td></tr>
        {/if}
      {:else}
        <tr><td colspan="11" class="hint">{t('lib.empty')}</td></tr>
      {/each}
    </tbody>
  </table>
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
  .tools {
    display: flex;
    gap: 8px;
    flex: none;
  }
  h1 {
    font-size: 20px;
    margin: 0 0 4px;
  }
  .name {
    width: 190px;
  }
  .dims {
    white-space: nowrap;
  }
  .actions {
    white-space: nowrap;
  }
  tr.uses td {
    border-bottom-color: var(--line);
    padding-top: 0;
  }
  tbody tr:has(+ tr.uses) td {
    border-bottom: none;
  }
</style>
