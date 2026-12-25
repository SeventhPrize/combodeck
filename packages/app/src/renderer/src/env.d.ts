import type { ComboDeckBridge } from '../../preload/index.ts';

declare global {
  interface Window {
    combodeck: ComboDeckBridge;
    /** On the print page: laser-cut files of its slides (decision 0028). */
    __combodeckCut?: (req: import('./text/cutFiles.ts').CutRequest) => Promise<import('./text/cutFiles.ts').CutFile[]>;
  }
}

export {};
