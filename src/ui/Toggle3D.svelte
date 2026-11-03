<!-- Switches the editors between the 2D drawing and the 3D view. -->
<script lang="ts">
  import { t } from './i18n.svelte';
  import { app } from './state.svelte';
</script>

<span class="seg" role="group" data-tour="view3d" aria-label={t('view.label')}>
  <button class:on={!app.view3d} onclick={() => (app.view3d = false)} title={t('view.2d')}>2D</button>
  <button class:on={app.view3d} onclick={() => (app.view3d = true)} title={t('view.3d')}>3D</button>
</span>

<style>
  .seg {
    display: inline-flex;
  }
  .seg button {
    border-radius: 0;
    padding: 3px 10px;
  }
  .seg button:first-child {
    border-radius: 5px 0 0 5px;
  }
  .seg button:last-child {
    border-radius: 0 5px 5px 0;
    margin-left: -1px;
  }
  .seg button.on {
    background: var(--tint);
    border-color: var(--tint-line);
    font-weight: 600;
  }
</style>
