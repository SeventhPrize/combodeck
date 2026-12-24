// TipTap inline-math node: an atom holding TeX source, drawn with MathJax SVG.
// Typing $...$ converts to a node; clicking a node opens a source popover with live preview.
import { InputRule, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderTeX } from './mathjax.ts';

/**
 * Pandoc-style dollar math: no whitespace just inside either dollar sign, so
 * "$5 and $10" stays text while "$x^2$" converts.
 */
const INLINE_MATH = /(?:^|[^\\$])\$([^\s$](?:[^$\n]*[^\s$\\])?)\$$/;

function MathPopover({
  anchor,
  initial,
  onApply,
  onCancel,
}: {
  anchor: HTMLElement;
  initial: string;
  onApply: (latex: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    let live = true;
    void renderTeX(value).then((r) => live && setPreview(r.html));
    return () => {
      live = false;
    };
  }, [value]);
  const rect = anchor.getBoundingClientRect();
  return createPortal(
    <div className="math-popover" style={{ left: rect.left, top: rect.bottom + 6 }}>
      <textarea
        autoFocus
        value={value}
        spellCheck={false}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onApply(value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <div className="math-preview" dangerouslySetInnerHTML={{ __html: preview }} />
    </div>,
    document.body,
  );
}

function MathNodeView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const latex = String(node.attrs['latex'] ?? '');
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let live = true;
    void renderTeX(latex).then((r) => {
      if (!live) return;
      setHtml(r.html);
      setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [latex]);

  const close = () => {
    setEditing(false);
    editor.commands.focus();
  };

  return (
    <NodeViewWrapper
      as="span"
      className={`math-node${selected ? ' selected' : ''}${error ? ' error' : ''}`}
      data-latex={latex}
      data-rendered={html ? 'true' : 'false'}
    >
      <span
        ref={ref}
        className="math-render"
        onMouseDown={(e) => {
          e.preventDefault();
          setEditing(true);
        }}
        dangerouslySetInnerHTML={{ __html: html ?? '' }}
      />
      {editing && ref.current && (
        <MathPopover
          anchor={ref.current}
          initial={latex}
          onApply={(value) => {
            updateAttributes({ latex: value });
            close();
          }}
          onCancel={close}
        />
      )}
    </NodeViewWrapper>
  );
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
    return ReactNodeViewRenderer(MathNodeView);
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
