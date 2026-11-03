<!-- The tile library: the tiles that can be laid, with what is needed to buy them. -->
<script lang="ts">
  import { newTile, tileArea, uid, type TileShape } from '../core/model';
  import { surfaces } from '../core/rooms';
  import { cm, m2 } from './view.svelte';
  import { shapeName, surfaceName, t } from './i18n.svelte';
  import Num from './Num.svelte';
  import { app } from './state.svelte';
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
    <button class="primary" onclick={add}>{t('lib.add')}</button>
  </header>

  <table class="data">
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
              <Num bind:value={tile.width} min={0.5} unit="×" width="52px" title={t('lib.width')} />
              <Num bind:value={tile.height} min={0.5} unit="cm" width="52px" title={t('lib.height')} />
            {:else if tile.shape === 'square'}
              <Num bind:value={tile.width} min={0.5} unit="cm" width="52px" title={t('lib.side')} /> <span class="muted">{t('lib.sideShort')}</span>
            {:else}
              <Num bind:value={tile.width} min={0.5} unit="cm" width="52px" title={t('lib.hexSide')} />
              <span class="muted">{t('lib.hexAcross', { d: cm(Math.sqrt(3) * tile.width) })}</span>
            {/if}
          </td>
          <td><input type="color" bind:value={tile.color} /></td>
          <td class="num"><Num bind:value={tile.thickness} min={0} step={0.5} unit="mm" width="44px" /></td>
          <td><input bind:value={tile.brand} size="10" /></td>
          <td><input bind:value={tile.model} size="10" /></td>
          <td class="num"><Num bind:value={tile.perBox} min={0} step={1} width="44px" /></td>
          <td class="num muted">{tile.perBox > 0 ? m2(tileArea(tile) * tile.perBox) : '—'}</td>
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
