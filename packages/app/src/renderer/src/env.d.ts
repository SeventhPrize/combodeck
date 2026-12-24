import type { ComboDeckBridge } from '../../preload/index.ts';

declare global {
  interface Window {
    combodeck: ComboDeckBridge;
  }
}

export {};
