<script lang="ts">
  import { defaultProject, newRoom, type Project } from './core/model';
  import { i18n, LANGS, setLang, setUnits, t, type Lang, type Units } from './ui/i18n.svelte';
  import Rooms from './ui/Rooms.svelte';
  import { app, sampleNames, type Tab } from './ui/state.svelte';
  import { importProject, isDesktop, openPath, tiny } from './ui/storage';
  import Summary from './ui/Summary.svelte';
  import TileLibrary from './ui/TileLibrary.svelte';
  import Tour from './ui/Tour.svelte';

  let touring = $state(false);

  app.start();
  document.documentElement.lang = i18n.lang;

  // Every change: an undo step after a pause, and whether there is something to save.
  $effect(() => {
    if (app.ready) app.changed(JSON.stringify(app.project));
  });

  // The window's title shows the project, and whether it has unsaved changes.
  $effect(() => {
    const title = `${app.dirty ? '• ' : ''}${isDesktop() ? `${app.name} — ` : ''}${__APP_NAME__}`;
    document.title = title;
    tiny()?.win.setTitle(title).catch(() => {});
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

  /** A new or example project, not saved anywhere until the user saves it. */
  function newProject(example: boolean) {
    if (app.confirmDiscard()) app.replace(example ? defaultProject(sampleNames()) : blank());
  }

  function open() {
    if (!app.confirmDiscard()) return;
    run(async () => {
      const loaded = await importProject();
      if (loaded?.project) app.replace(loaded.project, loaded.location);
    });
  }

  // A .tilehero file opened from Finder or the Dock (also while the app is running): once the
  // last project has loaded, so that it doesn't replace the opened one.
  tiny()?.app.onOpenFiles?.((paths) => {
    const path = paths.findLast((p) => p.endsWith('.tilehero')) ?? paths.at(-1);
    if (!path) return;
    run(async () => {
      await app.started;
      if (path === app.location || !app.confirmDiscard()) return;
      const loaded = await openPath(path);
      if (loaded.project) app.replace(loaded.project, loaded.location);
    });
  });

  const save = () => run(() => app.save().catch((e) => Promise.reject(new Error(t('error.save', { msg: (e as Error).message })))));
  const saveAs = () => run(() => app.saveAs());

  // Desktop: TinyJS has no hook to stop a quit, so the app menu gets a Quit item of its own
  // with ⌘Q: placed above the stock one, it takes the shortcut, and asks about unsaved
  // changes first. Quit Without Saving drops them straight away, without asking. A File menu has the project's commands with their usual shortcuts.
  $effect(() => {
    const tj = tiny();
    if (!tj?.menu) return;
    tj.menu
      .set([
        {
          role: 'app',
          standard: false,
          items: [
            { id: 'quit', label: t('app.quit', { app: __APP_NAME__ }), key: 'q' },
            { id: 'quitDiscard', label: t('app.quitDiscard') },
          ],
        },
        {
          title: t('app.file'),
          items: [
            { id: 'new', label: t('app.new'), key: 'n' },
            { id: 'open', label: t('app.open'), key: 'o' },
            { separator: true },
            { id: 'save', label: t('app.save'), key: 's' },
            { id: 'saveAs', label: t('app.saveAs'), key: 'S' },
          ],
        },
      ])
      .catch(() => {});
  });
  tiny()?.menu?.on((id) => {
    if (id === 'quit') {
      tiny()!.win.show();
      app.quit();
    } else if (id === 'quitDiscard') run(() => app.discardAndQuit());
    else if (id === 'new') newProject(false);
    else if (id === 'open') open();
    else if (id === 'save') save();
    else if (id === 'saveAs') saveAs();
  });

  function saveAndQuit() {
    run(async () => {
      await app.save();
      if (!app.dirty) tiny()?.quit();
      else app.quitting = false; // Save as… cancelled: stay
    });
  }

  // Web: the browser asks before leaving a page with unsaved changes. (The desktop app can't
  // stop a quit: its unsaved changes are kept aside and recovered at the next launch.)
  function leaving(e: BeforeUnloadEvent) {
    if (!app.dirty || isDesktop()) return;
    e.preventDefault();
    e.returnValue = '';
  }

  function keys(e: KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (e.shiftKey && isDesktop()) saveAs();
      else save();
      return;
    }
    if (e.key.toLowerCase() !== 'z') return;
    const t = e.target as HTMLElement;
    if (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text') return; // the field's own undo
    e.preventDefault();
    if (e.shiftKey) app.redo();
    else app.undo();
  }
</script>

<svelte:window onkeydown={keys} onbeforeunload={leaving} />

{#if app.ready}
  <div class="app">
    <header class="noprint">
      <div class="brand">
        <img src="./tile-hero-256.png" alt="" width="24" height="24" />
        <b>{__APP_NAME__}</b>
      </div>
      <nav data-tour="tabs">
        {#each TABS as id (id)}
          <button class:on={app.tab === id} onclick={() => (app.tab = id)}>{t(`tab.${id}`)}</button>
        {/each}
      </nav>
      <button class="tour" onclick={() => (touring = true)} title={t('tour.buttonHelp')}>{t('tour.button')}</button>
      <div class="actions" data-tour="actions">
        <button class="icon" title={t('app.undo')} disabled={!app.canUndo} onclick={() => app.undo()}>↶</button>
        <button class="icon" title={t('app.redo')} disabled={!app.canRedo} onclick={() => app.redo()}>↷</button>
        <span class="sep"></span>
        <button onclick={() => newProject(false)}>{t('app.new')}</button>
        <button onclick={() => newProject(true)} title={t('app.exampleHelp')}>{t('app.example')}</button>
        <button onclick={open}>{t(isDesktop() ? 'app.open' : 'app.import')}</button>
        <button class:primary={app.dirty} onclick={save} title={t('app.saveHelp')}>{t('app.save')}</button>
        <button onclick={saveAs} title={isDesktop() ? undefined : t('app.exportHelp')}>{t(isDesktop() ? 'app.saveAs' : 'app.export')}</button>
        <span class="where" title={app.dirty ? t('app.unsavedHelp') : app.location || t('where.browser')}>
          <span class="muted">{app.name}</span>
          {#if app.dirty}<span class="dirty">· {t('app.unsaved')}</span>{/if}
        </span>
        <select class="lang" title={t('app.language')} aria-label={t('app.language')} value={i18n.lang} onchange={(e) => setLang(e.currentTarget.value as Lang)}>
          {#each LANGS as l (l.id)}<option value={l.id}>{l.label}</option>{/each}
        </select>
        <select class="lang" title={t('app.units')} aria-label={t('app.units')} value={i18n.units} onchange={(e) => setUnits(e.currentTarget.value as Units)}>
          <option value="metric">{t('units.metric')}</option>
          <option value="imperial">{t('units.imperial')}</option>
        </select>
      </div>
    </header>
    {#if app.error}
      <div class="error">{app.error} <button class="icon" onclick={() => (app.error = '')}>✕</button></div>
    {/if}
    {#if app.quitting}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="veil" role="dialog" aria-modal="true" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (app.quitting = false)}>
        <div class="ask">
          <img src="./tile-hero-256.png" alt="" width="48" height="48" />
          <p><b>{t('app.quitAsk', { name: app.name })}</b></p>
          <p class="muted">{t('app.quitDetail')}</p>
          <div class="buttons">
            <button onclick={() => run(() => app.discardAndQuit())}>{t('app.dontSave')}</button>
            <span></span>
            <button onclick={() => (app.quitting = false)}>{t('app.cancel')}</button>
            <!-- svelte-ignore a11y_autofocus -->
            <button class="primary" autofocus onclick={saveAndQuit}>{t('app.save')}</button>
          </div>
        </div>
      </div>
    {/if}
    {#if app.notice}
      <div class="notice">{app.notice} <button class="icon" onclick={() => (app.notice = '')}>✕</button></div>
    {/if}
    {#if touring}<Tour onclose={() => (touring = false)} />{/if}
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
  .tour {
    font-size: 12px;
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
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dirty {
    color: var(--accent);
  }
  .lang {
    font-size: 12px;
  }
  .notice {
    background: var(--tint);
    padding: 6px 12px;
    border-bottom: 1px solid var(--line);
  }
  .error {
    background: color-mix(in srgb, var(--danger) 15%, var(--bg));
    color: var(--danger);
    padding: 6px 12px;
    border-bottom: 1px solid var(--line);
  }
  .veil {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: rgba(0, 0, 0, 0.35);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 12vh;
  }
  .ask {
    width: 340px;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 20px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
    text-align: center;
  }
  .ask p {
    margin: 10px 0 0;
  }
  .buttons {
    display: flex;
    gap: 8px;
    margin-top: 18px;
  }
  .buttons span {
    flex: 1;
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
