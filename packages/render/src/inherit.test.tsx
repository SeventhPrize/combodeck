import { docFromText, fieldNode, type Slide, type TextBox } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';

const size = { width: 960, height: 540 };

function box(id: string, content: TextBox['content'], extra: Partial<TextBox> = {}): TextBox {
  return {
    type: 'text',
    id,
    opacity: 1,
    x: 0,
    y: 0,
    width: 200,
    height: 40,
    rotation: 0,
    autoHeight: false,
    verticalAlign: 'top',
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    fill: 'none',
    stroke: null,
    style: { fontFamily: 'body', fontSize: 18, color: 'text', bold: false, italic: false, align: 'left', lineHeight: 1.2 },
    content,
    ...extra,
  } as TextBox;
}

const footer = box('footer', { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'p. ' }, fieldNode('slideNumber'), { type: 'text', text: '/' }, fieldNode('slideCount')] }] });
const title = box('title', docFromText(''), { placeholder: 'Click to add title' });
const master: Slide = { id: 'master', hidden: true, objects: [footer, title] };
const a: Slide = { id: 'a', parent: 'master', objects: [box('own', docFromText('Hello'))] };
const b: Slide = { id: 'b', parent: 'a', hide: ['title'], objects: [] };
const deck = { title: 'Talk', slides: [master, a, b] };

describe('SlideContent with inheritance', () => {
  it('draws inherited objects beneath own ones and honours hide lists', () => {
    const html = renderToStaticMarkup(<SlideContent slide={a} size={size} deck={deck} />);
    expect(html).toMatch(/class="cd-inherited".*data-object-id="footer".*data-object-id="title".*<\/div>.*data-object-id="own"/s);
    const hb = renderToStaticMarkup(<SlideContent slide={b} size={size} deck={deck} />);
    expect(hb).toContain('data-object-id="own"');
    expect(hb).toContain('data-object-id="footer"');
    expect(hb).not.toContain('data-object-id="title"');
  });

  it('fills fields with the frame number and count', () => {
    const html = renderToStaticMarkup(<SlideContent slide={b} size={size} deck={deck} />);
    // a and b are one frame (b is a build step of a): slide 1 of 1
    expect(html).toContain('p. <span class="cd-field" data-field="slideNumber">1</span>/<span class="cd-field" data-field="slideCount">1</span>');
    const lone = renderToStaticMarkup(<SlideContent slide={{ id: 'x', objects: [footer] }} size={size} />);
    expect(lone).toContain('data-field="slideNumber">#</span>');
  });

  it('shows placeholder prompts only in edit mode while empty', () => {
    expect(renderToStaticMarkup(<SlideContent slide={a} size={size} deck={deck} mode="edit" />)).toContain('Click to add title');
    expect(renderToStaticMarkup(<SlideContent slide={a} size={size} deck={deck} />)).not.toContain('Click to add title');
    // An empty placeholder's box is outlined (dashed) in the editor only.
    expect(renderToStaticMarkup(<SlideContent slide={a} size={size} deck={deck} mode="edit" />)).toContain('cd-placeholder-edge');
    expect(renderToStaticMarkup(<SlideContent slide={a} size={size} deck={deck} />)).not.toContain('cd-placeholder-edge');
    const filled = { ...a, objects: [box('t2', docFromText('Real title'), { placeholder: 'Click to add title' })] };
    expect(renderToStaticMarkup(<SlideContent slide={filled} size={size} mode="edit" />)).not.toContain('Click to add title');
    expect(renderToStaticMarkup(<SlideContent slide={filled} size={size} mode="edit" />)).not.toContain('cd-placeholder-edge');
  });
});
