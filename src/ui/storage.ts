// Where the project is kept. In the browser: localStorage, plus export/import of a
// .tilehero file. In the desktop app (TinyJS): a file on disk, ~/Documents/TileHero by
// default, read and written through the backend (tiny/backend/main.ts).

import { NotAProjectError, normalizeProject, type Project } from '../core/model';
import { t as tr } from './i18n.svelte';

interface Tiny {
  api: { call(method: string, params?: object): Promise<unknown> };
  store: { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> };
  app: { paths(): Promise<{ documents: string }> };
  dialog: {
    saveFile(o?: { types?: string[] }): Promise<string | null>;
    openFile(o?: { types?: string[] }): Promise<string | null>;
  };
}

export const tiny = (): Tiny | undefined => (window as unknown as { tiny?: Tiny }).tiny;
export const isDesktop = () => !!tiny();

const KEY = 'tilehero.project';
const EXT = 'tilehero';

export interface Loaded {
  project: Project | null;
  /** File the project is kept in (desktop), or '' for the browser's storage. */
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

/** The project file used until another is opened or saved; the same in every language. */
async function desktopDefault(name = 'Project'): Promise<string> {
  return `${(await tiny()!.app.paths()).documents}/TileHero/${name}.${EXT}`;
}

export async function loadProject(): Promise<Loaded> {
  const t = tiny();
  if (!t) {
    const text = localStorage.getItem(KEY);
    return { project: text ? parse(text) : null, location: '' };
  }
  const read = async (path: string) => (await t.api.call('readText', { path }).catch(() => null)) as string | null;
  const stored = (await t.store.get('projectPath').catch(() => null)) as string | null;
  let path = stored ?? (await desktopDefault());
  let text = await read(path);
  // Versions before the English interface kept the default project as Progetto.tilehero.
  if (text === null && !stored) {
    const old = await desktopDefault('Progetto');
    text = await read(old);
    if (text !== null) path = old;
  }
  return { project: text ? parse(text) : null, location: path };
}

export async function saveProject(p: Project, location: string): Promise<void> {
  const text = JSON.stringify(p);
  const t = tiny();
  if (!t) localStorage.setItem(KEY, text);
  else await t.api.call('writeText', { path: location, text });
}

/** Saves a copy under a name the user picks; on the desktop the copy becomes the project file. */
export async function exportProject(p: Project, name = tr('file.name')): Promise<string | null> {
  const text = JSON.stringify(p, null, 1);
  const t = tiny();
  if (!t) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = `${name}.${EXT}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return null;
  }
  const path = await t.dialog.saveFile({ types: [EXT] });
  if (!path) return null;
  await t.api.call('writeText', { path, text });
  await t.store.set('projectPath', path);
  return path;
}

/** Reads a project the user picks; on the desktop its file becomes the project file. */
export async function importProject(): Promise<Loaded | null> {
  const t = tiny();
  if (!t) {
    const file = await pickFile();
    if (!file) return null;
    return { project: parse(await file.text()), location: '' };
  }
  const path = await t.dialog.openFile({ types: [EXT, 'json'] });
  if (!path) return null;
  const project = parse((await t.api.call('readText', { path })) as string);
  await t.store.set('projectPath', path);
  return { project, location: path };
}

function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `.${EXT},.json`;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
