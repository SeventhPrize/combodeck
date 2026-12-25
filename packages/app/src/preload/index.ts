import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

export interface LiveFileUpdateMessage {
  id: string;
  path: string;
  mime: string;
  bytes: Uint8Array;
  hash: string;
  mtimeMs: number;
  text: Record<string, string>;
}
export interface LiveFileStatusMessage {
  id: string;
  path: string;
  state: 'missing' | 'unreadable' | 'unsupported';
}

export interface PictureUpdateMessage {
  id: string;
  url: string;
  hash: string;
  path: string;
  mtimeMs: number;
  size: { width: number; height: number } | null;
}
export interface PictureOpened {
  snapshotUrl: string | null;
  liveUrl: string | null;
  absPath: string | null;
}
export interface PictureInfo {
  size: { width: number; height: number } | null;
  /** Relative to the deck folder when possible, else absolute. */
  path: string;
}

export type BundleFileList = [path: string, text: string][];
export interface OpenedBundle {
  dir: string;
  files: BundleFileList;
}
export interface ExternalBundleChange extends OpenedBundle {
  changed: string[];
}

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, value: T) => cb(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.off(channel, listener);
}

/** The only bridge between the sandboxed renderer and Node/Electron. Keep it small and typed. */
const api = {
  versions: {
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node,
  },
  platform: process.platform,
  deck: {
    /** Deck to open at startup (`COMBODECK_DECK` or a `*.combodeck` argument), or null. */
    initialPath: (): Promise<string | null> => ipcRenderer.invoke('deck:initialPath'),
    chooseOpen: (): Promise<string | null> => ipcRenderer.invoke('deck:chooseOpen'),
    chooseSaveAs: (suggestedName: string): Promise<string | null> =>
      ipcRenderer.invoke('deck:chooseSaveAs', suggestedName),
    open: (dir: string): Promise<OpenedBundle> => ipcRenderer.invoke('deck:open', dir),
    /** Save As; `fromDir` is the deck's previous folder, whose pictures come along. */
    create: (dir: string, files: BundleFileList, fromDir?: string): Promise<OpenedBundle> =>
      ipcRenderer.invoke('deck:create', dir, files, fromDir),
    write: (dir: string, write: BundleFileList, remove: string[]): Promise<void> =>
      ipcRenderer.invoke('deck:write', dir, write, remove),
    close: (): Promise<void> => ipcRenderer.invoke('deck:close'),
    /** Export to PDF; asks for a file unless `path` is given. Resolves to the path or null. */
    exportPdf: (deckJson: string, suggestedName: string, path?: string, liveIds?: string[]): Promise<string | null> =>
      ipcRenderer.invoke('deck:exportPdf', deckJson, suggestedName, path, liveIds),
    exportPng: (deckJson: string, name: string, dpi: number, dir?: string, liveIds?: string[]): Promise<string[] | null> =>
      ipcRenderer.invoke('deck:exportPng', deckJson, name, dpi, dir, liveIds),
    onExternal: (cb: (change: ExternalBundleChange) => void) => subscribe('deck:external', cb),
    onWatchError: (cb: (message: string) => void) => subscribe('deck:watchError', cb),
  },
  window: {
    setFullScreen: (on: boolean): Promise<void> => ipcRenderer.invoke('window:setFullScreen', on),
  },
  /** Used by the hidden print page during export. */
  print: {
    deck: (): Promise<{ deck: string; live: Record<string, string> } | null> => ipcRenderer.invoke('print:deck'),
    ready: (): void => ipcRenderer.send('print:ready'),
  },
  /** Pictures (SCOPE §6.9); images load from `combodeck://` URLs. */
  picture: {
    /** Show a live picture: its snapshot URL, and follow the file unless frozen. */
    open: (id: string, path: string, follow: boolean): Promise<PictureOpened> => ipcRenderer.invoke('picture:open', id, path, follow),
    close: (id: string): Promise<void> => ipcRenderer.invoke('picture:close', id),
    refresh: (id: string): Promise<void> => ipcRenderer.invoke('picture:refresh', id),
    choose: (title: string): Promise<string | null> => ipcRenderer.invoke('picture:choose', title),
    inspect: (absPath: string): Promise<PictureInfo> => ipcRenderer.invoke('picture:inspect', absPath),
    import: (absPath: string): Promise<string> => ipcRenderer.invoke('picture:import', absPath),
    snapshotToAsset: (id: string): Promise<string> => ipcRenderer.invoke('picture:snapshotToAsset', id),
    rebase: (fromDir: string, toDir: string, path: string): Promise<string> => ipcRenderer.invoke('picture:rebase', fromDir, toDir, path),
    onUpdate: (cb: (u: PictureUpdateMessage) => void) => subscribe('picture:update', cb),
    onStatus: (cb: (s: LiveFileStatusMessage) => void) => subscribe('picture:status', cb),
  },
  live: {
    watch: (id: string, path: string): Promise<void> => ipcRenderer.invoke('live:watch', id, path),
    unwatch: (id: string): Promise<void> => ipcRenderer.invoke('live:unwatch', id),
    refresh: (id: string): Promise<void> => ipcRenderer.invoke('live:refresh', id),
    onUpdate: (cb: (u: LiveFileUpdateMessage) => void) => subscribe('live:update', cb),
    onStatus: (cb: (s: LiveFileStatusMessage) => void) => subscribe('live:status', cb),
  },
};

export type ComboDeckBridge = typeof api;

contextBridge.exposeInMainWorld('combodeck', api);
