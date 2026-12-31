import { useCallback, useEffect, useMemo, type ReactElement } from 'react';
import { debugHandle, handleKeyDown } from './editor/appCommands.ts';
import { startup, useEditor } from './editor/store.ts';
import { listenForApi } from './editor/agentApi.ts';
import { Canvas } from './ui/Canvas.tsx';
import { NotesPane } from './ui/NotesPane.tsx';
import { Dialog } from './ui/Dialog.tsx';
import { PropertiesPanel } from './ui/PropertiesPanel.tsx';
import { Ribbon } from './ui/Ribbon.tsx';
import { ErrorBoundary } from './ui/ErrorBoundary.tsx';
import { SlideSizeDialog } from './ui/SlideSizeDialog.tsx';
import { FooterDialog } from './ui/FooterDialog.tsx';
import { MacrosDialog } from './ui/MacrosDialog.tsx';
import { RepeatDialog } from './ui/RepeatDialog.tsx';
import { CommandPalette, ShortcutsDialog } from './ui/ShortcutsDialog.tsx';
import { AboutDialog } from './ui/AboutDialog.tsx';
import { RecolorDialog } from './ui/RecolorDialog.tsx';
import { CutDialog } from './ui/CutDialog.tsx';
import { ExportDialogs } from './ui/ExportDialogs.tsx';
import { FindDialog } from './ui/FindDialog.tsx';
import { SheetDialog } from './ui/SheetDialog.tsx';
import { ValueDialog } from './ui/ValueDialog.tsx';
import { ThemeDialog } from './ui/ThemeDialog.tsx';
import { LayoutDialog } from './ui/LayoutDialog.tsx';
import { ReviewDialogs } from './ui/ReviewDialogs.tsx';
import { listenForTrust, TrustedFoldersDialog, useTrust } from './ui/TrustedFolders.tsx';
import { listenForAssistant } from './editor/ai.ts';
import { loadPractice } from './editor/help.ts';
import { listenForTerminal } from './ui/TerminalPanel.tsx';
import { Presenter } from './ui/Presenter.tsx';
import { CitationContext, LatexContext, MathContext, PictureContext, ThemeContext, deckCitationInfo, type PictureSource } from '@combodeck/render';
import { effectiveMacros, type ImageObject, type LatexObject } from '@combodeck/core';
import { canvasSource, syncPictures, usePictures } from './picture/pictures.ts';
import { useFrames } from './picture/media.ts';
import { syncLiveTables } from './table/liveTables.ts';
import { latexSource, syncLatexBoxes, useLatexBoxes } from './latex/latexBoxes.ts';
import { MathSvg } from './text/MathSvg.tsx';
import { setMacros } from './text/mathjax.ts';
import { SlideSorter } from './ui/SlideSorter.tsx';
import { StatusBar } from './ui/StatusBar.tsx';
import { PaneBar, Splitters, usePaneOpen } from './ui/Splitters.tsx';
import { PANE_BAR, useLayout } from './ui/layoutPrefs.ts';
import { hideSplash } from './ui/splash.ts';

declare global {
  interface Window {
    /** Internal handle for end-to-end tests and debugging. Not an API. */
    __combodeckDebug?: ReturnType<typeof debugHandle>;
  }
}

export function App(): ReactElement {
  const title = useEditor((s) => s.deck.title);
  const deckMacros = useEditor((s) => s.deck.macros);
  const projectMacros = useEditor((s) => s.project?.macros);
  const macros = useMemo(() => effectiveMacros(deckMacros, projectMacros), [deckMacros, projectMacros]);
  const deck = useEditor((s) => s.deck);
  const dir = useEditor((s) => s.dir);
  const theme = useEditor((s) => s.theme);
  const sidebarOpen = usePaneOpen('sidebar');
  const panelOpen = usePaneOpen('properties');
  const notesOpen = usePaneOpen('notes');
  const presenting = useEditor((s) => s.presenting !== null);
  const sidebarWidth = useLayout((s) => (sidebarOpen ? s.sidebar : PANE_BAR));
  const panelWidth = useLayout((s) => (panelOpen ? s.properties : PANE_BAR));
  const pictures = usePictures();
  const frames = useFrames();
  const pictureSource = useCallback((o: ImageObject): PictureSource => canvasSource(o, pictures, frames), [pictures, frames]);
  useEffect(() => syncPictures(deck, dir), [deck, dir]);
  useEffect(() => syncLiveTables(deck, dir), [deck, dir]);
  // Files refused belonged to the deck open before (decision 0051).
  useEffect(() => useTrust.setState({ state: null, barClosed: false }), [dir]);
  const project = useEditor((s) => s.project);
  useEffect(() => syncLatexBoxes(deck, project), [deck, project]);
  const latexBoxes = useLatexBoxes();
  const latexResolve = useCallback((o: LatexObject): PictureSource => latexSource(o, latexBoxes[o.id]), [latexBoxes]);
  setMacros(macros); // before children render their math
  const citations = useMemo(() => deckCitationInfo(deck, project?.references ?? {}, project?.citeStyle), [deck, project]);
  const citedKey = citations.cited.join('\n');
  useEffect(() => {
    // Keep the bundle's copy of the cited entries current, so the deck shows them without the .bib.
    if (dir && project?.status === 'ok') void window.combodeck.project.saveReferences(dir, citedKey ? citedKey.split('\n') : []);
  }, [dir, project, citedKey]);

  useEffect(() => {
    document.title = `${title} — ComboDeck`;
  }, [title]);

  useEffect(() => {
    window.__combodeckDebug = debugHandle();
    listenForApi();
    listenForAssistant();
    listenForTerminal();
    listenForTrust();
    void loadPractice();
    // The loading page stays until the deck is open (or failed to open), then fades out.
    void startup().finally(hideSplash);
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <ThemeContext value={theme}>
    <MathContext value={MathSvg}>
    <PictureContext value={pictureSource}>
    <LatexContext value={latexResolve}>
    <CitationContext value={citations}>
    <div className="app" style={{ gridTemplateColumns: `${sidebarWidth}px minmax(0, 1fr) ${panelWidth}px` }}>
      <ErrorBoundary name="ribbon" area="ribbon">
        <Ribbon />
      </ErrorBoundary>
      {sidebarOpen ? (
        <ErrorBoundary name="slide list" area="sidebar">
          <SlideSorter />
        </ErrorBoundary>
      ) : (
        <PaneBar pane="sidebar" />
      )}
      <ErrorBoundary name="slide" area="canvas">
        <Canvas />
      </ErrorBoundary>
      {notesOpen ? <NotesPane /> : !presenting && <PaneBar pane="notes" />}
      {panelOpen ? (
        <ErrorBoundary name="Format panel" area="properties">
          <PropertiesPanel />
        </ErrorBoundary>
      ) : (
        <PaneBar pane="properties" />
      )}
      <Splitters />
      <StatusBar />
      <SlideSizeDialog />
      <FooterDialog />
      <MacrosDialog />
      <RepeatDialog />
      <ShortcutsDialog />
      <CommandPalette />
      <AboutDialog />
      <TrustedFoldersDialog />
      <RecolorDialog />
      <CutDialog />
      <ExportDialogs />
      <FindDialog />
      <SheetDialog />
      <ValueDialog />
      <Presenter />
      <Dialog />
      <ThemeDialog />
      <LayoutDialog />
      <ReviewDialogs />
    </div>
    </CitationContext>
    </LatexContext>
    </PictureContext>
    </MathContext>
    </ThemeContext>
  );
}
