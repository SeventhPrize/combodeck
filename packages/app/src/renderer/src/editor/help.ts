/**
 * Help ▾ (decision 0054): open a guide's example slides as a practice copy, or its page in the guide
 * window, and know whether the deck in this window is a practice copy (it then shows a bar saying
 * so, and AI features stay off until it is saved elsewhere).
 */
import { create } from 'zustand';
import { useEditor } from './store.ts';

interface HelpState {
  /** The practice copy this window was opened for, or null. */
  practiceFile: string | null;
  /** The bar about the practice copy was closed. */
  barClosed: boolean;
}

export const useHelp = create<HelpState>(() => ({ practiceFile: null, barClosed: false }));

/** Ask main once, at startup, whether this window was opened for a practice copy. */
export function loadPractice(): Promise<void> {
  return window.combodeck.help.practiceFile().then(
    (practiceFile) => useHelp.setState({ practiceFile }),
    () => {},
  );
}

const same = (a: string, b: string): boolean => (window.combodeck.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase());

/** Whether the deck open is the practice copy (not after Save As, which moves it elsewhere). */
export function isPracticeCopy(practiceFile: string | null, file: string | null): boolean {
  return practiceFile !== null && file !== null && same(practiceFile, file);
}

export const usePracticeCopy = (): boolean => {
  const practiceFile = useHelp((s) => s.practiceFile);
  const file = useEditor((s) => s.file);
  return isPracticeCopy(practiceFile, file);
};

export const practiceCopyOpen = (): boolean => isPracticeCopy(useHelp.getState().practiceFile, useEditor.getState().file);

export function openExampleSlides(id: string): void {
  void window.combodeck.help.openExample(id);
}

export function openGuidePage(id: string): void {
  void window.combodeck.help.openGuide(id);
}
