/**
 * Code listings (decision 0014): plain source highlighted with highlight.js into static HTML, so a
 * listing looks the same in the editor, thumbnails and export. Lines never wrap.
 */
import { CODE_LINE_HEIGHT, CODE_PADDING, CODE_TOKENS, codeLines, resolveColor, resolveFont, type CodeObject } from '@combodeck/core';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import go from 'highlight.js/lib/languages/go';
import haskell from 'highlight.js/lib/languages/haskell';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import julia from 'highlight.js/lib/languages/julia';
import kotlin from 'highlight.js/lib/languages/kotlin';
import latex from 'highlight.js/lib/languages/latex';
import markdown from 'highlight.js/lib/languages/markdown';
import matlab from 'highlight.js/lib/languages/matlab';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import rust from 'highlight.js/lib/languages/rust';
import scala from 'highlight.js/lib/languages/scala';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import yaml from 'highlight.js/lib/languages/yaml';
import { useMemo, type ReactElement } from 'react';
import { useTheme } from './theme.tsx';

const LANGUAGES = { plaintext, python, julia, r, matlab, cpp, c, csharp, java, kotlin, scala, rust, go, haskell, javascript, typescript, bash, sql, latex, json, yaml, markdown };
for (const [name, lang] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, lang);

/** Language names a listing may use (highlight.js names; aliases such as `py` work too). */
export const CODE_LANGUAGES: readonly string[] = Object.keys(LANGUAGES);

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Highlighted HTML for `source` (escaped plain text for an unknown language). */
export function highlightCode(source: string, language: string): string {
  const text = codeLines(source).join('\n');
  if (!hljs.getLanguage(language)) return escape(text);
  return hljs.highlight(text, { language, ignoreIllegals: true }).value;
}

export function CodeView({ object: o }: { object: CodeObject }): ReactElement {
  const theme = useTheme();
  const html = useMemo(() => highlightCode(o.source, o.language), [o.source, o.language]);
  const lines = codeLines(o.source).length;
  const stroke = o.stroke && o.stroke.width > 0 ? o.stroke : null;
  return (
    <div
      className="cd-object cd-code"
      data-object-id={o.id}
      data-object-type="code"
      data-language={o.language}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${o.width}pt`,
        height: `${o.height}pt`,
        transform: `translate(${o.x}pt, ${o.y}pt)${o.rotation ? ` rotate(${o.rotation}deg)` : ''}`,
        transformOrigin: 'center center',
        boxSizing: 'border-box',
        overflow: 'hidden',
        background: o.fill === 'none' ? undefined : faded(resolveColor(theme, o.fill), o.fillOpacity),
        ...(stroke ? { outline: `${stroke.width}pt solid ${faded(resolveColor(theme, stroke.color), stroke.opacity)}`, outlineOffset: `-${stroke.width / 2}pt` } : {}),
        borderRadius: '3pt',
        fontFamily: `'${resolveFont(theme, 'mono')}', 'Source Code Pro', Consolas, monospace`,
        fontSize: `${o.fontSize}pt`,
        lineHeight: CODE_LINE_HEIGHT,
        padding: `${CODE_PADDING}em`,
        color: resolveColor(theme, 'text'),
        display: 'flex',
        gap: '1em',
        // Token colours from the theme (decision 0023).
        ...Object.fromEntries(CODE_TOKENS.map((t) => [`--cd-code-${t}`, resolveColor(theme, theme.code[t])])),
        ...(o.opacity !== 1 ? { opacity: o.opacity } : {}),
      }}
    >
      {o.lineNumbers && (
        <pre className="cd-code-gutter" aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
        </pre>
      )}
      <pre className="cd-code-text">
        {/* highlight.js escapes the source; its output is spans of known classes. */}
        <code dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
    </div>
  );
}

/** Listing layout and token colours (the theme's `code` colours; a light, GitHub-like palette by default). */
export const CODE_CSS = `
.cd-code pre { margin: 0; font: inherit; white-space: pre; tab-size: 4; }
.cd-code-gutter { text-align: right; opacity: 0.45; user-select: none; }
.cd-code-text { flex: 1 1 auto; min-width: 0; }
.cd-code .hljs-keyword, .cd-code .hljs-selector-tag, .cd-code .hljs-doctag { color: var(--cd-code-keyword, #cf222e); }
.cd-code .hljs-string, .cd-code .hljs-regexp, .cd-code .hljs-template-tag { color: var(--cd-code-string, #0a3069); }
.cd-code .hljs-number, .cd-code .hljs-literal, .cd-code .hljs-symbol, .cd-code .hljs-variable.constant_, .cd-code .hljs-attr, .cd-code .hljs-meta { color: var(--cd-code-number, #0550ae); }
.cd-code .hljs-comment, .cd-code .hljs-quote { color: var(--cd-code-comment, #6e7781); font-style: italic; }
.cd-code .hljs-title, .cd-code .hljs-title.function_, .cd-code .hljs-section { color: var(--cd-code-function, #8250df); }
.cd-code .hljs-built_in, .cd-code .hljs-type, .cd-code .hljs-title.class_ { color: var(--cd-code-type, #953800); }
.cd-code .hljs-variable, .cd-code .hljs-template-variable, .cd-code .hljs-params { color: inherit; }
.cd-code .hljs-emphasis { font-style: italic; }
.cd-code .hljs-strong { font-weight: 700; }
`;

/** A CSS colour at an opacity (fill and outline opacity of a listing). */
function faded(color: string, opacity: number | undefined): string {
  return opacity === undefined || opacity >= 1 ? color : `color-mix(in srgb, ${color} ${Math.round(opacity * 1000) / 10}%, transparent)`;
}
