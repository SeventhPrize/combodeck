/**
 * The `alert` mark (decision 0021): text in the theme's alert colour, like beamer's `\alert`. With
 * `from: n` it is alerted from build step n of its frame on; the editor shows such text in the
 * alert colour with a dotted underline, and the slide draws it plain before that step.
 */
import { Mark, mergeAttributes } from '@tiptap/react';

export const Alert = Mark.create({
  name: 'alert',

  addAttributes() {
    return {
      from: {
        default: null,
        parseHTML: (el) => {
          const n = Number(el.getAttribute('data-from'));
          return Number.isInteger(n) && n > 1 ? n : null;
        },
        renderHTML: (attrs) => (typeof attrs['from'] === 'number' ? { 'data-from': attrs['from'], title: `Alerted from build step ${attrs['from']} on` } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-alert]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-alert': '', class: 'cd-alert-mark' }), 0];
  },
});
