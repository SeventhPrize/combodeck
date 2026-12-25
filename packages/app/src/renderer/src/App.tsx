import { useEffect, type ReactElement } from 'react';
import { debugHandle, handleKeyDown } from './editor/appCommands.ts';
import { startup, useEditor } from './editor/store.ts';
import { Canvas } from './ui/Canvas.tsx';
import { Dialog } from './ui/Dialog.tsx';
import { PropertiesPanel } from './ui/PropertiesPanel.tsx';
import { Ribbon } from './ui/Ribbon.tsx';
import { SlideSizeDialog } from './ui/SlideSizeDialog.tsx';
import { MacrosDialog } from './ui/MacrosDialog.tsx';
import { MathContext } from '@combodeck/render';
import { MathSvg } from './text/MathSvg.tsx';
import { setMacros } from './text/mathjax.ts';
import { SlideSorter } from './ui/SlideSorter.tsx';
import { StatusBar } from './ui/StatusBar.tsx';

declare global {
  interface Window {
    /** Internal handle for end-to-end tests and debugging. Not an API. */
    __combodeckDebug?: ReturnType<typeof debugHandle>;
  }
}

export function App(): ReactElement {
  const title = useEditor((s) => s.deck.title);
  const macros = useEditor((s) => s.deck.macros);
  setMacros(macros); // before children render their math

  useEffect(() => {
    document.title = `${title} — ComboDeck`;
  }, [title]);

  useEffect(() => {
    window.__combodeckDebug = debugHandle();
    void startup();
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <MathContext value={MathSvg}>
    <div className="app">
      <Ribbon />
      <SlideSorter />
      <Canvas />
      <PropertiesPanel />
      <StatusBar />
      <SlideSizeDialog />
      <MacrosDialog />
      <Dialog />
    </div>
    </MathContext>
  );
}
