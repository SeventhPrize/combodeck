/**
 * The `field` rich-text node (decision 0012): an inline atom that shows the slide number, the
 * number of frames or the deck title. The editor shows the live value, as the rendered slide does.
 */
import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import type { ReactElement } from 'react';
import { useSlideInfo } from '@combodeck/render';

function FieldView({ node, selected }: NodeViewProps): ReactElement {
  const info = useSlideInfo();
  const kind = String(node.attrs['kind']);
  const text = kind === 'slideNumber' ? String(info?.number ?? '#') : kind === 'slideCount' ? String(info?.count ?? '##') : (info?.title ?? 'Title');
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
