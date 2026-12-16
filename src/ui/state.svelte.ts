// The open project, what is selected, undo/redo, and whether it has unsaved changes.

import { SvelteSet } from 'svelte/reactivity';
import { defaultProject, type Project, type SampleNames, type Tile } from '../core/model';
import { clearDraft, isDesktop, loadDraft, loadProject, saveDraft, saveProject, saveProjectAs, tiny } from './storage';
import { locale, t } from './i18n.svelte';

/** The example project's names, in the language in use. */
export const sampleNames = (): SampleNames => ({
  room: t('sample.room'),
  kitchen: t('sample.kitchen'),
  grey: t('sample.grey'),
  anthracite: t('sample.anthracite'),
  oak: t('sample.oak'),
  white: t('sample.white'),
  green: t('sample.green'),
  black: t('sample.black'),
  metroWhite: t('sample.metroWhite'),
  metroGreen: t('sample.metroGreen'),
  brand: t('sample.brand'),
  stone: t('sample.stone'),
  wood: t('sample.wood'),
  centre: t('zone.centre'),
  border: t('zone.border'),
  band: t('sample.band'),
  backsplash: t('sample.backsplash'),
  flowers: t('sample.flowers'),
  checkerboard: t('sample.checkerboard'),
  door: t('hole.door'),
  window: t('hole.window'),
  shower: t('sample.shower'),
  island: t('sample.island'),
  variantPrefix: t('variant.prefix'),
});

export type Tab = 'library' | 'rooms' | 'summary';

class AppState {
  project = $state<Project>(defaultProject(sampleNames()));
  tab = $state<Tab>('rooms');
  roomId = $state('');
  /** Surface whose layout is open, or '' for the room's outline. */
  surfaceId = $state('');
  /** File the project is saved in (desktop), or '' (browser storage, or not saved yet). */
  location = $state('');
  /** The project differs from what was last saved or opened. */
  dirty = $state(false);
  error = $state('');
  /** A message that isn't an error, such as changes recovered from the last session. */
  notice = $state('');
  /** Desktop: asking whether to save before quitting. */
  quitting = $state(false);
  ready = $state(false);
  /** Rooms and surfaces shown in 3D instead of the 2D editor. */
  view3d = $state(false);
  /** 2D editor: the selected zone is outlined and the others dimmed; off, all look as laid. */
  highlightZone = $state(true);
  /** Zones hidden from view (2D and 3D); only on screen, not saved, not counted out. */
  hiddenZones = new SvelteSet<string>();
  canUndo = $state(false);
  canRedo = $state(false);

  #history: string[] = [];
  #future: string[] = [];
  #last = '';
  /** The project as last saved or opened. */
  #saved = '';
  #timer: ReturnType<typeof setTimeout> | undefined;

  get room() {
    return this.project.rooms.find((r) => r.id === this.roomId) ?? this.project.rooms[0];
  }

  tile(id: string): Tile | undefined {
    return this.project.tiles.find((t) => t.id === id);
  }

  #started = () => {};
  /** Resolves once the project has been loaded at startup. */
  started: Promise<void> = new Promise((resolve) => (this.#started = resolve));

  /** The name the project goes by: its file's, or the browser's storage, or "Untitled". */
  get name() {
    if (this.location) return this.location.split('/').pop()!.replace(/\.tilehero$/, '');
    return isDesktop() ? t('app.untitled') : t('where.browser');
  }

  async start() {
    try {
      const loaded = await loadProject();
      this.location = loaded.location;
      if (loaded.project) this.project = loaded.project;
    } catch (e) {
      this.error = t('error.read', { msg: (e as Error).message });
    }
    this.#last = this.#saved = JSON.stringify(this.project);
    // Changes not saved when the desktop app was last quit: kept, still to be saved.
    const draft = await loadDraft();
    if (draft) {
      // Compared with its file if that is the one just read; otherwise unsaved anyway.
      if (draft.location !== this.location) this.#saved = '';
      this.project = draft.project;
      this.location = draft.location;
      this.#last = JSON.stringify(this.project);
      this.dirty = this.#last !== this.#saved;
      this.notice = t('app.recovered', { time: new Date(draft.time).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) });
    }
    this.#openFirst();
    this.ready = true;
    this.#started();
  }

  /** True if there are no unsaved changes, or the user agrees to lose them. */
  confirmDiscard(): boolean {
    return !this.dirty || confirm(t('app.discard', { name: this.name }));
  }

  /**
   * Replaces the whole project with one opened from a file, or with a new one not saved yet
   * (location ''), with a history of its own. Ask confirmDiscard() first.
   */
  replace(p: Project, location = '') {
    clearTimeout(this.#timer);
    this.#history = [];
    this.#future = [];
    this.project = p;
    this.location = location;
    this.#last = this.#saved = JSON.stringify(p);
    // A new project in the browser replaces the stored one only when saved.
    this.dirty = false;
    this.notice = '';
    this.#sync();
    this.#openFirst();
    void clearDraft();
  }

  /** Saves where the project is kept; on the desktop, asks where if it was never saved. */
  async save(): Promise<void> {
    if (isDesktop() && !this.location) return this.saveAs();
    const json = JSON.stringify(this.project);
    await saveProject(this.project, this.location);
    this.#saved = json;
    this.#settle();
  }

  /** Desktop: saves in a file the user picks, which becomes the project's. Browser: downloads a copy. */
  async saveAs(): Promise<void> {
    const json = JSON.stringify(this.project);
    const path = await saveProjectAs($state.snapshot(this.project) as Project);
    if (!path) return;
    this.location = path;
    this.#saved = json;
    this.#settle();
  }

  /** Desktop: quits, after asking about unsaved changes. */
  quit() {
    if (this.dirty) this.quitting = true;
    else tiny()?.quit();
  }

  /** Quits without saving: the changes are not kept for the next launch either. */
  async discardAndQuit() {
    clearTimeout(this.#timer);
    await clearDraft();
    tiny()?.quit();
  }

  #settle() {
    this.dirty = JSON.stringify(this.project) !== this.#saved;
    this.notice = '';
    this.error = '';
    if (!this.dirty) void clearDraft();
  }

  /** Opens the first room on its floor (or its first tiled surface, or its outline). */
  #openFirst() {
    const room = this.project.rooms[0];
    this.roomId = room?.id ?? '';
    this.surfaceId = !room ? '' : room.floor.enabled ? room.floor.id : (room.walls.find((w) => w.enabled)?.id ?? '');
  }

  /** Called on every change of the project: records an undo step after a pause. */
  changed(json: string) {
    this.dirty = json !== this.#saved;
    if (json === this.#last) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#commit(json), 350);
  }

  #commit(json: string) {
    if (json === this.#last) return;
    this.#history.push(this.#last);
    if (this.#history.length > 200) this.#history.shift();
    this.#future = [];
    this.#last = json;
    this.#sync();
    this.#keepDraft();
  }

  /** Desktop: the unsaved changes are kept aside, in case the app is quit before they are saved. */
  #keepDraft() {
    if (!isDesktop()) return;
    const draft = this.dirty ? saveDraft($state.snapshot(this.project) as Project, this.location) : clearDraft();
    draft.catch((e) => (this.error = t('error.draft', { msg: (e as Error).message })));
  }

  #sync() {
    this.canUndo = this.#history.length > 0;
    this.canRedo = this.#future.length > 0;
  }

  undo() {
    this.#flush();
    const prev = this.#history.pop();
    if (prev === undefined) return;
    this.#future.push(this.#last);
    this.#restore(prev);
  }

  redo() {
    this.#flush();
    const next = this.#future.pop();
    if (next === undefined) return;
    this.#history.push(this.#last);
    this.#restore(next);
  }

  #flush() {
    clearTimeout(this.#timer);
    const now = JSON.stringify(this.project);
    if (now !== this.#last) this.#commit(now);
  }

  #restore(json: string) {
    this.#last = json;
    this.project = JSON.parse(json);
    if (!this.project.rooms.some((r) => r.id === this.roomId)) this.roomId = this.project.rooms[0]?.id ?? '';
    this.dirty = json !== this.#saved;
    this.#sync();
    this.#keepDraft();
  }
}

export const app = new AppState();
