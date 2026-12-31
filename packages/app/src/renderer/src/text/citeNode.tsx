/**
 * The `cite` rich-text node (decision 0014): an inline atom for `\cite{a,b}` that shows the label
 * the deck's citation style gives (author-year, number or a CSL style). Typing the closing brace of
 * `\cite{…}` (or `\citep`, `\citet`, with optional `[prefix][locator]` notes, decision 0021) makes
 * one; double-clicking turns it back into its source text to edit.
 */
import { InputRule, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import type { ReactElement } from 'react';
import { CiteView } from '@combodeck/render';
import { CITE_COMMAND, citeFromMatch, citeNotes, plainText } from '@combodeck/core';

export const CITE_INPUT = new RegExp(`(?:${CITE_COMMAND.source})$`);

function keysOf(attrs: Record<string, unknown>): string[] {
  const k = attrs['keys'];
  return Array.isArray(k) ? k.filter((x): x is string => typeof x === 'string') : [];
}

function CiteNodeView({ node, selected, editor, getPos }: NodeViewProps): ReactElement {
  const keys = keysOf(node.attrs);
  const notes = citeNotes({ type: 'cite', attrs: node.attrs });
  const unwrap = () => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    const text = plainText({ type: 'cite', attrs: { keys, ...notes } });
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.replaceWith(pos, pos + node.nodeSize, editor.schema.text(text));
        return true;
      })
      // Leave the caret before the closing brace, so typing a key and `}` makes the node again.
      .setTextSelection(pos + text.length - 1)
      .run();
  };
  return (
    <NodeViewWrapper as="span" className={selected ? 'cd-cite-node selected' : 'cd-cite-node'} contentEditable={false} onDoubleClick={unwrap} title={keys.join(', ')}>
      <CiteView keys={keys} notes={notes} />
    </NodeViewWrapper>
  );
}

export const Cite = Node.create({
  name: 'cite',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      keys: {
        default: [],
        parseHTML: (el) => (el.getAttribute('data-cite') ?? '').split(',').map((k) => k.trim()).filter(Boolean),
        renderHTML: (attrs) => ({ 'data-cite': keysOf(attrs).join(',') }),
      },
      locator: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-locator'),
        renderHTML: (attrs) => (attrs['locator'] ? { 'data-locator': attrs['locator'] } : {}),
      },
      prefix: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-prefix'),
        renderHTML: (attrs) => (attrs['prefix'] ? { 'data-prefix': attrs['prefix'] } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-cite]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'cd-cite' })];
  },

  renderText({ node }) {
    return plainText({ type: 'cite', attrs: { keys: keysOf(node.attrs), ...citeNotes({ type: 'cite', attrs: node.attrs }) } });
  },

  addNodeView() {
    return ReactNodeViewRenderer(CiteNodeView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: CITE_INPUT,
        handler: ({ state, range, match }) => {
          const cite = citeFromMatch(match);
          if (!(cite.attrs?.['keys'] as string[]).length) return null;
          state.tr.replaceWith(range.from, range.to, this.type.create(cite.attrs));
          return undefined;
        },
      }),
    ];
  },
});
