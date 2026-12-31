/**
 * The font families installed on this computer (M24), for the font menu's "Fonts on this computer"
 * group. Read once through the Local Font Access API (`queryLocalFonts`); Electron grants it
 * without a user gesture, so the font group asks when it mounts. A deck that uses one of
 * these fonts shows a fallback on a computer that lacks it.
 */
import { create } from 'zustand';

interface SystemFonts {
  families: string[];
  state: 'idle' | 'loading' | 'done';
}

export const useSystemFonts = create<SystemFonts>(() => ({ families: [], state: 'idle' }));

interface LocalFont {
  family: string;
}
declare global {
  interface Window {
    queryLocalFonts?: () => Promise<LocalFont[]>;
  }
}

/** Start reading the installed fonts, once. Families in `skip` are left out. */
export function loadSystemFonts(skip: readonly string[]): void {
  if (useSystemFonts.getState().state !== 'idle' || typeof window.queryLocalFonts !== 'function') return;
  useSystemFonts.setState({ state: 'loading' });
  const known = new Set(skip.map((f) => f.toLowerCase()));
  window
    .queryLocalFonts()
    .then((fonts) => {
      const families = [...new Set(fonts.map((f) => f.family))]
        .filter((f) => f && !known.has(f.toLowerCase()))
        .sort((a, b) => a.localeCompare(b));
      useSystemFonts.setState({ families, state: 'done' });
    })
    .catch(() => useSystemFonts.setState({ families: [], state: 'done' }));
}
