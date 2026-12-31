/**
 * Window layout the user arranges (M24): the widths of the slide list and the properties panel,
 * the height of the notes pane, and which panel sections are folded. Kept in localStorage, so the
 * app opens the way it was left. A view concern: nothing here touches the deck.
 */
import { create } from 'zustand';

export interface LayoutPrefs {
  /** Slide list width, CSS px. */
  sidebar: number;
  /** Properties panel width, CSS px. */
  properties: number;
  /** Speaker-notes pane height, CSS px. */
  notes: number;
  /** Titles of folded panel sections. */
  folded: string[];
  /** Side panes dragged shut: each shows as a thin bar that opens it again (the notes pane's state is the editor's `showNotes`). */
  closed: SidePane[];
}

export type SidePane = 'sidebar' | 'properties';

/** Width (or the notes bar's height) of a closed pane's bar, CSS px. */
export const PANE_BAR = 16;

export const LAYOUT_LIMITS = {
  sidebar: { min: 120, max: 420, initial: 176 },
  // Wide enough for the Terminal tab's 80 columns and more (decision 0050 §5).
  properties: { min: 240, max: 960, initial: 300 },
  notes: { min: 60, max: 600, initial: 140 },
} as const;

const KEY = 'combodeck.layout';

function read(): LayoutPrefs {
  const initial: LayoutPrefs = {
    sidebar: LAYOUT_LIMITS.sidebar.initial,
    properties: LAYOUT_LIMITS.properties.initial,
    notes: LAYOUT_LIMITS.notes.initial,
    folded: [],
    closed: [],
  };
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Partial<LayoutPrefs>;
    const num = (k: keyof typeof LAYOUT_LIMITS) => {
      const v = saved[k];
      return typeof v === 'number' && Number.isFinite(v) ? clamp(k, v) : initial[k];
    };
    return {
      sidebar: num('sidebar'),
      properties: num('properties'),
      notes: num('notes'),
      folded: Array.isArray(saved.folded) ? saved.folded.filter((t): t is string => typeof t === 'string') : [],
      closed: Array.isArray(saved.closed) ? saved.closed.filter((t): t is SidePane => t === 'sidebar' || t === 'properties') : [],
    };
  } catch {
    return initial;
  }
}

export function clamp(k: keyof typeof LAYOUT_LIMITS, v: number): number {
  return Math.round(Math.min(LAYOUT_LIMITS[k].max, Math.max(LAYOUT_LIMITS[k].min, v)));
}

export const useLayout = create<LayoutPrefs>(() => read());

useLayout.subscribe((s) => {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(s));
  } catch {
    // Not remembered; the layout still applies to this session.
  }
});

/** Set a pane size (clamped to its limits). */
export function setPaneSize(k: keyof typeof LAYOUT_LIMITS, v: number): void {
  useLayout.setState({ [k]: clamp(k, v) });
}

/** Open or close a side pane. */
export function setPaneOpen(k: SidePane, open: boolean): void {
  const { closed } = useLayout.getState();
  if (open === !closed.includes(k)) return;
  useLayout.setState({ closed: open ? closed.filter((p) => p !== k) : [...closed, k] });
}

/** Fold or unfold the panel sections titled `title`. */
export function toggleFolded(title: string): void {
  const { folded } = useLayout.getState();
  useLayout.setState({ folded: folded.includes(title) ? folded.filter((t) => t !== title) : [...folded, title] });
}
