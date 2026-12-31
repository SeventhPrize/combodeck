/**
 * The `ref` rich-text node (decision 0021): an inline atom for `\eqref{key}` or `\ref{key}` that shows
 * the number of the equation labelled `key`. Typing the closing brace makes one; double-clicking
 * turns it back into its source text to edit.
 */
import { InputRule, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import type { ReactElement } from 'react';
import { RefView } from '@combodeck/render';
import { REF_COMMAND, plainText, refNode, type RefKind } from '@combodeck/core';

export const REF_INPUT = new RegExp(`(?:${REF_COMMAND.source})$`);

const kindOf = (attrs: Record<string, unknown>): RefKind => (attrs['kind'] === 'ref' ? 'ref' : 'eqref');

function RefNodeView({ node, selected, editor, getPos }: NodeViewProps): ReactElement {
  const key = String(node.attrs['key'] ?? '');
  const kind = kindOf(node.attrs);
  const unwrap = () => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    const text = plainText(refNode(key, kind));
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.replaceWith(pos, pos + node.nodeSize, editor.schema.text(text));
        return true;
      })
      .setTextSelection(pos + text.length - 1)
      .run();
  };
  return (
    <NodeViewWrapper as="span" className={selected ? 'cd-ref-node selected' : 'cd-ref-node'} contentEditable={false} onDoubleClick={unwrap} title={key}>
      <RefView refKey={key} kind={kind} />
    </NodeViewWrapper>
  );
}

export const Ref = Node.create({
  name: 'ref',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      key: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-ref') ?? '',
        renderHTML: (attrs) => ({ 'data-ref': String(attrs['key'] ?? '') }),
      },
      kind: {
        default: 'eqref',
        parseHTML: (el) => (el.getAttribute('data-kind') === 'ref' ? 'ref' : 'eqref'),
        renderHTML: (attrs) => ({ 'data-kind': kindOf(attrs) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-ref]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'cd-ref' })];
  },

  renderText({ node }) {
    return plainText(refNode(String(node.attrs['key'] ?? ''), kindOf(node.attrs)));
  },

  addNodeView() {
    return ReactNodeViewRenderer(RefNodeView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: REF_INPUT,
        handler: ({ state, range, match }) => {
          // Inside `$…` being typed, the command belongs to the equation.
          const $from = state.doc.resolve(range.from);
          const before = state.doc.textBetween($from.start(), range.from, undefined, '\ufffc');
          if ((before.match(/(?<!\\)\$/g)?.length ?? 0) % 2 === 1) return null;
          state.tr.replaceWith(range.from, range.to, this.type.create(refNode(match[2]!, match[1] as RefKind).attrs));
          return undefined;
        },
      }),
    ];
  },
});
