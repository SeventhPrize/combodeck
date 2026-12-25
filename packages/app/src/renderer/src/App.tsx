import { useCallback, useEffect, type ReactElement } from 'react';
import { debugHandle, handleKeyDown } from './editor/appCommands.ts';
import { startup, useEditor } from './editor/store.ts';
import { Canvas } from './ui/Canvas.tsx';
import { Dialog } from './ui/Dialog.tsx';
import { PropertiesPanel } from './ui/PropertiesPanel.tsx';
import { Ribbon } from './ui/Ribbon.tsx';
import { SlideSizeDialog } from './ui/SlideSizeDialog.tsx';
import { MacrosDialog } from './ui/MacrosDialog.tsx';
import { Presenter } from './ui/Presenter.tsx';
import { MathContext, PictureContext, type PictureSource } from '@combodeck/render';
import type { ImageObject } from '@combodeck/core';
import { canvasSource, syncPictures, usePictures } from './picture/pictures.ts';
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
  const deck = useEditor((s) => s.deck);
  const dir = useEditor((s) => s.dir);
  const pictures = usePictures();
  const pictureSource = useCallback((o: ImageObject): PictureSource => canvasSource(o, pictures), [pictures]);
  useEffect(() => syncPictures(deck, dir), [deck, dir]);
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
    <PictureContext value={pictureSource}>
    <div className="app">
      <Ribbon />
      <SlideSorter />
      <Canvas />
      <PropertiesPanel />
      <StatusBar />
      <SlideSizeDialog />
      <MacrosDialog />
      <Presenter />
      <Dialog />
    </div>
    </PictureContext>
    </MathContext>
  );
}
