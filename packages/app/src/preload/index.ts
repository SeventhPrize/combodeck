import { contextBridge } from 'electron';

/** The only bridge between the sandboxed renderer and Node/Electron. Keep it small and typed. */
const api = {
  versions: {
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node,
  },
  platform: process.platform,
};

export type ComboDeckBridge = typeof api;

contextBridge.exposeInMainWorld('combodeck', api);
