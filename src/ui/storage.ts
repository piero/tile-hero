// Where the project is kept. Nothing is written until the user saves. In the browser:
// localStorage, plus export/import of a .tilehero file. In the desktop app (TinyJS): a file
// on disk, read and written through the backend (tiny/backend/main.ts), and a recovery copy
// of unsaved changes, since the app can't stop the user from quitting.

import { libraryFile, NotALibraryError, NotAProjectError, normalizeProject, readLibrary, type Project, type Tile } from '../core/model';
import { t as tr } from './i18n.svelte';

export interface MenuItem {
  id?: string;
  label?: string;
  /** Shortcut with ⌘ (Ctrl elsewhere): 'q'; an uppercase letter adds ⇧. */
  key?: string;
  separator?: boolean;
}

interface Tiny {
  api: { call(method: string, params?: object): Promise<unknown> };
  quit(): void;
  /** The menu bar; a { role: 'app' } block adds items to the macOS application menu. */
  menu: { set(menus: { role?: string; standard?: boolean; title?: string; items: MenuItem[] }[]): Promise<unknown>; on(fn: (id: string) => void): () => void };
  win: { setTitle(title: string): Promise<unknown>; show(): void };
  store: { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> };
  app: {
    paths(): Promise<{ documents: string; data: string }>;
    /** Files opened with the app from Finder, the Dock or the command line (packaged app only). */
    onOpenFiles?(fn: (paths: string[]) => void): void;
  };
  dialog: {
    saveFile(o?: { types?: string[] }): Promise<string | null>;
    openFile(o?: { types?: string[] }): Promise<string | null>;
  };
}

export const tiny = (): Tiny | undefined => (window as unknown as { tiny?: Tiny }).tiny;
export const isDesktop = () => !!tiny();

const KEY = 'tilehero.project';
const EXT = 'tilehero';
/** A tile library on its own. */
const LIB = 'tilelib';

export interface Loaded {
  project: Project | null;
  /** File the project is kept in (desktop), or '' for the browser's storage or a project not saved yet. */
  location: string;
}

/** A project read from JSON text, with a message in the user's language if it is not one. */
function parse(text: string): Project {
  try {
    return normalizeProject(JSON.parse(text), tr('variant.prefix'));
  } catch (e) {
    if (e instanceof NotAProjectError || e instanceof SyntaxError) throw new Error(tr('error.notProject'));
    throw e;
  }
}

/** The project file of earlier versions, which saved there by default; the same in every language. */
async function desktopDefault(name = 'Project'): Promise<string> {
  return `${(await tiny()!.app.paths()).documents}/TileHero/${name}.${EXT}`;
}

export async function loadProject(): Promise<Loaded> {
  const t = tiny();
  if (!t) {
    const text = localStorage.getItem(KEY);
    return { project: text ? parse(text) : null, location: '' };
  }
  const stored = (await t.store.get('projectPath').catch(() => null)) as string | null;
  // Earlier versions saved to Project.tilehero, or Progetto.tilehero before the English interface.
  const paths = stored ? [stored] : [await desktopDefault(), await desktopDefault('Progetto')];
  for (const path of paths) {
    const text = await read(path);
    if (text !== null) return { project: parse(text), location: path };
  }
  return { project: null, location: '' };
}

const read = async (path: string) => (await tiny()!.api.call('readText', { path }).catch(() => null)) as string | null;
const draftPath = async () => `${(await tiny()!.app.paths()).data}/Unsaved.${EXT}`;

/** Desktop: the unsaved changes, kept until they are saved or discarded. */
export interface Draft {
  project: Project;
  location: string;
  time: number;
}

export async function saveDraft(project: Project, location: string): Promise<void> {
  if (!tiny()) return;
  const draft: Draft = { project, location, time: Date.now() };
  await tiny()!.api.call('writeText', { path: await draftPath(), text: JSON.stringify(draft) });
}

export async function clearDraft(): Promise<void> {
  if (tiny()) await tiny()!.api.call('remove', { path: await draftPath() }).catch(() => {});
}

/** The unsaved changes left by the last session, if the app was quit without saving them. */
export async function loadDraft(): Promise<Draft | null> {
  if (!tiny()) return null;
  const text = await read(await draftPath());
  if (!text) return null;
  try {
    const d = JSON.parse(text) as Draft;
    return { project: normalizeProject(d.project, tr('variant.prefix')), location: d.location ?? '', time: d.time };
  } catch {
    return null;
  }
}

export async function saveProject(p: Project, location: string): Promise<void> {
  const text = JSON.stringify(p);
  const t = tiny();
  if (!t) localStorage.setItem(KEY, text);
  else await t.api.call('writeText', { path: location, text });
}

/** Saves a copy under a name the user picks; on the desktop the copy becomes the project file. */
export async function saveProjectAs(p: Project, name = tr('file.name')): Promise<string | null> {
  const path = await writeCopy(JSON.stringify(p, null, 1), name, EXT);
  if (path) await tiny()!.store.set('projectPath', path);
  return path;
}

/** Writes a file the user picks (desktop) or downloads it (browser, returns null). */
async function writeCopy(text: string, name: string, ext: string): Promise<string | null> {
  const t = tiny();
  if (!t) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = `${name}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return null;
  }
  const path = await t.dialog.saveFile({ types: [ext] });
  if (!path) return null;
  await t.api.call('writeText', { path, text });
  return path;
}

/** Saves the tiles as a library file, to add them to other projects. */
export async function exportLibrary(tiles: Tile[]): Promise<void> {
  await writeCopy(JSON.stringify(libraryFile(tiles), null, 1), tr('file.library'), LIB);
}

/** The tiles of a library file, or of another project's file, that the user picks. */
export async function importLibrary(): Promise<Tile[] | null> {
  const t = tiny();
  let text: string;
  if (t) {
    const path = await t.dialog.openFile({ types: [LIB, EXT, 'json'] });
    if (!path) return null;
    text = (await t.api.call('readText', { path })) as string;
  } else {
    const file = await pickFile(`.${LIB},.${EXT},.json`);
    if (!file) return null;
    text = await file.text();
  }
  try {
    return readLibrary(JSON.parse(text));
  } catch (e) {
    if (e instanceof NotALibraryError || e instanceof SyntaxError) throw new Error(tr('error.notLibrary'));
    throw e;
  }
}

/** Reads a project the user picks; on the desktop its file becomes the project file. */
export async function importProject(): Promise<Loaded | null> {
  const t = tiny();
  if (!t) {
    const file = await pickFile(`.${EXT},.json`);
    if (!file) return null;
    return { project: parse(await file.text()), location: '' };
  }
  const path = await t.dialog.openFile({ types: [EXT, 'json'] });
  return path ? openPath(path) : null;
}

/** Desktop: reads the project in a file, which becomes the project file. */
export async function openPath(path: string): Promise<Loaded> {
  const t = tiny()!;
  const project = parse((await t.api.call('readText', { path })) as string);
  await t.store.set('projectPath', path);
  return { project, location: path };
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
