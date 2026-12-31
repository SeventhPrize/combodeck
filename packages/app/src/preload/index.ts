import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { LoadedProject, LoadedTheme } from '@combodeck/core/node';
import type { LatexRenderReply, LatexRenderRequest, MathRenderReply, MathRenderRequest } from '../main/latex.ts';
import type { ApiReply, ApiRequest } from '../main/api.ts';
import type { ImageOptions } from '../main/exportPdf.ts';
import type { StartOptions, StartResult } from '../main/ai.ts';
import type { FileVersion, HistoryEntry, HistoryFile, HistoryHow } from '../main/history.ts';
import type { TrustState } from '../main/trust.ts';

export type { FileVersion, HistoryEntry, HistoryFile, StartOptions as AiStartOptions };

/** Export Images: which slides (ids in the deck sent), what part of each, the format and file names. */
export type ImageExportOptions = ImageOptions & { slides?: string[]; names?: string[] };

export type { ApiReply, ApiRequest };
export type { TrustState };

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
  message?: string;
}

export interface PictureUpdateMessage {
  id: string;
  url: string;
  hash: string;
  path: string;
  mtimeMs: number;
  size: { width: number; height: number } | null;
}
export interface TableTextMessage {
  id: string;
  path: string;
  text: string;
  hash: string;
  mtimeMs: number;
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
  /** The bundle folder the app edits: the deck itself, or the working copy of a `.cdh`. */
  dir: string;
  files: BundleFileList;
  /** The `.cdh` file, when the deck is one (decision 0044). */
  file?: string | null;
  /** Where paths that leave the deck are resolved from: `dir`, or the `.cdh` as a folder beside itself. */
  home?: string;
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
    /** File ▾ › Open Recent: the decks last opened or saved that are still on disk, newest first. */
    recent: (): Promise<string[]> => ipcRenderer.invoke('deck:recent'),
    /** Save As: a `.cdh` file (default) or a bundle folder. */
    chooseSaveAs: (suggestedName: string, kind: 'file' | 'folder' = 'file'): Promise<string | null> =>
      ipcRenderer.invoke('deck:chooseSaveAs', suggestedName, kind),
    /** Null when the user chose not to open it (it is open in another window). */
    open: (dir: string): Promise<OpenedBundle | null> => ipcRenderer.invoke('deck:open', dir),
    /** Save As to a `.cdh` file or a folder; `fromDir` is the deck's previous folder, whose pictures come along. */
    create: (dir: string, files: BundleFileList, fromDir?: string): Promise<OpenedBundle | null> =>
      ipcRenderer.invoke('deck:create', dir, files, fromDir),
    write: (dir: string, write: BundleFileList, remove: string[]): Promise<void> =>
      ipcRenderer.invoke('deck:write', dir, write, remove),
    close: (): Promise<void> => ipcRenderer.invoke('deck:close'),
    /** Open the deck's folder in the file manager; false when there is none. */
    showFolder: (): Promise<boolean> => ipcRenderer.invoke('deck:showFolder'),
    /** Show a file of the deck (relative to the deck folder, or absolute) selected in the file manager. */
    showFile: (path: string): Promise<boolean> => ipcRenderer.invoke('deck:showFile', path),
    /** Save the open deck as one `.cdh` file (decision 0036). Resolves to the path or null. */
    exportPortable: (suggestedName: string): Promise<string | null> => ipcRenderer.invoke('deck:exportPortable', suggestedName),
    /** Export to PDF; asks for a file unless `path` is given. Resolves to the path or null. */
    exportPdf: (deckJson: string, suggestedName: string, path?: string, liveIds?: string[], themeJson?: string, slides?: string[], notes?: boolean, sheet?: string): Promise<string | null> =>
      ipcRenderer.invoke('deck:exportPdf', deckJson, suggestedName, path, liveIds, themeJson, slides, notes, sheet),
    /** Images of slides or of parts of them (decision 0034); see `ImageExportOptions`. */
    exportPng: (deckJson: string, name: string, dpi: number, dir?: string, liveIds?: string[], themeJson?: string, image?: ImageExportOptions): Promise<string[] | null> =>
      ipcRenderer.invoke('deck:exportPng', deckJson, name, dpi, dir, liveIds, themeJson, image),
    /**
     * Laser-cut files (decision 0028) of `slides`: one slide asks for a file, several for a folder,
     * unless `target` is given. Resolves to the files and what each left out, or null.
     */
    exportCut: (deckJson: string, name: string, options: { format: 'svg' | 'dxf'; hairline: boolean; fills: boolean }, slides: string[], target?: string, liveIds?: string[], themeJson?: string): Promise<{ files: string[]; skipped: string[] } | null> =>
      ipcRenderer.invoke('deck:exportCut', deckJson, name, options, slides, target, liveIds, themeJson),
    onExternal: (cb: (change: ExternalBundleChange) => void) => subscribe('deck:external', cb),
    onWatchError: (cb: (message: string) => void) => subscribe('deck:watchError', cb),
  },
  /** Help ▾ (decision 0054). */
  help: {
    /** A practice copy of a guide's example slides, in a new window. */
    openExample: (id: string): Promise<void> => ipcRenderer.invoke('help:openExample', id),
    /** A guide's page, in the guide window. */
    openGuide: (id: string): Promise<void> => ipcRenderer.invoke('help:openGuide', id),
    /** The practice copy this window was opened for (a `.cdh` in a temporary folder), or null. */
    practiceFile: (): Promise<string | null> => ipcRenderer.invoke('help:practiceFile'),
  },
  window: {
    /** A new window: an untitled deck, or the deck at `deck` (a folder or a .cdh file). */
    newWindow: (deck?: string): Promise<void> => ipcRenderer.invoke('app:newWindow', deck),
    setFullScreen: (on: boolean): Promise<void> => ipcRenderer.invoke('window:setFullScreen', on),
    /** Whether a second screen can take the audience window of presenter view (M26). */
    audienceScreen: (): Promise<boolean> => ipcRenderer.invoke('window:audienceScreen'),
    /**
     * Tell main whether there are unsaved changes (it asks before closing), and why: a deck never
     * saved, changes waiting with AutoSave off, or a failed save. `title` names the deck in the question.
     */
    setDirty: (dirty: boolean, info?: { reason?: 'untitled' | 'modified' | 'failed'; title?: string }): Promise<void> =>
      ipcRenderer.invoke('window:setDirty', dirty, info),
    /** Close the window as the title bar does: unsaved work asks first. */
    requestClose: (): Promise<void> => ipcRenderer.invoke('window:requestClose'),
    /** Close the window without asking (after saving). */
    close: (): Promise<void> => ipcRenderer.invoke('window:close'),
    /** Main asks to save, then close (the user chose Save when closing). */
    onSaveAndClose: (cb: () => void) => subscribe('app:saveAndClose', cb),
    /** Main asks to save under a new name or place, then close (the user chose Save As when closing). */
    onSaveAsAndClose: (cb: () => void) => subscribe('app:saveAsAndClose', cb),
  },
  /** The clipboard: copied objects, text, HTML, and pictures or outlines of slide objects (decisions 0041, 0046). */
  clipboard: {
    readText: (): Promise<string> => ipcRenderer.invoke('clipboard:readText'),
    writeText: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:writeText', text),
    /** Copied ComboDeck objects as JSON text, or '' when the clipboard holds none. */
    readObjects: (): Promise<string> => ipcRenderer.invoke('clipboard:readObjects'),
    /**
     * One write of the objects (ComboDeck's own clipboard type), and for other apps plain text,
     * HTML, and a lone picture's image.
     */
    write: (data: {
      objects?: string;
      text?: string;
      html?: string;
      picture?: { id: string; src?: string; live?: string; crop?: { left: number; top: number; right: number; bottom: number } };
    }): Promise<void> => ipcRenderer.invoke('clipboard:write', data),
    /** A PNG of the first of `image.slides`, cropped by `image.crops`. */
    copyPicture: (deckJson: string, dpi: number, liveIds: string[], themeJson: string, image: ImageExportOptions): Promise<void> =>
      ipcRenderer.invoke('clipboard:copyPicture', deckJson, dpi, liveIds, themeJson, image),
    /** The outlines of the first of `slides` as SVG text, and the objects it left out. */
    cutSvg: (deckJson: string, slides: string[], liveIds: string[], themeJson: string): Promise<{ slide: string; text: string; skipped: string[] } | null> =>
      ipcRenderer.invoke('clipboard:cutSvg', deckJson, slides, liveIds, themeJson),
    hasImage: (): Promise<boolean> => ipcRenderer.invoke('clipboard:hasImage'),
  },
  /** The deck's theme file (decision 0011). */
  theme: {
    load: (dir: string | null, path: string | null): Promise<LoadedTheme> => ipcRenderer.invoke('theme:load', dir, path),
    write: (absPath: string, text: string): Promise<void> => ipcRenderer.invoke('theme:write', absPath, text),
    chooseOpen: (): Promise<string | null> => ipcRenderer.invoke('theme:chooseOpen'),
    chooseSave: (title: string, defaultPath: string, extension: 'json' | 'mplstyle'): Promise<string | null> =>
      ipcRenderer.invoke('theme:chooseSave', title, defaultPath, extension),
    deckPath: (dir: string | null, absPath: string): Promise<string> => ipcRenderer.invoke('theme:deckPath', dir, absPath),
    absPath: (dir: string | null, path: string): Promise<string> => ipcRenderer.invoke('theme:absPath', dir, path),
    onUpdate: (cb: (loaded: LoadedTheme) => void) => subscribe('theme:update', cb),
  },
  /** LaTeX boxes (decision 0014): compile (or reuse the snapshot) and get the render's URL and size. */
  latex: {
    render: (req: LatexRenderRequest): Promise<LatexRenderReply> => ipcRenderer.invoke('latex:render', req),
    /** One equation with full LaTeX (the per-equation fallback). */
    renderMath: (req: MathRenderRequest): Promise<MathRenderReply> => ipcRenderer.invoke('latex:renderMath', req),
  },
  /** The project TeX environment (decision 0014). */
  project: {
    load: (dir: string | null, path: string | null): Promise<LoadedProject> => ipcRenderer.invoke('project:load', dir, path),
    onUpdate: (cb: (loaded: LoadedProject) => void) => subscribe('project:update', cb),
    /** Keep the cited bibliography entries in the bundle. */
    saveReferences: (dir: string, keys: string[]): Promise<void> => ipcRenderer.invoke('project:saveReferences', dir, keys),
  },
  /**
   * The file path of a file dropped on the window (drag and drop). The user chose it, so the deck
   * may read it (decision 0051).
   */
  pathForFile: (file: File): string => {
    const path = webUtils.getPathForFile(file);
    if (path) ipcRenderer.sendSync('trust:dropped', path);
    return path;
  },
  /** Trusted Folders (decision 0051): where a deck may read files outside itself. */
  trust: {
    state: (): Promise<TrustState> => ipcRenderer.invoke('trust:state'),
    /** Trust the folder ComboDeck suggests for the files it did not read. */
    trustSuggested: (shown: string): Promise<TrustState> => ipcRenderer.invoke('trust:trustSuggested', shown),
    /** Choose a folder to trust in a dialog. */
    choose: (): Promise<TrustState> => ipcRenderer.invoke('trust:choose'),
    /** Stop trusting a folder or a file. */
    remove: (path: string): Promise<TrustState> => ipcRenderer.invoke('trust:remove', path),
    /** Files the open deck asked for that were not read. */
    onBlocked: (cb: (s: TrustState) => void) => subscribe('trust:blocked', cb),
    /** The list changed: read live sources, the theme and the project again. */
    onChanged: (cb: () => void) => subscribe('trust:changed', cb),
  },
  /** Used by the hidden print page during export. */
  print: {
    deck: (): Promise<{ deck: string; live: Record<string, string>; theme?: string; slides?: string[]; citations?: string; notes?: boolean; sheet?: string; transparent?: boolean } | null> => ipcRenderer.invoke('print:deck'),
    ready: (): void => ipcRenderer.send('print:ready'),
  },
  /** Pictures (SCOPE §6.9); images load from `combodeck://` URLs. */
  picture: {
    /** Show a live picture: its snapshot URL, and follow the file unless frozen. */
    open: (id: string, path: string, follow: boolean, page?: number): Promise<PictureOpened> => ipcRenderer.invoke('picture:open', id, path, follow, page),
    close: (id: string): Promise<void> => ipcRenderer.invoke('picture:close', id),
    refresh: (id: string): Promise<void> => ipcRenderer.invoke('picture:refresh', id),
    choose: (title: string, video = false): Promise<string | null> => ipcRenderer.invoke('picture:choose', title, video),
    inspect: (absPath: string): Promise<PictureInfo> => ipcRenderer.invoke('picture:inspect', absPath),
    import: (absPath: string): Promise<string> => ipcRenderer.invoke('picture:import', absPath),
    /** Store the clipboard's image in the bundle: its path and size, or null without one. */
    importClipboard: (): Promise<{ src: string; size: { width: number; height: number } | null } | null> =>
      ipcRenderer.invoke('picture:importClipboard'),
    snapshotToAsset: (id: string): Promise<string> => ipcRenderer.invoke('picture:snapshotToAsset', id),
    /** Download a web image dropped on a slide (http/https only). */
    fetch: (url: string): Promise<{ bytes: Uint8Array; mime: string }> => ipcRenderer.invoke('picture:fetch', url),
    /** Store PNG, JPEG, SVG or GIF bytes in the bundle's assets folder: their path and size. */
    importBytes: (name: string, bytes: Uint8Array): Promise<{ src: string; size: { width: number; height: number } | null }> =>
      ipcRenderer.invoke('picture:importBytes', name, bytes),
    rebase: (fromDir: string, toDir: string, path: string): Promise<string> => ipcRenderer.invoke('picture:rebase', fromDir, toDir, path),
    onUpdate: (cb: (u: PictureUpdateMessage) => void) => subscribe('picture:update', cb),
    onStatus: (cb: (s: LiveFileStatusMessage) => void) => subscribe('picture:status', cb),
  },
  table: {
    /** Follow a live table's file unless frozen; its text arrives through `onUpdate`. */
    open: (id: string, path: string, follow: boolean): Promise<{ absPath: string | null }> => ipcRenderer.invoke('table:open', id, path, follow),
    close: (id: string): Promise<void> => ipcRenderer.invoke('table:close', id),
    refresh: (id: string): Promise<void> => ipcRenderer.invoke('table:refresh', id),
    choose: (): Promise<string | null> => ipcRenderer.invoke('table:choose'),
    read: (absPath: string): Promise<{ text: string; path: string; mtimeMs: number }> => ipcRenderer.invoke('table:read', absPath),
    onUpdate: (cb: (u: TableTextMessage) => void) => subscribe('table:update', cb),
    onStatus: (cb: (s: LiveFileStatusMessage) => void) => subscribe('table:status', cb),
  },
  live: {
    watch: (id: string, path: string): Promise<void> => ipcRenderer.invoke('live:watch', id, path),
    unwatch: (id: string): Promise<void> => ipcRenderer.invoke('live:unwatch', id),
    refresh: (id: string): Promise<void> => ipcRenderer.invoke('live:refresh', id),
    onUpdate: (cb: (u: LiveFileUpdateMessage) => void) => subscribe('live:update', cb),
    onStatus: (cb: (s: LiveFileStatusMessage) => void) => subscribe('live:status', cb),
  },
  /** AI features (decision 0050): the switch, and the AI assistant's terminal session. */
  ai: {
    /** Turn AI features on or off for the open deck: the local API follows. */
    setEnabled: (on: boolean): Promise<void> => ipcRenderer.invoke('ai:setEnabled', on),
    /** The folder the assistant works in (the one holding the deck), or null. */
    folder: (): Promise<string | null> => ipcRenderer.invoke('ai:folder'),
    start: (options: StartOptions): Promise<StartResult> => ipcRenderer.invoke('ai:start', options),
    write: (data: string): Promise<void> => ipcRenderer.invoke('ai:write', data),
    resize: (cols: number, rows: number): Promise<void> => ipcRenderer.invoke('ai:resize', cols, rows),
    stop: (): Promise<void> => ipcRenderer.invoke('ai:stop'),
    running: (): Promise<boolean> => ipcRenderer.invoke('ai:running'),
    /** Resolves once the terminal has been quiet for `quietMs` (at most `maxMs`). */
    waitQuiet: (quietMs: number, maxMs: number): Promise<void> => ipcRenderer.invoke('ai:waitQuiet', quietMs, maxMs),
    onData: (cb: (data: string) => void) => subscribe('ai:data', cb),
    onExit: (cb: (code: number) => void) => subscribe('ai:exit', cb),
  },
  /** File snapshots and the History store (decision 0050 §8). */
  history: {
    snapshot: (): Promise<string> => ipcRenderer.invoke('history:snapshot'),
    changedSince: (id: string): Promise<HistoryFile[]> => ipcRenderer.invoke('history:changedSince', id),
    restore: (files: HistoryFile[]): Promise<string[]> => ipcRenderer.invoke('history:restore', files),
    archive: (change: unknown, how: HistoryHow): Promise<void> => ipcRenderer.invoke('history:archive', change, how),
    collect: (keep: string[]): Promise<void> => ipcRenderer.invoke('history:collect', keep),
    list: (): Promise<{ entries: HistoryEntry[]; bytes: number; cap: number; folder: string }> => ipcRenderer.invoke('history:list'),
    clear: (): Promise<void> => ipcRenderer.invoke('history:clear'),
    /** A file's stored version (`hash`), none (`null`), or as it is now (`undefined`). */
    read: (path: string, hash?: string | null): Promise<FileVersion> => ipcRenderer.invoke('history:read', path, hash),
    openFile: (path: string): Promise<boolean> => ipcRenderer.invoke('history:openFile', path),
  },
  /** The local API (decision 0017): main forwards each HTTP request; the editor answers it. */
  api: {
    onRequest: (cb: (req: ApiRequest) => void) => subscribe('api:request', cb),
    reply: (id: number, reply: ApiReply): Promise<void> => ipcRenderer.invoke('api:reply', id, reply),
  },
};

export type ComboDeckBridge = typeof api;

contextBridge.exposeInMainWorld('combodeck', api);
