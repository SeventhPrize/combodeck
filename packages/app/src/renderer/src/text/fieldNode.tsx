/**
 * The `field` rich-text node (decision 0012): an inline atom that shows the slide number, the
 * number of frames or the deck title. The editor shows the live value, as the rendered slide does.
 */
import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import type { ReactElement } from 'react';
import { fieldText, useSlideInfo } from '@combodeck/render';

function FieldView({ node, selected }: NodeViewProps): ReactElement {
  const info = useSlideInfo();
  const kind = String(node.attrs['kind']);
  // An empty section field (a slide before the first section) shows its name, so it can be found.
  const text = fieldText(kind, info) || '‹section›';
  return (
    <NodeViewWrapper as="span" className={selected ? 'cd-field selected' : 'cd-field'} data-field={kind} contentEditable={false}>
      {text}
    </NodeViewWrapper>
  );
}

export const Field = Node.create({
  name: 'field',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { kind: { default: 'slideNumber' } };
  },

  parseHTML() {
    return [{ tag: 'span[data-field]', getAttrs: (el) => ({ kind: (el as HTMLElement).getAttribute('data-field') ?? 'slideNumber' }) }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-field': node.attrs['kind'], class: 'cd-field' })];
  },

  renderText({ node }) {
    return `{${String(node.attrs['kind'])}}`;
  },

  addNodeView() {
    return ReactNodeViewRenderer(FieldView);
  },
});
