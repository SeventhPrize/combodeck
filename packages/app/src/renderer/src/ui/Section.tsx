/**
 * A section of the properties panel (M24): a heading that folds and unfolds what is under it. The
 * app remembers folded sections by title, so "Opacity" stays folded from one object to the next.
 */
import type { ReactElement, ReactNode } from 'react';
import { toggleFolded, useLayout } from './layoutPrefs.ts';

export function Section({ title, className, children }: { title: string; className?: string; children?: ReactNode }): ReactElement {
  const folded = useLayout((s) => s.folded.includes(title));
  return (
    <section className={[className, folded ? 'folded' : ''].filter(Boolean).join(' ') || undefined}>
      <h3>
        <button
          type="button"
          className="section-toggle"
          aria-expanded={!folded}
          title={folded ? `Show the ${title} settings` : `Hide the ${title} settings`}
          onClick={() => toggleFolded(title)}
        >
          {title}
        </button>
      </h3>
      {!folded && children}
    </section>
  );
}
