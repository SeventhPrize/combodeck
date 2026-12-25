/**
 * In-place editing of a code listing (decision 0014): a plain textarea over the listing, in its
 * font and size, growing with its lines. Leaving it (click away, Escape) saves the source.
 */
import { CODE_LINE_HEIGHT, CODE_PADDING, codeHeight, resolveFont, type CodeObject } from '@combodeck/core';
import { useTheme } from '@combodeck/render';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { dispatch, stopEditing } from '../editor/store.ts';

export function CodeEditor({ slideId, object: o }: { slideId: string; object: CodeObject }): ReactElement {
  const theme = useTheme();
  const [text, setText] = useState(o.source);
  const ref = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(text);
  latest.current = text;
  useEffect(() => {
    ref.current?.focus();
    // Save when editing ends, however it ends.
    return () => {
      if (latest.current !== o.source) dispatch('code.set', { slide: slideId, id: o.id, source: latest.current }, { label: 'Edit code' });
    };
  }, []);
  const height = Math.max(o.height, codeHeight({ source: text, fontSize: o.fontSize }));
  return (
    <div
      className="cd-object cd-code editing"
      data-object-id={o.id}
      data-object-type="code"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${o.width}pt`,
        height: `${height}pt`,
        transform: `translate(${o.x}pt, ${o.y}pt)${o.rotation ? ` rotate(${o.rotation}deg)` : ''}`,
        transformOrigin: 'center center',
        boxSizing: 'border-box',
        background: '#fff',
        outline: '1.5px solid var(--accent, #1a73e8)',
        borderRadius: '3pt',
      }}
    >
      <textarea
        ref={ref}
        aria-label="Code"
        data-code-editor={o.id}
        spellCheck={false}
        value={text}
        wrap="off"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => stopEditing()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            stopEditing();
          } else if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            const t = e.currentTarget;
            const { selectionStart: a, selectionEnd: b } = t;
            const next = `${text.slice(0, a)}    ${text.slice(b)}`;
            setText(next);
            requestAnimationFrame(() => t.setSelectionRange(a + 4, a + 4));
          }
        }}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          boxSizing: 'border-box',
          margin: 0,
          border: 0,
          outline: 'none',
          resize: 'none',
          background: 'transparent',
          overflow: 'hidden',
          whiteSpace: 'pre',
          fontFamily: `'${resolveFont(theme, 'mono')}', 'Source Code Pro', Consolas, monospace`,
          fontSize: `${o.fontSize}pt`,
          lineHeight: CODE_LINE_HEIGHT,
          padding: `${CODE_PADDING}em`,
          tabSize: 4,
        }}
      />
    </div>
  );
}
