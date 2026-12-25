/**
 * Rendering context for slide inheritance (decision 0012): where the slide is drawn (the editor
 * shows placeholder prompts; output does not) and what its fields show (slide number, count,
 * deck title).
 */
import { createContext, useContext } from 'react';

/** `edit`: the editing canvas (placeholder prompts visible). `output`: thumbnails, show, export. */
export type RenderMode = 'edit' | 'output';

export const RenderModeContext = createContext<RenderMode>('output');

export function useRenderMode(): RenderMode {
  return useContext(RenderModeContext);
}

/** What `field` nodes show on the slide being drawn. */
export interface SlideInfo {
  number: number;
  count: number;
  title: string;
  /** Numbers of the deck's numbered blocks by object id (theorems, algorithms; decision 0014). */
  blocks?: ReadonlyMap<string, string>;
}

/** Without a deck (a lone slide), fields show PowerPoint's `‹#›`-style markers. */
export const SlideInfoContext = createContext<SlideInfo | null>(null);

export function useSlideInfo(): SlideInfo | null {
  return useContext(SlideInfoContext);
}
