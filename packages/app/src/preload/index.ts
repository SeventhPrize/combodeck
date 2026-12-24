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

/** The only bridge between the sandboxed renderer and Node/Electron. Keep it small and typed. */
const api = {
  versions: {
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node,
  },
  platform: process.platform,
  live: {
    watch: (id: string, path: string): Promise<void> => ipcRenderer.invoke('live:watch', id, path),
    unwatch: (id: string): Promise<void> => ipcRenderer.invoke('live:unwatch', id),
    refresh: (id: string): Promise<void> => ipcRenderer.invoke('live:refresh', id),
    onUpdate: (cb: (u: LiveFileUpdateMessage) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, u: LiveFileUpdateMessage) => cb(u);
      ipcRenderer.on('live:update', listener);
      return () => ipcRenderer.off('live:update', listener);
    },
    onStatus: (cb: (s: LiveFileStatusMessage) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, s: LiveFileStatusMessage) => cb(s);
      ipcRenderer.on('live:status', listener);
      return () => ipcRenderer.off('live:status', listener);
    },
  },
};

export type ComboDeckBridge = typeof api;

contextBridge.exposeInMainWorld('combodeck', api);
