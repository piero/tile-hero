<!-- The 3D view, loaded (with Three.js) only when first shown. -->
<script lang="ts">
  import type { Room } from '../core/model';
  import { t } from './i18n.svelte';
  import { app } from './state.svelte';

  let { room, focusId = '', focusName = '' }: { room: Room; focusId?: string; focusName?: string } = $props();
</script>

{#await import('./View3D.svelte')}
  <p class="hint loading">{t('view3d.loading')}</p>
{:then m}
  <m.default {room} tiles={app.project.tiles} hidden={app.hiddenZones} {focusId} {focusName} />
{:catch e}
  <p class="hint loading">Vista 3D non disponibile: {e.message}</p>
{/await}

<style>
  .loading {
    padding: 20px;
  }
</style>
