// TinyJS backend: reads and writes the project file. Runs in txiki.js, not Node.

declare const tjs: any;

type P = Record<string, any>;

async function ensureParent(file: string) {
  const parent = file.slice(0, file.lastIndexOf('/'));
  if (parent) await tjs.makeDir(parent, { recursive: true });
}

export const api = {
  remove: async ({ path }: P) => tjs.remove(path),
  // tjs.readFile always returns bytes.
  readText: async ({ path }: P) => new TextDecoder().decode(await tjs.readFile(path)),
  // Written to a temporary file first, so a failed write never leaves half a project.
  writeText: async ({ path, text }: P) => {
    await ensureParent(path);
    const tmp = `${path}.tmp`;
    await tjs.writeFile(tmp, text);
    await tjs.rename(tmp, path).catch(async () => {
      // Windows does not replace an existing file on rename.
      await tjs.remove(path).catch(() => {});
      await tjs.rename(tmp, path);
    });
  },
};
