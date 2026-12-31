/**
 * The guides in Help ▾ (decision 0054). Each guide is a page to read, `docs/guide/<id>.md`, and,
 * when `slides` is set, example slides built from `guides/<id>/deck.mjs`. The app's build packs the
 * slides into `out/guides/<id>/<title>.cdh` and copies the pages to `out/guides/docs/`
 * (`scripts/buildGuides.mjs`). The order here is the order in the menu.
 */
export interface Guide {
  /** Its folder in `guides/` and its page's name in `docs/guide/`. */
  readonly id: string;
  /** The name in the menu, and of the practice copy's file. */
  readonly title: string;
  /** Whether it has example slides. */
  readonly slides: boolean;
}

export const GUIDES: readonly Guide[] = [
  { id: 'getting-started', title: 'Getting Started', slides: true },
  { id: 'text', title: 'Text', slides: true },
  { id: 'equations', title: 'Equations', slides: true },
  { id: 'drawing', title: 'Shapes and Drawing', slides: true },
  { id: 'layouts', title: 'Layouts and Themes', slides: true },
  { id: 'figures', title: 'Figures, Tables and Code', slides: true },
  { id: 'presenting', title: 'Presenting', slides: true },
  { id: 'review', title: 'Review and AI', slides: true },
  { id: 'files', title: 'Files and Sharing', slides: false },
];

export const guideById = (id: unknown): Guide | undefined => GUIDES.find((g) => g.id === id);

/** The scheme the guide window's pages are served on: `combodeck-guide://docs/guide/<id>.md`. */
export const GUIDE_SCHEME = 'combodeck-guide';
