<script lang="ts">
  import { defaultProject, newRoom, type Project } from './core/model';
  import { i18n, LANGS, setLang, t, type Lang } from './ui/i18n.svelte';
  import Rooms from './ui/Rooms.svelte';
  import { app, sampleNames, type Tab } from './ui/state.svelte';
  import { exportProject, importProject, isDesktop } from './ui/storage';
  import Summary from './ui/Summary.svelte';
  import TileLibrary from './ui/TileLibrary.svelte';

  app.start();
  document.documentElement.lang = i18n.lang;

  // Every change: an undo step and a save, after a pause.
  $effect(() => {
    if (app.ready) app.changed(JSON.stringify(app.project));
  });

  const TABS: Tab[] = ['library', 'rooms', 'summary'];

  function blank(): Project {
    const p = defaultProject(sampleNames());
    p.tiles = p.tiles.slice(0, 1);
    p.rooms = [newRoom(t('sample.newRoom', { n: 1 }), 400, 300, t('variant.prefix'))];
    return p;
  }

  async function run(f: () => Promise<void>) {
    try {
      await f();
    } catch (e) {
      app.error = (e as Error).message;
    }
  }

  function newProject(example: boolean) {
    const what = t(isDesktop() ? 'app.replaceDesktop' : 'app.replaceWeb');
    if (!confirm(`${t(example ? 'app.confirmExample' : 'app.confirmNew')} ${what}`)) return;
    app.replace(example ? defaultProject(sampleNames()) : blank());
  }

  function open() {
    run(async () => {
      const loaded = await importProject();
      if (loaded?.project) app.replace(loaded.project, loaded.location);
    });
  }

  function save() {
    run(async () => {
      const path = await exportProject($state.snapshot(app.project) as Project);
      if (path) app.location = path;
    });
  }

  function keys(e: KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
    const t = e.target as HTMLElement;
    if (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text') return; // the field's own undo
    e.preventDefault();
    if (e.shiftKey) app.redo();
    else app.undo();
  }
</script>

<svelte:window onkeydown={keys} />

{#if app.ready}
  <div class="app">
    <header class="noprint">
      <div class="brand">
        <img src="./tile-hero-256.png" alt="" width="24" height="24" />
        <b>{__APP_NAME__}</b>
      </div>
      <nav>
        {#each TABS as id (id)}
          <button class:on={app.tab === id} onclick={() => (app.tab = id)}>{t(`tab.${id}`)}</button>
        {/each}
      </nav>
      <div class="actions">
        <button class="icon" title={t('app.undo')} disabled={!app.canUndo} onclick={() => app.undo()}>↶</button>
        <button class="icon" title={t('app.redo')} disabled={!app.canRedo} onclick={() => app.redo()}>↷</button>
        <span class="sep"></span>
        <button onclick={() => newProject(false)}>{t('app.new')}</button>
        <button onclick={() => newProject(true)} title={t('app.exampleHelp')}>{t('app.example')}</button>
        <button onclick={open}>{t(isDesktop() ? 'app.open' : 'app.import')}</button>
        <button onclick={save}>{t(isDesktop() ? 'app.saveAs' : 'app.export')}</button>
        <span class="where muted" title={app.location || t('where.browser')}>{t('app.savedIn', { where: app.location.split('/').pop() || t('where.browser') })}</span>
        <select class="lang" title={t('app.language')} aria-label={t('app.language')} value={i18n.lang} onchange={(e) => setLang(e.currentTarget.value as Lang)}>
          {#each LANGS as l (l.id)}<option value={l.id}>{l.label}</option>{/each}
        </select>
      </div>
    </header>
    {#if app.error}
      <div class="error">{app.error} <button class="icon" onclick={() => (app.error = '')}>✕</button></div>
    {/if}
    <main>
      {#if app.tab === 'library'}
        <TileLibrary />
      {:else if app.tab === 'rooms'}
        <Rooms />
      {:else}
        <Summary />
      {/if}
    </main>
  </div>
{/if}

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  header {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--line);
    background: var(--sidebar);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
  }
  nav {
    display: flex;
    gap: 2px;
    background: var(--chip-hover);
    border-radius: 7px;
    padding: 2px;
  }
  nav button {
    border: none;
    background: none;
    padding: 4px 12px;
    border-radius: 5px;
  }
  nav button.on {
    background: var(--bg);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
    font-weight: 600;
  }
  .actions {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .actions .icon {
    font-size: 17px;
  }
  .sep {
    width: 8px;
  }
  .where {
    font-size: 12px;
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lang {
    font-size: 12px;
  }
  .error {
    background: color-mix(in srgb, var(--danger) 15%, var(--bg));
    color: var(--danger);
    padding: 6px 12px;
    border-bottom: 1px solid var(--line);
  }
  main {
    flex: 1;
    min-height: 0;
  }
  @media print {
    .app {
      height: auto;
    }
  }
</style>
