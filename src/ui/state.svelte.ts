// The open project, what is selected, undo/redo, and saving after every change.

import { SvelteSet } from 'svelte/reactivity';
import { defaultProject, type Project, type SampleNames, type Tile } from '../core/model';
import { t } from './i18n.svelte';
import { loadProject, saveProject } from './storage';

/** The example project's names, in the language in use. */
export const sampleNames = (): SampleNames => ({
  room: t('sample.room'),
  grey: t('sample.grey'),
  anthracite: t('sample.anthracite'),
  oak: t('sample.oak'),
  white: t('sample.white'),
  green: t('sample.green'),
  brand: t('sample.brand'),
  stone: t('sample.stone'),
  wood: t('sample.wood'),
  centre: t('zone.centre'),
  border: t('zone.border'),
  variantPrefix: t('variant.prefix'),
});

export type Tab = 'library' | 'rooms' | 'summary';

class AppState {
  project = $state<Project>(defaultProject(sampleNames()));
  tab = $state<Tab>('rooms');
  roomId = $state('');
  /** Surface whose layout is open, or '' for the room's outline. */
  surfaceId = $state('');
  location = $state('');
  error = $state('');
  ready = $state(false);
  /** Rooms and surfaces shown in 3D instead of the 2D editor. */
  view3d = $state(false);
  /** Zones hidden from view (2D and 3D); only on screen, not saved, not counted out. */
  hiddenZones = new SvelteSet<string>();
  canUndo = $state(false);
  canRedo = $state(false);

  #history: string[] = [];
  #future: string[] = [];
  #last = '';
  #timer: ReturnType<typeof setTimeout> | undefined;

  get room() {
    return this.project.rooms.find((r) => r.id === this.roomId) ?? this.project.rooms[0];
  }

  tile(id: string): Tile | undefined {
    return this.project.tiles.find((t) => t.id === id);
  }

  async start() {
    try {
      const loaded = await loadProject();
      this.location = loaded.location;
      if (loaded.project) this.project = loaded.project;
    } catch (e) {
      this.error = t('error.read', { msg: (e as Error).message });
    }
    this.#last = JSON.stringify(this.project);
    this.roomId = this.project.rooms[0]?.id ?? '';
    this.ready = true;
  }

  /** Replaces the whole project (new or opened file); undoable like any other change. */
  replace(p: Project, location?: string) {
    this.project = p;
    if (location) this.location = location;
    this.roomId = p.rooms[0]?.id ?? '';
    this.surfaceId = '';
  }

  /** Called on every change of the project: records an undo step and saves, after a pause. */
  changed(json: string) {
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
    this.#save();
  }

  #save() {
    saveProject(this.project, this.location).then(
      () => (this.error = ''),
      (e) => (this.error = t('error.save', { msg: (e as Error).message })),
    );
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
    this.#sync();
    this.#save();
  }
}

export const app = new AppState();
