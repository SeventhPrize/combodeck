import type { ComboDeckBridge } from '../../preload/index.ts';

declare global {
  interface Window {
    combodeck: ComboDeckBridge;
    /** The deck asked for by the entry script, before the app's script loaded (v1 review). */
    __combodeckOpening?: Promise<{ dir: string; opened: Promise<import('../../preload/index.ts').OpenedBundle | null> } | null>;
    /** On the print page: laser-cut files of its slides (decision 0028). */
    __combodeckCut?: (req: import('./text/cutFiles.ts').CutRequest) => Promise<import('./text/cutFiles.ts').CutFile[]>;
  }
}

export {};
