/**
 * TipTap math nodes: `inlineMath` (typed as `$…$`) and `displayMath` (a block, typed as `$$…$$` on
 * a line of its own). Both are atoms holding TeX source; clicking one opens a source popover with
 * a live preview. An equation inserted from the ribbon starts empty with the popover open.
 */
import { InputRule, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { useRenderedTeX } from './MathSvg.tsx';
import { renderTeX } from './mathjax.ts';

/**
 * Pandoc-style dollar math: no whitespace just inside either dollar sign, so
 * "$5 and $10" stays text while "$x^2$" converts.
 */
export const INLINE_MATH = /(?:^|[^\\$])\$([^\s$](?:[^$\n]*[^\s$\\])?)\$$/;
/** `$$…$$` as the whole paragraph. */
export const DISPLAY_MATH = /^\$\$([^$]+)\$\$$/;

function MathPopover({
  anchor,
  initial,
  display,
  onApply,
  onCancel,
}: {
  anchor: HTMLElement;
  initial: string;
  display: boolean;
  onApply: (latex: string) => void;
  onCancel: () => void;
}): ReactElement {
  const [value, setValue] = useState(initial);
  const [preview, setPreview] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(value);
  latest.current = value;
  // Take the focus after the editor has settled; a press outside applies the source.
  useEffect(() => {
    const frame = requestAnimationFrame(() => input.current?.focus());
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as globalThis.Node)) onApply(latest.current);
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
    void renderTeX(value, display).then((r) => live && setPreview(r.html));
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
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onApply(value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <div className="math-preview" dangerouslySetInnerHTML={{ __html: value ? preview : '' }} />
      <div className="math-hint">Enter to apply · Shift+Enter for a new line · Esc to cancel</div>
    </div>,
    document.body,
  );
}

function makeView(display: boolean) {
  return function MathNodeView({ node, updateAttributes, deleteNode, selected, editor }: NodeViewProps): ReactElement {
    const latex = String(node.attrs['latex'] ?? '');
    const rendered = useRenderedTeX(latex, display);
    const [editing, setEditing] = useState(latex === '');
    const ref = useRef<HTMLSpanElement>(null);
    const [, force] = useState(0);
    // The popover needs the anchor element: render once more after mount.
    useEffect(() => force(1), []);
    const finish = (value: string | null) => {
      setEditing(false);
      if (value !== null && value.trim() === '') deleteNode();
      else if (value !== null && value !== latex) updateAttributes({ latex: value });
      else if (value === null && latex === '') deleteNode();
      editor.commands.focus();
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
            setEditing(true);
          }}
          dangerouslySetInnerHTML={{ __html: rendered?.html ?? (latex ? '' : '<span class="math-empty">□</span>') }}
        />
        {editing && ref.current && (
          <MathPopover anchor={ref.current} initial={latex} display={display} onApply={finish} onCancel={() => finish(null)} />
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

export const InlineMath = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { latex: { default: '' } };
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
    return { latex: { default: '' } };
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
