/**
 * Rendering context for slide inheritance (decision 0012): where the slide is drawn (the editor
 * shows placeholder prompts; output does not) and what its fields show (slide number, count,
 * deck title).
 */
import type { SymbolDef } from '@combodeck/core';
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
  /** The build step within the frame (1 for its first slide; decision 0021). */
  step?: number;
  title: string;
  /** Numbers of the deck's numbered blocks by object id (theorems, algorithms; decision 0014). */
  blocks?: ReadonlyMap<string, string>;
  /** The deck's section titles, in order (decision 0021). */
  sections?: readonly string[];
  /** The index in `sections` of the slide's section; none before the first section. */
  sectionIndex?: number;
  /** The title of the slide's section. */
  section?: string;
  /** Numbers of the deck's labelled equations: `\label` key → number (decision 0021). */
  equations?: ReadonlyMap<string, string>;
  /** The deck's symbols by id, which `symbol` objects draw (decision 0023). */
  symbols?: ReadonlyMap<string, SymbolDef>;
}

/** Without a deck (a lone slide), fields show PowerPoint's `‹#›`-style markers. */
export const SlideInfoContext = createContext<SlideInfo | null>(null);

export function useSlideInfo(): SlideInfo | null {
  return useContext(SlideInfoContext);
}
