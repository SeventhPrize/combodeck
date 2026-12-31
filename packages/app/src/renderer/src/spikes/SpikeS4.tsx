// Spike S4: multi-page PDF export at an arbitrary page size via Chromium's printToPDF.
// Each "slide" is one page; geometry is in points, exactly as the deck model stores it.
import { useEffect, useState } from 'react';
import { renderTeX } from '../text/mathjax.ts';

interface PageSize {
  width: number;
  height: number;
}

/** 25.4 mm × 10 mm rectangle with a 0.1 mm stroke at (100 pt, 100 pt) — the M2 acceptance shape. */
const MM = 72 / 25.4;
export const TEST_RECT = { x: 100, y: 100, width: 25.4 * MM, height: 10 * MM, stroke: 0.1 * MM };

/** 4×4 checkerboard PNG drawn on a canvas (a raster image the PDF must keep as an image). */
function checkerboard(): string {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#2b6f77' : '#f2c14e';
    ctx.fillRect(x, y, 1, 1);
  }
  return c.toDataURL('image/png');
}

export function SpikeS4() {
  const [size, setSize] = useState<PageSize>({ width: 960, height: 540 });
  const [math, setMath] = useState('');
  const [png] = useState(checkerboard);

  useEffect(() => {
    void renderTeX(String.raw`\int_0^1 f(x)\,dx = \sum_{i=1}^n w_i f(x_i)`, true).then((r) => setMath(r.html));
    window.__spike = {
      setPage: (s: PageSize) => setSize(s),
      ready: () => document.querySelector('.s4-math svg') !== null,
    };
    return () => {
      delete window.__spike;
    };
  }, []);

  const page = { width: `${size.width}pt`, height: `${size.height}pt` };
  return (
    <div className="spike-s4">
      <style>{`@page { size: ${size.width}pt ${size.height}pt; margin: 0; }`}</style>
      <div className="s4-page" style={page}>
        <svg viewBox={`0 0 ${size.width} ${size.height}`} width="100%" height="100%" className="s4-svg">
          <rect
            x={TEST_RECT.x}
            y={TEST_RECT.y}
            width={TEST_RECT.width}
            height={TEST_RECT.height}
            fill="none"
            stroke="#000"
            strokeWidth={TEST_RECT.stroke}
          />
          <ellipse cx={400} cy={300} rx={80} ry={40} fill="#d8eaec" stroke="#2b6f77" strokeWidth={2} />
        </svg>
        <div className="s4-text" style={{ left: '100pt', top: '160pt' }}>
          Page 1: selectable text in Noto/Segoe at 24 pt.
        </div>
      </div>
      <div className="s4-page" style={page}>
        <div className="s4-text" style={{ left: '100pt', top: '80pt' }}>
          Page 2: display math as vector paths
        </div>
        <div className="s4-math" style={{ left: '100pt', top: '140pt' }} dangerouslySetInnerHTML={{ __html: math }} />
      </div>
      <div className="s4-page" style={page}>
        <div className="s4-text" style={{ left: '100pt', top: '80pt' }}>
          Page 3: a raster image stays an image
        </div>
        <img className="s4-img" src={png} alt="checkerboard" style={{ left: '100pt', top: '140pt' }} />
      </div>
    </div>
  );
}
