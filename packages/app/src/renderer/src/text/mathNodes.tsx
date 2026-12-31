/**
 * TipTap math nodes: `inlineMath` (typed as `$…$`) and `displayMath` (a block, typed as `$$…$$` on
 * a line of its own). Both are atoms holding TeX source; clicking one, or moving the caret onto it
 * with the arrow keys, opens a source popover with a live preview. Arrowing past either end of the
 * source leaves it again. An equation inserted from the ribbon starts empty with the popover open.
 */
import { InputRule, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { tagView, useRenderedTeX } from './MathSvg.tsx';
import { renderTeX } from './mathjax.ts';
import { FullMath } from '../latex/fullMath.tsx';
import { useSlideInfo } from '@combodeck/render';
import { equationTeX, stripMathDelimiters } from '@combodeck/core';

const NO_LABELS: ReadonlyMap<string, string> = new Map();

/**
 * Pandoc-style dollar math: no whitespace just inside either dollar sign, so
 * "$5 and $10" stays text while "$x^2$" converts.
 */
export const INLINE_MATH = /(?:^|[^\\$])\$([^\s$](?:[^$\n]*[^\s$\\])?)\$$/;
/** `$$…$$` as the whole paragraph. */
export const DISPLAY_MATH = /^\$\$([^$]+)\$\$$/;

/** Where the caret goes when an equation's source closes. */
type Exit = 'before' | 'after' | 'stay';

/**
 * The arrow key that last moved the caret in the editor, so an equation selected by it opens with
 * the caret at the near end of its source (entering from the right: at the end).
 */
let lastArrow: { key: string; at: number } | null = null;
export function noteArrowKey(e: KeyboardEvent): void {
  lastArrow = e.key.startsWith('Arrow') && !e.shiftKey ? { key: e.key, at: performance.now() } : null;
}
function arrowJustPressed(): string | null {
  return lastArrow && performance.now() - lastArrow.at < 500 ? lastArrow.key : null;
}

function MathPopover({
  anchor,
  initial,
  display,
  caretAtStart,
  full,
  onFull,
  inline,
  onInline,
  onApply,
  onCancel,
}: {
  anchor: HTMLElement;
  initial: string;
  display: boolean;
  caretAtStart: boolean;
  /** Rendered with full LaTeX (decision 0014). */
  full: boolean;
  onFull: (full: boolean) => void;
  /** For an equation alone in its paragraph: whether it is kept in the line (not shown as display math). */
  inline: boolean | null;
  onInline: (inline: boolean) => void;
  onApply: (latex: string, exit: Exit) => void;
  onCancel: () => void;
}): ReactElement {
  const [value, setValue] = useState(initial);
  const [preview, setPreview] = useState('');
  const [previewError, setPreviewError] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(value);
  latest.current = value;
  // Take the focus after the editor has settled; a press outside applies the source.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const el = input.current;
      if (!el) return;
      el.focus();
      const at = caretAtStart ? 0 : el.value.length;
      el.setSelectionRange(at, at);
    });
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as globalThis.Node)) onApply(latest.current, 'stay');
    };
    document.addEventListener('pointerdown', outside, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', outside, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per popover
  }, []);
  useEffect(() => {
    let live = true;
    void renderTeX(value, display).then((r) => {
      if (!live) return;
      setPreview(r.html);
      setPreviewError(Boolean(r.error));
    });
    return () => {
      live = false;
    };
  }, [value, display]);
  const rect = anchor.getBoundingClientRect();
  return createPortal(
    <div
      ref={box}
      className="math-popover"
      role="dialog"
      aria-label="Equation"
      style={{ left: rect.left, top: rect.bottom + 6 }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <textarea
        ref={input}
        aria-label="TeX source"
        value={value}
        spellCheck={false}
        placeholder="TeX, e.g. \frac{a}{b}"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          const el = e.currentTarget;
          const collapsed = el.selectionStart === el.selectionEnd;
          const atStart = collapsed && el.selectionStart === 0;
          const atEnd = collapsed && el.selectionEnd === el.value.length;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onApply(stripMathDelimiters(value), 'after');
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          } else if (!e.shiftKey && atStart && (e.key === 'ArrowLeft' || (e.key === 'ArrowUp' && !value.includes('\n')))) {
            // Arrowing out of the source, as if the equation were text.
            e.preventDefault();
            onApply(stripMathDelimiters(value), 'before');
          } else if (!e.shiftKey && atEnd && (e.key === 'ArrowRight' || (e.key === 'ArrowDown' && !value.includes('\n')))) {
            e.preventDefault();
            onApply(stripMathDelimiters(value), 'after');
          }
        }}
      />
      <div className="math-preview" dangerouslySetInnerHTML={{ __html: value ? preview : '' }} />
      <label className="math-full" title="Compile this equation with the project's LaTeX (packages and macros MathJax lacks)">
        <input type="checkbox" checked={full} onChange={(e) => onFull(e.target.checked)} onKeyDown={(e) => e.stopPropagation()} />
        Render with full LaTeX
        {previewError && !full && <span className="math-full-hint"> — MathJax cannot render this</span>}
      </label>
      {inline !== null && (
        <label className="math-full" title="An equation alone in its paragraph is shown as display math">
          <input type="checkbox" checked={inline} onChange={(e) => onInline(e.target.checked)} onKeyDown={(e) => e.stopPropagation()} />
          Keep this equation in the line of text
        </label>
      )}
      <div className="math-hint">Enter to apply · Shift+Enter for a new line · Esc to cancel · arrow keys past either end leave</div>
    </div>,
    document.body,
  );
}

function makeView(display: boolean) {
  return function MathNodeView({ node, updateAttributes, deleteNode, selected, editor, getPos, decorations }: NodeViewProps): ReactElement {
    const latex = String(node.attrs['latex'] ?? '');
    const full = node.attrs['full'] === true;
    // Alone in its paragraph: shown as display math unless kept inline (decision 0020).
    const auto = !display && decorations.some((d) => (d as unknown as { spec?: { autoDisplay?: boolean } }).spec?.autoDisplay === true);
    const kept = !display && node.attrs['inline'] === true;
    const shownDisplay = display || auto;
    // Labels drawn as numbers, references resolved (decision 0021).
    const shown = equationTeX(latex, shownDisplay, useSlideInfo()?.equations ?? NO_LABELS);
    const rendered = useRenderedTeX(shown, shownDisplay);
    const [editing, setEditing] = useState(latex === '');
    const [caretAtStart, setCaretAtStart] = useState(false);
    const ref = useRef<HTMLSpanElement>(null);
    const [, force] = useState(0);
    // The popover needs the anchor element: render once more after mount.
    useEffect(() => force(1), []);
    // The caret arrived on the equation with an arrow key: open its source, caret at the near end.
    useEffect(() => {
      const key = arrowJustPressed();
      if (!selected || editing || !key || !editor.isEditable) return;
      setCaretAtStart(key === 'ArrowRight' || key === 'ArrowDown');
      setEditing(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the selection arrives
    }, [selected]);
    const finish = (value: string | null, exit: Exit = 'after') => {
      setEditing(false);
      lastArrow = null;
      const pos = getPos();
      const size = node.nodeSize;
      if (value !== null && value.trim() === '') {
        deleteNode();
        editor.commands.focus();
        return;
      }
      if (value !== null && value !== latex) updateAttributes({ latex: value });
      else if (value === null && latex === '') {
        deleteNode();
        editor.commands.focus();
        return;
      }
      if (exit === 'stay' || typeof pos !== 'number') editor.commands.focus();
      else {
        // The nearest caret position before or after the equation (for display math: the paragraph
        // above or below).
        const at = exit === 'before' ? pos : pos + size;
        editor
          .chain()
          .focus()
          .command(({ tr }) => {
            tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at, tr.doc.content.size)), exit === 'before' ? -1 : 1));
            return true;
          })
          .run();
      }
    };
    return (
      <NodeViewWrapper
        as={display ? 'div' : 'span'}
        className={`math-node${display ? ' cd-display-math' : ''}${selected ? ' selected' : ''}${rendered?.error ? ' error' : ''}`}
        data-type={display ? 'display-math' : 'inline-math'}
        data-latex={latex}
        data-rendered={rendered ? 'true' : 'false'}
      >
        <span
          ref={ref}
          className="cd-math"
          onMouseDown={(e) => {
            e.preventDefault();
            setCaretAtStart(false);
            setEditing(true);
          }}
          {...(full && latex
            ? {
                children: (
                  <FullMath latex={shown} display={shownDisplay} fallback={<span dangerouslySetInnerHTML={{ __html: rendered?.html ?? '' }} />} tagView={tagView} />
                ),
              }
            : { dangerouslySetInnerHTML: { __html: rendered?.html ?? (latex ? '' : '<span class="math-empty">□</span>') } })}
        />
        {editing && ref.current && (
          <MathPopover
            anchor={ref.current}
            initial={latex}
            display={shownDisplay}
            caretAtStart={caretAtStart}
            full={full}
            onFull={(v) => updateAttributes({ full: v ? true : null })}
            inline={auto || kept ? kept : null}
            onInline={(v) => updateAttributes({ inline: v ? true : null })}
            onApply={finish}
            onCancel={() => finish(null, 'after')}
          />
        )}
      </NodeViewWrapper>
    );
  };
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    math: {
      /** Insert an equation at the cursor (empty source opens the editor popover). */
      insertMath: (latex?: string, display?: boolean) => ReturnType;
    };
  }
}

/** The inline equation that is a paragraph's only content (spaces aside), with its offset; see `autoDisplayMath`. */
function soleMath(p: PMNode): { node: PMNode; offset: number } | null {
  let found: { node: PMNode; offset: number } | null = null;
  let other = false;
  p.forEach((child, offset) => {
    if (child.isText && !(child.text ?? '').trim()) return;
    if (child.type.name !== 'inlineMath' || found) other = true;
    else found = { node: child, offset };
  });
  return !other && found && (found as { node: PMNode }).node.attrs['inline'] !== true ? found : null;
}

/** Marks paragraphs that hold only an equation, and the equation, so it shows as display math. */
const autoDisplayPlugin = () =>
  new Plugin({
    key: new PluginKey('autoDisplayMath'),
    props: {
      decorations: (state) => {
        const decos: Decoration[] = [];
        state.doc.descendants((node, pos) => {
          if (node.type.name !== 'paragraph') return true;
          const m = soleMath(node);
          if (m) {
            decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'cd-auto-display' }));
            const at = pos + 1 + m.offset;
            decos.push(Decoration.node(at, at + m.node.nodeSize, {}, { autoDisplay: true }));
          }
          return false;
        });
        return DecorationSet.create(state.doc, decos);
      },
    },
  });

export const InlineMath = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { autoDisplay: true };
  },

  addProseMirrorPlugins() {
    return this.options.autoDisplay ? [autoDisplayPlugin()] : [];
  },

  addAttributes() {
    return {
      latex: { default: '' },
      inline: {
        default: null,
        parseHTML: (el: HTMLElement) => (el.getAttribute('data-inline') === 'true' ? true : null),
        renderHTML: (attrs: Record<string, unknown>) => (attrs['inline'] ? { 'data-inline': 'true' } : {}),
      },
      full: {
        default: null,
        parseHTML: (el: HTMLElement) => (el.getAttribute('data-full') === 'true' ? true : null),
        renderHTML: (attrs: Record<string, unknown>) => (attrs['full'] ? { 'data-full': 'true' } : {}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-type="inline-math"]',
        getAttrs: (el) => ({ latex: (el as HTMLElement).getAttribute('data-latex') ?? '' }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'inline-math', 'data-latex': node.attrs['latex'] })];
  },

  renderText({ node }) {
    return `$${String(node.attrs['latex'])}$`;
  },

  addNodeView() {
    return ReactNodeViewRenderer(makeView(false));
  },

  addCommands() {
    return {
      insertMath:
        (latex = '', display = false) =>
        ({ commands }) =>
          commands.insertContent({ type: display ? 'displayMath' : 'inlineMath', attrs: { latex } }),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: INLINE_MATH,
        handler: ({ state, range, match }) => {
          const latex = match[1];
          if (!latex) return null;
          // Keep the character before the opening $ (the regex consumes it).
          const start = range.from + (match[0].length - latex.length - 2);
          state.tr.replaceWith(start, range.to, this.type.create({ latex }));
          return undefined;
        },
      }),
    ];
  },
});

export const DisplayMath = Node.create({
  name: 'displayMath',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: { default: '' },
      full: {
        default: null,
        parseHTML: (el: HTMLElement) => (el.getAttribute('data-full') === 'true' ? true : null),
        renderHTML: (attrs: Record<string, unknown>) => (attrs['full'] ? { 'data-full': 'true' } : {}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="display-math"]',
        getAttrs: (el) => ({ latex: (el as HTMLElement).getAttribute('data-latex') ?? '' }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'display-math', 'data-latex': node.attrs['latex'] })];
  },

  renderText({ node }) {
    return `$$${String(node.attrs['latex'])}$$`;
  },

  addNodeView() {
    return ReactNodeViewRenderer(makeView(true));
  },

  addInputRules() {
    return [
      new InputRule({
        find: DISPLAY_MATH,
        handler: ({ state, range, match }) => {
          const latex = match[1]?.trim();
          if (!latex) return null;
          const $from = state.doc.resolve(range.from);
          // Replace the whole paragraph with the block.
          state.tr.replaceWith($from.before(), $from.after(), this.type.create({ latex }));
          return undefined;
        },
      }),
    ];
  },
});
