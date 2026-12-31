/**
 * The deck's project TeX environment (decision 0014): load `project.toml`, its preamble and
 * bibliography, and follow those files so a macro added to the paper shows in the slides at once.
 */
import { loadProject, saveCitedReferences, type LoadedProject } from '@combodeck/core/node';
import { ipcMain, type WebContents } from 'electron';
import { watch, type FSWatcher } from 'chokidar';

let watcher: FSWatcher | undefined;
let watchedKey = '';
/** The latest load, for the LaTeX compiler (main side). */
let current: LoadedProject | undefined;

export function currentProject(): LoadedProject | undefined {
  return current;
}

/** For headless export: the project of the deck being exported. */
export function setCurrentProject(loaded: LoadedProject): void {
  current = loaded;
}

function follow(owner: WebContents, dir: string | null, path: string | null, files: string[]): void {
  const key = `${dir ?? ''}\n${path ?? ''}\n${files.join('\n')}`;
  if (key === watchedKey) return;
  watchedKey = key;
  void watcher?.close();
  watcher = undefined;
  if (!files.length) return;
  watcher = watch(files, { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 } });
  const reload = () => {
    void loadProject(dir, { project: path ?? undefined }).then((loaded) => {
      current = loaded;
      if (!owner.isDestroyed()) owner.send('project:update', loaded);
      // The project may now name other files.
      follow(owner, dir, path, loaded.files);
    });
  };
  watcher.on('add', reload).on('change', reload).on('unlink', reload);
}

export function registerProjectIpc(): void {
  /** Load the deck's project environment and follow its files. */
  ipcMain.handle('project:load', async (e, dir: string | null, path: string | null) => {
    const loaded = await loadProject(dir, { project: path ?? undefined });
    current = loaded;
    follow(e.sender, dir, path, loaded.files);
    return loaded;
  });
  /** Keep the cited entries in the bundle's `snapshots/project.json`. */
  ipcMain.handle('project:saveReferences', async (_e, dir: string, keys: string[]) => {
    if (current) await saveCitedReferences(dir, current, keys);
  });
}

/** What the print page needs to show citations. */
export function currentCitations(): { references: LoadedProject['references']; citeStyle: string } | undefined {
  return current ? { references: current.references, citeStyle: current.citeStyle } : undefined;
}
