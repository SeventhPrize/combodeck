/**
 * A section of the properties panel (M24): a heading that folds and unfolds what is under it. The
 * app remembers folded sections by title, so "Opacity" stays folded from one object to the next.
 */
import { createContext, useContext, type ReactElement, type ReactNode } from 'react';
import { toggleFolded, useLayout } from './layoutPrefs.ts';

/**
 * Inside a popover (Draw › Style's Fill and Outline), sections show only their settings: no
 * heading to fold, and never folded by the panel's choice.
 */
export const PlainSections = createContext(false);

export function Section({ title, className, children }: { title: string; className?: string; children?: ReactNode }): ReactElement {
  const plain = useContext(PlainSections);
  const folded = useLayout((s) => s.folded.includes(title));
  if (plain) return <section className={className}>{children}</section>;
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
