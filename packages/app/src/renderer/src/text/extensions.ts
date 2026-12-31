/**
 * The TipTap schema for text boxes. It must accept every node, mark and attribute the rich-text
 * JSON may hold (schema.ts in core), or the editor would drop them when a box is opened.
 */
import { Extension, type Extensions } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { DisplayMath, InlineMath } from './mathNodes.tsx';
import { Field } from './fieldNode.tsx';
import { Cite } from './citeNode.tsx';
import { Ref } from './refNode.tsx';
import { Alert } from './alertMark.ts';
import { Agenda } from './agendaNode.tsx';
import { FONT_ROLES, UNKNOWN_COLOR, isThemeColor } from '@combodeck/core';
import { SHORTCUTS, proseMirrorKey } from '../editor/shortcuts.ts';
import { runCommand } from '../editor/commandRunner.ts';

/**
 * The text-editing shortcuts of the keyboard scheme (M25): each key in the shortcut table that
 * works in text runs its app command, ahead of TipTap's own bindings.
 */
const ComboKeys = Extension.create({
  name: 'comboKeys',
  priority: 1000,
  addKeyboardShortcuts() {
    const bindings: Record<string, () => boolean> = {};
    for (const sc of SHORTCUTS) {
      if (!sc.command || !sc.scope.includes('text')) continue;
      const command = sc.command;
      for (const k of sc.keys) bindings[proseMirrorKey(k)] = () => runCommand(command);
    }
    return bindings;
  },
});

/**
 * Text colour that may be a theme colour name (decision 0011). A name is drawn through the CSS
 * variable the slide sets for it (`--cd-color-<name>`), so the editor follows the theme as the
 * rendered slide does; `data-color` keeps the name on a round trip through HTML.
 */
const ThemeColor = Color.extend({
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          color: {
            default: null,
            parseHTML: (el: HTMLElement) => el.dataset['color'] ?? (el.style.color.replace(/['"]+/g, '') || null),
            renderHTML: (attrs: Record<string, unknown>) => {
              const c = attrs['color'];
              if (typeof c !== 'string' || !c) return {};
              if (isThemeColor(c)) return { 'data-color': c, style: `color: var(--cd-color-${c}, ${UNKNOWN_COLOR})` };
              return { style: `color: ${c}` };
            },
          },
        },
      },
    ];
  },
});

/** Text opacity of a run (0–1), drawn as CSS opacity, as the slide draws it. */
const TextOpacity = Extension.create({
  name: 'textOpacity',
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          colorOpacity: {
            default: null,
            parseHTML: (el: HTMLElement) => {
              const v = parseFloat(el.dataset['opacity'] ?? '');
              return Number.isFinite(v) ? v : null;
            },
            renderHTML: (attrs: Record<string, unknown>) => {
              const v = attrs['colorOpacity'];
              return typeof v === 'number' && v < 1 ? { 'data-opacity': String(v), style: `opacity: ${v}` } : {};
            },
          },
        },
      },
    ];
  },
});

/** List layout attributes (`indent`, `hanging` in pt; `bullet` character), kept on round trip. */
const ListLayout = Extension.create({
  name: 'listLayout',
  addGlobalAttributes() {
    const num = (name: string, cssVar: string) => ({
      default: null,
      parseHTML: (el: HTMLElement) => {
        const v = parseFloat(el.style.getPropertyValue(cssVar));
        return Number.isFinite(v) ? v : null;
      },
      renderHTML: (attrs: Record<string, unknown>) =>
        typeof attrs[name] === 'number' ? { style: `${cssVar}: ${String(attrs[name])}pt` } : {},
    });
    return [
      {
        types: ['bulletList', 'orderedList'],
        attributes: {
          indent: num('indent', '--cd-indent'),
          hanging: num('hanging', '--cd-hanging'),
          bullet: {
            default: null,
            parseHTML: () => null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs['bullet'] === 'string' ? { style: `--cd-bullet: ${JSON.stringify(attrs['bullet'])}` } : {},
          },
        },
      },
    ];
  },
});

/** Font family that may be a theme role (`body`, `heading`, `mono`), drawn through `--cd-font-<role>`. */
const ThemeFontFamily = FontFamily.extend({
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el: HTMLElement) => el.dataset['font'] ?? (el.style.fontFamily.replace(/['"]+/g, '') || null),
            renderHTML: (attrs: Record<string, unknown>) => {
              const f = attrs['fontFamily'];
              if (typeof f !== 'string' || !f) return {};
              if ((FONT_ROLES as readonly string[]).includes(f)) return { 'data-font': f, style: `font-family: var(--cd-font-${f})` };
              return { style: `font-family: ${JSON.stringify(f)}, 'Source Sans 3', sans-serif` };
            },
          },
        },
      },
    ];
  },
});

export const TEXT_EXTENSIONS: Extensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    blockquote: false,
    codeBlock: false,
    horizontalRule: false,
    link: false,
    trailingNode: false,
    dropcursor: false,
  }),
  TextStyle,
  ThemeColor,
  TextOpacity,
  FontSize,
  ThemeFontFamily,
  TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
  Subscript,
  Superscript,
  InlineMath,
  DisplayMath,
  Field,
  Cite,
  Ref,
  Alert,
  Agenda,
  ListLayout,
  ComboKeys,
];

/** Table cells: an equation alone in its paragraph stays inline (decision 0020). */
export const CELL_EXTENSIONS: Extensions = TEXT_EXTENSIONS.map((e) => (e === InlineMath ? InlineMath.configure({ autoDisplay: false }) : e));
