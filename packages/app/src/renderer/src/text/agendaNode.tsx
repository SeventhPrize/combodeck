/**
 * The `agenda` rich-text node (decision 0021): a block atom that lists the deck's sections, the
 * slide's own section stressed. The editor shows it as the slide does.
 */
import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type NodeViewProps } from '@tiptap/react';
import type { ReactElement } from 'react';
import { AgendaView } from '@combodeck/render';

function AgendaNodeView({ selected }: NodeViewProps): ReactElement {
  return (
    <NodeViewWrapper className={selected ? 'cd-agenda-node selected' : 'cd-agenda-node'} contentEditable={false} data-agenda="">
      <AgendaView />
    </NodeViewWrapper>
  );
}

export const Agenda = Node.create({
  name: 'agenda',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-agenda]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-agenda': '', class: 'cd-agenda' })];
  },

  renderText() {
    return '{agenda}';
  },

  addNodeView() {
    return ReactNodeViewRenderer(AgendaNodeView);
  },
});
