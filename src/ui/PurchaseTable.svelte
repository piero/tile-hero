<!-- What to buy, by tile: whole tiles, cut pieces, tiles for the cuts, with waste, boxes. -->
<script lang="ts">
  import { totals, type TileCount } from '../core/count';
  import { t } from './i18n.svelte';
  import TileIcon from './TileIcon.svelte';
  import { m2 } from './view.svelte';

  let { counts, empty = '' }: { counts: TileCount[]; empty?: string } = $props();

  const sum = $derived(totals(counts));
</script>

<table class="data purchase">
  <colgroup>
    <col style:width="34px" />
    <col style:width="20%" />
    <col style:width="15%" />
    <col span="6" />
    <col style:width="18%" />
  </colgroup>
  <thead>
    <tr>
      <th></th>
      <th>{t('buy.tile')}</th>
      <th>{t('buy.brandModel')}</th>
      <th class="num">{t('buy.area')}</th>
      <th class="num">{t('buy.full')}</th>
      <th class="num">{t('buy.cuts')}</th>
      <th class="num">{t('buy.cutTiles')}</th>
      <th class="num">{t('buy.net')}</th>
      <th class="num">{t('buy.total')}</th>
      <th class="num">{t('buy.boxes')}</th>
    </tr>
  </thead>
  <tbody>
    {#each counts as c (c.tile.id)}
      <tr>
        <td><TileIcon tile={c.tile} size={22} /></td>
        <td>{c.tile.name}</td>
        <td class="muted">{[c.tile.brand, c.tile.model].filter(Boolean).join(' · ')}</td>
        <td class="num">{m2(c.area)} m²</td>
        <td class="num">{c.full}</td>
        <td class="num">{c.cuts}</td>
        <td class="num">{c.cutTiles}</td>
        <td class="num">{c.net}</td>
        <td class="num"><b>{c.total}</b></td>
        <td class="num"><b>{c.boxes || '—'}</b>{#if c.boxes}<span class="muted">{t('buy.boxesOf', { per: c.tile.perBox, left: c.boxes * c.tile.perBox - c.total })}</span>{/if}</td>
      </tr>
    {:else}
      <tr><td colspan="10" class="hint">{empty}</td></tr>
    {/each}
  </tbody>
  {#if counts.length > 1}
    <tfoot>
      <tr>
        <td></td>
        <td colspan="2"><b>{t('buy.sum')}</b></td>
        <td class="num"><b>{m2(sum.area)} m²</b></td>
        <td colspan="4"></td>
        <td class="num"><b>{sum.tiles}</b></td>
        <td class="num"><b>{sum.boxes}</b></td>
      </tr>
    </tfoot>
  {/if}
</table>

<style>
  .purchase {
    table-layout: fixed;
  }
  .purchase td {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .purchase th {
    white-space: normal;
    vertical-align: bottom;
  }
  tfoot td {
    border-bottom: none;
    padding-top: 6px;
  }
</style>
