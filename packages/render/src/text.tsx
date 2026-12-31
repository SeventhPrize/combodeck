/**
 * Static rendering of text boxes: rich-text JSON → HTML with the same structure TipTap produces
 * (`p`, `ul > li > p`, marks as inline elements), so a box looks the same while editing and in the
 * canvas, thumbnails and PDF. Math is drawn by whatever `MathContext` provides (the app plugs in
 * MathJax); the fallback shows the TeX source.
 */
import {
  DEFAULT_THEME,
  dashArray,
  gradientCss,
  resolveColor,
  resolveFont,
  textArea,
  textFields,
  textScale,
  autoDisplayMath,
  isEmptyDoc,
  citeKeys,
  citeNotes,
  blockHeading,
  type Block,
  type Ellipse,
  type Rect,
  type RichMark,
  type RichNode,
  type SlideSize,
  type TextBox,
  type TextFields,
  type ShapeHost,
  type Theme,
  equationTeX,
  refText,
  alertColor,
} from '@combodeck/core';
import { Fragment, createContext, useContext, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { useTheme } from './theme.tsx';
import { CiteView } from './cite.tsx';
import { useRenderMode, useSlideInfo, type SlideInfo } from './context.tsx';

export interface MathProps {
  latex: string;
  display: boolean;
  /** Render with full LaTeX instead of MathJax (the per-equation fallback, decision 0014). */
  full?: boolean | undefined;
}

function SourceMath({ latex, display }: MathProps): ReactElement {
  return <code className={display ? 'cd-math-source display' : 'cd-math-source'}>{latex}</code>;
}

/** The component that draws an equation. */
export const MathContext = createContext<(props: MathProps) => ReactElement>(SourceMath);

/**
 * What a field shows (decisions 0012, 0021). Without a deck (a lone slide), PowerPoint-style markers;
 * the section field of a slide before the first section shows nothing.
 */
export function fieldText(kind: string, info: SlideInfo | null): string {
  switch (kind) {
    case 'slideNumber':
      return info ? String(info.number) : '#';
    case 'slideCount':
      return info ? String(info.count) : '##';
    case 'title':
      return info?.title ?? 'Title';
    case 'section':
      return info ? (info.section ?? '') : 'Section';
    default:
      return '?';
  }
}

/** A slide-number, slide-count, title or section field. */
function FieldView({ kind }: { kind: string }): ReactElement {
  const text = fieldText(kind, useSlideInfo());
  return (
    <span className="cd-field" data-field={kind}>
      {text}
    </span>
  );
}

const NO_LABELS: ReadonlyMap<string, string> = new Map();

/**
 * An agenda (decision 0021): the deck's sections as a numbered list. On a slide inside a section the
 * other sections are dimmed, as beamer's `\tableofcontents[currentsection]` does.
 */
export function AgendaView(): ReactElement {
  const info = useSlideInfo();
  const titles = info ? (info.sections ?? []) : ['Section one', 'Section two', 'Section three'];
  const current = info?.sectionIndex;
  if (!titles.length) return <div className="cd-agenda empty">The deck has no sections yet.</div>;
  // The numbers hang left of the titles: leave room for every digit ("10." needs more than "9.").
  const hang = `${(0.6 + 0.6 * String(titles.length).length).toFixed(1)}em`;
  return (
    <ol className="cd-agenda" style={{ '--cd-indent': hang, '--cd-hanging': hang } as CSSProperties}>
      {titles.map((t, i) => (
        <li key={i} className={current === undefined ? undefined : i === current ? 'current' : 'other'}>
          {t}
        </li>
      ))}
    </ol>
  );
}

/** `\eqref{key}` as "(3)" or `\ref{key}` as "3": the number of a labelled equation (decision 0021). */
export function RefView({ refKey, kind }: { refKey: string; kind: string }): ReactElement {
  const labels = useSlideInfo()?.equations ?? NO_LABELS;
  return (
    <span className="cd-ref" data-ref={refKey}>
      {refText(refKey, labels, kind !== 'ref')}
    </span>
  );
}

/** An equation, with its `\label` drawn as its number and `\eqref`/`\ref` resolved (decision 0021). */
function MathView(props: MathProps): ReactElement {
  const Math = useContext(MathContext);
  const labels = useSlideInfo()?.equations ?? NO_LABELS;
  return <Math {...props} latex={equationTeX(props.latex, props.display, labels)} />;
}

/** Shared CSS for text, in the static view and the editor alike. Include it once per document. */
export const TEXT_CSS = `
.cd-block-head { position: relative; box-sizing: border-box; white-space: pre-wrap; }
.cd-block.fixed { display: flex; flex-direction: column; }
.cd-block.fixed > .cd-text { position: relative; inset: auto; flex: 1 1 auto; min-height: 0; }
.cd-block-bar { position: absolute; left: 0; top: 0; bottom: 0; width: 3pt; }
.cd-block-rule { position: absolute; left: 0; right: 0; height: 1.25pt; }
.cd-block-rule.top { top: 0; }
.cd-block-rule.bottom { bottom: 0; }
.cd-qed { position: absolute; line-height: 1; pointer-events: none; }
.cd-text { position: absolute; inset: 0; box-sizing: border-box; display: flex; flex-direction: column; overflow: visible; }
.cd-text.auto { position: relative; inset: auto; }
.cd-text.v-middle { justify-content: center; }
.cd-text.v-bottom { justify-content: flex-end; }
.cd-flow, .cd-text .ProseMirror { outline: none; white-space: pre-wrap; white-space: break-spaces; word-wrap: break-word; overflow-wrap: break-word; font-variant-ligatures: normal; font-feature-settings: normal; }
.cd-text p, .cd-text h1, .cd-text h2, .cd-text h3 { margin: 0; }
.cd-text .cd-flow > :is(p, h1, h2, h3), .cd-text .ProseMirror > :is(p, h1, h2, h3), .cd-text li > p:first-child { padding-top: var(--cd-space-before, 0); padding-bottom: var(--cd-space-after, 0); }
.cd-text h1 { font-size: 1.6em; font-weight: 700; }
.cd-text h2 { font-size: 1.3em; font-weight: 700; }
.cd-text h3 { font-size: 1.1em; font-weight: 700; }
.cd-text ul, .cd-text ol { margin: 0; padding-left: var(--cd-indent, 1.1em); list-style: none; }
.cd-text li { position: relative; }
.cd-text ul > li::before { content: var(--cd-bullet, "\\2022"); position: absolute; left: calc(-1 * var(--cd-hanging, 0.8em)); }
.cd-text ul ul > li::before { content: "\\2013"; }
.cd-text ol { counter-reset: cd-item; }
.cd-text ol > li { counter-increment: cd-item; }
.cd-text ol > li::before { content: counter(cd-item) "."; position: absolute; left: calc(-1 * var(--cd-hanging, 1.1em)); }
.cd-text u, .cd-text s { text-decoration-thickness: from-font; text-underline-position: from-font; }
.cd-text code { font-family: 'Source Code Pro', ui-monospace, monospace; font-size: 0.9em; }
.cd-text .cd-display-math, .cd-text div[data-type="display-math"] { display: block; text-align: center; margin: 0.15em 0; }
.cd-text p.cd-auto-display { text-align: center; margin: 0.15em 0; }
.cd-agenda > li { margin: 0.25em 0; }
.cd-agenda > li.other { opacity: 0.4; }
.cd-agenda.empty { color: #8a8a8a; font-style: italic; }
.cd-math-source { color: #b3261e; }
.cd-placeholder { color: #8a8a8a; pointer-events: none; }
/* What an opacity mask fades takes no clicks: the browser would ignore the mask (objects.tsx). */
.cd-masked, .cd-masked * { pointer-events: none !important; }
.cd-placeholder-edge { position: absolute; inset: 0; border: 1px dashed #a8a8a8; pointer-events: none; }
.cd-math { display: inline; }
.cd-text mjx-container[display="true"] { margin: 0.25em 0 !important; }
`;

function listStyle(n: RichNode): CSSProperties {
  const style: Record<string, string> = {};
  const indent = n.attrs?.['indent'];
  const hanging = n.attrs?.['hanging'];
  if (typeof indent === 'number') style['--cd-indent'] = `${indent}pt`;
  if (typeof hanging === 'number') style['--cd-hanging'] = `${hanging}pt`;
  if (typeof n.attrs?.['bullet'] === 'string') style['--cd-bullet'] = JSON.stringify(n.attrs['bullet']);
  return style as CSSProperties;
}

function blockStyle(n: RichNode): CSSProperties | undefined {
  const align = n.attrs?.['textAlign'];
  return typeof align === 'string' ? { textAlign: align as CSSProperties['textAlign'] } : undefined;
}

function withMark(mark: RichMark, child: ReactNode, key: number, theme: Theme): ReactElement {
  switch (mark.type) {
    case 'bold':
      return <strong key={key}>{child}</strong>;
    case 'italic':
      return <em key={key}>{child}</em>;
    case 'underline':
      return <u key={key}>{child}</u>;
    case 'strike':
      return <s key={key}>{child}</s>;
    case 'code':
      return <code key={key}>{child}</code>;
    case 'subscript':
      return <sub key={key}>{child}</sub>;
    case 'superscript':
      return <sup key={key}>{child}</sup>;
    case 'textStyle': {
      const a = mark.attrs ?? {};
      const style: CSSProperties = {};
      if (typeof a['color'] === 'string') style.color = resolveColor(theme, a['color']);
      // Text opacity fades the run (its math too); nested runs multiply.
      if (typeof a['colorOpacity'] === 'number' && a['colorOpacity'] < 1) style.opacity = a['colorOpacity'];
      if (typeof a['fontSize'] === 'string') style.fontSize = a['fontSize'];
      if (typeof a['fontFamily'] === 'string') style.fontFamily = fontStack(theme, a['fontFamily']);
      return (
        <span key={key} style={style}>
          {child}
        </span>
      );
    }
    case 'alert':
      return (
        <AlertSpan key={key} from={mark.attrs?.['from']} theme={theme}>
          {child}
        </AlertSpan>
      );
    default:
      return <span key={key}>{child}</span>;
  }
}

/** Alerted text (decision 0021): in the alert colour, from build step `from` on when given. */
function AlertSpan({ from, theme, children }: { from: unknown; theme: Theme; children: ReactNode }): ReactElement {
  const step = useSlideInfo()?.step ?? 1;
  const on = typeof from !== 'number' || step >= from;
  return (
    <span className={on ? 'cd-alert on' : 'cd-alert'} {...(typeof from === 'number' ? { 'data-from': from } : {})} style={on ? { color: alertColor(theme) } : undefined}>
      {children}
    </span>
  );
}

/** CSS font-family for a family name or theme role, with the bundled sans as fallback. */
export function fontStack(theme: Theme, family: string): string {
  return `'${resolveFont(theme, family)}', 'Source Sans 3', sans-serif`;
}

/** `cell`: inside a table cell, where an equation alone in its paragraph stays inline. */
function renderNode(n: RichNode, key: number, theme: Theme, cell = false): ReactNode {
  const children = () => n.content?.map((c, i) => renderNode(c, i, theme, cell));
  switch (n.type) {
    case 'text':
      return <Fragment key={key}>{(n.marks ?? []).reduceRight<ReactNode>((child, m, i) => withMark(m, child, i, theme), n.text ?? '')}</Fragment>;
    case 'paragraph': {
      // An equation alone in its paragraph shows as display math (decision 0020).
      const auto = cell ? null : autoDisplayMath(n);
      if (auto)
        return (
          <p key={key} className="cd-auto-display" style={blockStyle(n)}>
            <MathView latex={String(auto.attrs?.['latex'] ?? '')} display full={auto.attrs?.['full'] === true} />
          </p>
        );
      return (
        <p key={key} style={blockStyle(n)}>
          {children()}
          {!n.content?.length && <br />}
        </p>
      );
    }
    case 'heading': {
      const level = Math.min(3, Math.max(1, Number(n.attrs?.['level'] ?? 1)));
      const H = `h${level}` as 'h1' | 'h2' | 'h3';
      return (
        <H key={key} style={blockStyle(n)}>
          {children()}
        </H>
      );
    }
    case 'bulletList':
      return (
        <ul key={key} style={listStyle(n)}>
          {children()}
        </ul>
      );
    case 'orderedList': {
      const start = Number(n.attrs?.['start'] ?? 1);
      return (
        <ol key={key} style={{ ...listStyle(n), ...(start !== 1 ? { counterReset: `cd-item ${start - 1}` } : {}) }}>
          {children()}
        </ol>
      );
    }
    case 'listItem':
      return <li key={key}>{children()}</li>;
    case 'hardBreak':
      return <br key={key} />;
    case 'field':
      return <FieldView key={key} kind={String(n.attrs?.['kind'] ?? '')} />;
    case 'ref':
      return <RefView key={key} refKey={String(n.attrs?.['key'] ?? '')} kind={String(n.attrs?.['kind'] ?? 'eqref')} />;
    case 'cite':
      return <CiteView key={key} keys={citeKeys(n)} notes={citeNotes(n)} />;
    case 'inlineMath':
      return <MathView key={key} latex={String(n.attrs?.['latex'] ?? '')} display={false} full={n.attrs?.['full'] === true} />;
    case 'agenda':
      return <AgendaView key={key} />;
    case 'displayMath':
      return (
        <div key={key} className="cd-display-math">
          <MathView latex={String(n.attrs?.['latex'] ?? '')} display full={n.attrs?.['full'] === true} />
        </div>
      );
    default:
      return n.content ? <span key={key}>{children()}</span> : n.text ? n.text : null;
  }
}

/** Inline (or block) nodes rendered as in a text box; used by table cells (decimal alignment). */
export function RichNodes({ nodes }: { nodes: readonly RichNode[] }): ReactElement {
  const theme = useTheme();
  return <>{nodes.map((c, i) => renderNode(c, i, theme, true))}</>;
}

/** The rich-text content alone (used inside a text box). */
export function RichContent({ doc, cell = false }: { doc: RichNode; cell?: boolean }): ReactElement {
  const theme = useTheme();
  return <div className="cd-flow">{doc.content?.map((c, i) => renderNode(c, i, theme, cell))}</div>;
}

/** CSS for the text area of a box or shape: padding, box-level style, vertical alignment. */
/** `alert`: the object is alerted (decision 0021), so its text takes the alert colour. */
export function textAreaStyle(o: TextFields, theme: Theme = DEFAULT_THEME, alert = false): CSSProperties {
  const s = o.style;
  // Fitted text (decision 0020): CSS zoom scales the text and lets it rewrap in the same box; the
  // insets are divided by the scale so they stay the same size.
  const k = textScale(o);
  const p = o.padding;
  return {
    padding: `${p.top / k}pt ${p.right / k}pt ${p.bottom / k}pt ${p.left / k}pt`,
    ...(k !== 1 ? { zoom: k } : {}),
    fontFamily: fontStack(theme, s.fontFamily),
    fontSize: `${s.fontSize}pt`,
    color: alert ? alertColor(theme) : resolveColor(theme, s.color),
    ...(s.colorOpacity !== undefined && s.colorOpacity < 1 ? { opacity: s.colorOpacity } : {}),
    fontWeight: s.bold ? 700 : 400,
    fontStyle: s.italic ? 'italic' : 'normal',
    textAlign: s.align,
    lineHeight: s.lineHeight,
    ...(s.spaceBefore ? { '--cd-space-before': `${s.spaceBefore}pt` } : {}),
    ...(s.spaceAfter ? { '--cd-space-after': `${s.spaceAfter}pt` } : {}),
  } as CSSProperties;
}

export function textAreaClass(o: TextFields): string {
  if (o.autoHeight) return 'cd-text auto';
  return o.verticalAlign === 'top' ? 'cd-text' : `cd-text v-${o.verticalAlign}`;
}

/**
 * The positioned box element of a text box. Placed with `transform: translate()` in pt, which is
 * not snapped to whole pixels (decision 0006). `children` is the text area: static content, or the
 * editor while editing. An auto-height box takes the height of its text; the stored `height` is
 * kept in step by the editor (it is what handles, alignment and the file report).
 */
export function TextBoxFrame({ object: o, children }: { object: TextBox; children: ReactNode }): ReactElement {
  const theme = useTheme();
  const stroke = o.stroke && o.stroke.width > 0 ? o.stroke : null;
  const block = o.block;
  return (
    <div
      className={block ? `cd-object cd-textbox cd-block cd-block-${block.kind}${o.autoHeight ? '' : ' fixed'}` : 'cd-object cd-textbox'}
      data-object-id={o.id}
      data-object-type="text"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${o.width}pt`,
        ...(o.autoHeight ? {} : { height: `${o.height}pt` }),
        transform: `translate(${o.x}pt, ${o.y}pt)${o.rotation ? ` rotate(${o.rotation}deg)` : ''}`,
        transformOrigin: 'center center',
        ...(o.opacity !== 1 ? { opacity: o.opacity } : {}),
      }}
    >
      {o.gradient && <div className="cd-gradient" style={{ position: 'absolute', inset: 0, background: gradientCss(o.gradient, theme), ...(o.fillOpacity !== undefined && o.fillOpacity < 1 ? { opacity: o.fillOpacity } : {}) }} />}
      {((o.fill !== 'none' && !o.gradient) || stroke) && (
        <svg width="100%" height="100%" overflow="visible" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
          <rect
            x={0}
            y={0}
            width="100%"
            height="100%"
            fill={o.gradient ? 'none' : resolveColor(theme, o.fill)}
            {...(o.fillOpacity !== undefined && o.fillOpacity < 1 ? { fillOpacity: o.fillOpacity } : {})}
            {...(stroke
              ? { stroke: resolveColor(theme, stroke.color), strokeWidth: `${stroke.width}pt`, strokeDasharray: dashArray(stroke)?.map((d) => `${d}pt`).join(' '), ...(stroke.opacity !== undefined && stroke.opacity < 1 ? { strokeOpacity: stroke.opacity } : {}) }
              : { stroke: 'none' })}
          />
        </svg>
      )}
      {block && <BlockHead object={o} block={block} />}
      {children}
      {block?.kind === 'proof' && (
        <span className="cd-qed" aria-hidden="true" style={{ right: `${o.padding.right}pt`, bottom: `calc(${o.padding.bottom}pt + ${(o.style.lineHeight - 1) / 2 + 0.25}em)`, fontSize: `${o.style.fontSize}pt`, color: resolveColor(theme, o.style.color) }}>
          ∎
        </span>
      )}
    </div>
  );
}

const THEOREM_LIKE = new Set(['theorem', 'lemma', 'proposition', 'corollary', 'definition']);

/** A block's heading ("Theorem 2 (Title).") above its text, with the kind's rules or bar. */
function BlockHead({ object: o, block }: { object: TextBox; block: Block }): ReactElement {
  const theme = useTheme();
  const info = useSlideInfo();
  const h = blockHeading(block, info?.blocks?.get(o.id));
  const text = resolveColor(theme, o.style.color);
  // The kind's colour from the theme (decision 0023); kinds without one use the text's colour.
  const kindColor = theme.blocks[block.kind];
  const accent = kindColor && kindColor !== 'none' ? resolveColor(theme, kindColor) : text;
  const algorithm = block.kind === 'algorithm';
  const head = h.number ? `${h.name} ${h.number}` : h.name;
  return (
    <>
      {THEOREM_LIKE.has(block.kind) && <span className="cd-block-bar" style={{ background: accent }} />}
      {algorithm && <span className="cd-block-rule top" style={{ background: text }} />}
      {algorithm && <span className="cd-block-rule bottom" style={{ background: text }} />}
      <div
        className="cd-block-head"
        data-block-head={block.kind}
        style={{
          padding: `${o.padding.top}pt ${o.padding.right}pt 0 ${o.padding.left}pt`,
          fontFamily: fontStack(theme, o.style.fontFamily),
          fontSize: `${o.style.fontSize}pt`,
          lineHeight: o.style.lineHeight,
          color: accent,
          ...(algorithm ? { borderBottom: `0.75pt solid ${text}`, paddingBottom: '2pt' } : {}),
        }}
      >
        {algorithm ? (
          <>
            <b>{head}</b>
            {h.title ? ` ${h.title}` : ''}
          </>
        ) : block.kind === 'proof' || block.kind === 'example' || block.kind === 'remark' ? (
          <i>
            {head}
            {h.title ? ` (${h.title})` : ''}.
          </i>
        ) : (
          <>
            <b>{head}</b>
            {h.title ? ` (${h.title})` : ''}
            <b>.</b>
          </>
        )}
      </div>
    </>
  );
}

export function TextBoxView({ object }: { object: TextBox; size?: SlideSize }): ReactElement {
  const theme = useTheme();
  const mode = useRenderMode();
  const prompt = object.placeholder !== undefined && mode === 'edit' && isEmptyDoc(object.content);
  return (
    <TextBoxFrame object={object}>
      {prompt && <div className="cd-placeholder-edge" />}
      <div className={textAreaClass(object)} style={textAreaStyle(object, theme, object.alert)}>
        {prompt ? (
          <div className="cd-flow cd-placeholder">
            <p>{object.placeholder}</p>
          </div>
        ) : (
          <RichContent doc={object.content} />
        )}
      </div>
    </TextBoxFrame>
  );
}

/**
 * The text area of a rectangle or oval, positioned over the shape (an oval's inscribed rectangle).
 * It carries `data-text-of` rather than the object id, so the shape stays one object for hit
 * testing; `children` is the static content or the editor.
 */
export function ShapeTextFrame({ object: o, children }: { object: ShapeHost; children: ReactNode }): ReactElement {
  const a = textArea(o);
  return (
    <div
      className="cd-shape-text"
      data-text-of={o.id}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${a.width}pt`,
        height: `${a.height}pt`,
        transform: `translate(${a.x}pt, ${a.y}pt)${a.rotation ? ` rotate(${a.rotation}deg)` : ''}`,
        transformOrigin: 'center center',
        ...(o.opacity !== 1 ? { opacity: o.opacity } : {}),
      }}
    >
      {children}
    </div>
  );
}

/** A shape's text, drawn over the shape; nothing if it has none. */
export function ShapeTextView({ object }: { object: ShapeHost }): ReactElement | null {
  const theme = useTheme();
  const fields = textFields(object);
  if (!fields) return null;
  return (
    <ShapeTextFrame object={object}>
      <div className={textAreaClass(fields)} style={textAreaStyle(fields, theme, object.alert)}>
        <RichContent doc={fields.content} />
      </div>
    </ShapeTextFrame>
  );
}
