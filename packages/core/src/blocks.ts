/**
 * Styled block presets (decision 0014): theorem-like blocks, proofs and algorithms are text boxes
 * with a `block`; code listings are `code` objects. Numbering follows the deck's visible slides.
 */
import { slideObjects, visibleSlides } from './inherit.ts';
import { walkObjects } from './schema.ts';
import type { Block, BlockKind, CodeObject, Deck, TextStyle } from './schema.ts';

export const BLOCK_NAMES: Record<BlockKind, string> = {
  theorem: 'Theorem',
  lemma: 'Lemma',
  proposition: 'Proposition',
  corollary: 'Corollary',
  definition: 'Definition',
  example: 'Example',
  remark: 'Remark',
  proof: 'Proof',
  algorithm: 'Algorithm',
};

/** Which counter a kind uses: theorem-like kinds share one (as `\newtheorem{lemma}[theorem]`). */
export function blockCounter(kind: BlockKind): 'theorem' | 'algorithm' | null {
  if (kind === 'proof') return null;
  return kind === 'algorithm' ? 'algorithm' : 'theorem';
}

/** Kinds whose body is set in italics (amsthm's `plain` style). */
export const ITALIC_BLOCKS: ReadonlySet<BlockKind> = new Set(['theorem', 'lemma', 'proposition', 'corollary']);

/** Numbers of the deck's numbered blocks by object id, in the order the visible slides show them. */
export function blockNumbers(deck: Pick<Deck, 'slides'>): Map<string, string> {
  const out = new Map<string, string>();
  const counters = { theorem: 0, algorithm: 0 };
  for (const slide of visibleSlides(deck)) {
    for (const o of walkObjects(slideObjects(deck, slide))) {
      if (o.type !== 'text' || !o.block || out.has(o.id)) continue;
      const counter = blockCounter(o.block.kind);
      if (!counter || !o.block.numbered) continue;
      out.set(o.id, o.block.number ?? String(++counters[counter]));
    }
  }
  return out;
}

/** The heading parts of a block: "Theorem", "2", "Cauchy–Schwarz". */
export function blockHeading(block: Block, number: string | undefined): { name: string; number?: string; title?: string } {
  const counted = blockCounter(block.kind) !== null && block.numbered;
  const n = counted ? (block.number ?? number) : undefined;
  return { name: block.heading ?? BLOCK_NAMES[block.kind], ...(n ? { number: n } : {}), ...(block.title ? { title: block.title } : {}) };
}

/** The heading as plain text: "Theorem 2 (Cauchy–Schwarz)." or "Algorithm 1 Gradient descent". */
export function blockHeadingText(block: Block, number: string | undefined): string {
  const h = blockHeading(block, number);
  const head = h.number ? `${h.name} ${h.number}` : h.name;
  if (block.kind === 'algorithm') return h.title ? `${head} ${h.title}` : head;
  return `${head}${h.title ? ` (${h.title})` : ''}.`;
}

/** Text-box properties a new block of `kind` starts with. */
export function blockPreset(kind: BlockKind): { block: Block; style: Partial<TextStyle>; padding: { top: number; right: number; bottom: number; left: number } } {
  return {
    block: { kind, numbered: kind !== 'proof' },
    style: { fontSize: 20, italic: ITALIC_BLOCKS.has(kind) },
    padding: { top: 4, right: 10, bottom: 6, left: 10 },
  };
}

// --- Code listings ---------------------------------------------------------------------------------

/** Line height of a code listing, as a multiple of its font size. */
export const CODE_LINE_HEIGHT = 1.35;
/** Inset of a code listing, as a multiple of its font size. */
export const CODE_PADDING = 0.6;

/** Lines a listing shows (a final newline adds none). */
export function codeLines(source: string): string[] {
  return source.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
}

/** The height that fits every line of a listing. */
export function codeHeight(o: Pick<CodeObject, 'source' | 'fontSize'>): number {
  const h = (codeLines(o.source).length * CODE_LINE_HEIGHT + 2 * CODE_PADDING) * o.fontSize;
  return Math.round(h * 1000) / 1000;
}
