import type { ImageObject } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PictureContext, PlayMediaContext, pictureStyle } from './image.tsx';
import { SlideContent } from './slide.tsx';

const pic: ImageObject = { type: 'image', id: 'p', opacity: 1, x: 10, y: 20, width: 300, height: 150, rotation: 0, fit: 'contain', live: { path: 'figs/loss.png', frozen: false } };
const render = (resolve?: (o: ImageObject) => { url?: string; badge?: string }) => {
  const slide = <SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's', objects: [pic] }} />;
  return renderToStaticMarkup(resolve ? <PictureContext value={resolve}>{slide}</PictureContext> : slide);
};

describe('ImageView', () => {
  it('fits the image inside its box, centered', () => {
    const html = render(() => ({ url: 'combodeck://live/p/abc', badge: 'Missing' }));
    expect(html).toContain('transform:translate(10pt, 20pt)');
    expect(html).toContain('src="combodeck://live/p/abc"');
    expect(html).toContain('object-fit:contain');
    expect(html).toContain('<span class="cd-picture-badge">Missing</span>');
  });

  it('never draws a blank box: with no image it names the file', () => {
    expect(render()).toContain('<div class="cd-picture-empty">loss.png</div>');
  });
});

describe('picture fit (decision 0020)', () => {
  it('cover fills the box around the focus point; fill stretches', () => {
    expect(pictureStyle({ fit: 'cover', focus: { x: 0.5, y: 0 } })).toMatchObject({ objectFit: 'cover', objectPosition: '50% 0%' });
    expect(pictureStyle({ fit: 'fill' })).toMatchObject({ objectFit: 'fill' });
    expect(pictureStyle({})).toMatchObject({ objectFit: 'contain', objectPosition: 'center' });
  });
});

describe('videos and GIFs (decision 0026)', () => {
  const clip: ImageObject = { ...pic, id: 'v', live: undefined, src: 'assets/clip.mp4', media: { frame: 2, autoplay: true, loop: true, muted: true, controls: false } } as ImageObject;
  const gif: ImageObject = { ...pic, id: 'g', live: undefined, src: 'assets/spin.gif' } as ImageObject;
  const resolve = (o: ImageObject) => ({ url: `frame:${o.id}`, media: { url: `file:${o.id}`, kind: o.id === 'v' ? ('video' as const) : ('gif' as const) } });
  const show = (o: ImageObject, play: boolean, mode?: 'edit') =>
    renderToStaticMarkup(
      <PictureContext value={resolve}>
        <PlayMediaContext value={play}>
          <SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's', objects: [o] }} {...(mode ? { mode } : {})} />
        </PlayMediaContext>
      </PictureContext>,
    );

  it('plays in the show, with the chosen frame as its poster', () => {
    const html = show(clip, true);
    expect(html).toMatch(/<video[^>]*src="file:v"/);
    expect(html).toContain('poster="frame:v"');
    expect(html).toContain('data-media="video"');
    expect(show(gif, true)).toMatch(/<img[^>]*src="file:g"[^>]*data-media="gif"/);
  });

  it('shows its frame elsewhere, marked as media in the editor', () => {
    const html = show(clip, false);
    expect(html).not.toContain('<video');
    expect(html).toContain('src="frame:v"');
    expect(html).not.toContain('cd-picture-media');
    expect(show(clip, false, 'edit')).toContain('▶ Video');
    expect(show(gif, false, 'edit')).toContain('▶ GIF');
  });
});
