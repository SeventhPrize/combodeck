// Spike S1: a TipTap text box on a zoomable, rotatable slide.
// Compares hosting the editor as an HTML overlay vs inside an SVG <foreignObject>.
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';
import { charTargets, checkCaret, hitTest, targetPoint, type CharTarget } from './harness.ts';

type Host = 'overlay' | 'foreignObject';
interface View {
  host: Host;
  zoom: number;
  rotation: number;
}

/** Slide and box geometry in points, matching the deck model. */
const SLIDE = { width: 960, height: 540 };
const BOX = { x: 120, y: 90, width: 560, height: 300 };
const CONTENT =
  '<p>ComboDeck spike S1: the quick brown fox jumps over the lazy dog.</p>' +
  '<ul><li><p>First bullet with <strong>bold</strong> and <em>italic</em> text</p></li>' +
  '<li><p>Second bullet, a little longer so that it wraps onto another line</p></li></ul>';

function TextBoxEditor() {
  const editor = useEditor({ extensions: [StarterKit], content: CONTENT });
  return <EditorContent editor={editor} />;
}

export function SpikeS1() {
  const [view, setView] = useState<View>({ host: 'overlay', zoom: 1, rotation: 0 });
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.__spike = {
      setView: (v: View) => setView(v),
      targets: (max: number): CharTarget[] => {
        const root = document.querySelector('.ProseMirror');
        const stage = stageRef.current;
        if (!root || !stage) return [];
        return charTargets(root, stage.getBoundingClientRect(), max);
      },
      check: (id: number) => checkCaret(id),
      point: (id: number) => targetPoint(id),
      hitTest: (targets: CharTarget[]) => hitTest(targets),
      scrollToBox: () => {
        document.querySelector('.textbox')?.scrollIntoView({ block: 'center', inline: 'center' });
      },
    };
    return () => {
      delete window.__spike;
    };
  }, []);

  const cx = BOX.x + BOX.width / 2;
  const cy = BOX.y + BOX.height / 2;

  return (
    <div className="spike-s1">
      <div className="spike-toolbar">
        <strong>Spike S1</strong>
        <label>
          Host{' '}
          <select value={view.host} onChange={(e) => setView({ ...view, host: e.target.value as Host })}>
            <option value="overlay">HTML overlay</option>
            <option value="foreignObject">SVG foreignObject</option>
          </select>
        </label>
        <label>
          Zoom{' '}
          <select value={view.zoom} onChange={(e) => setView({ ...view, zoom: Number(e.target.value) })}>
            {[0.37, 0.5, 1, 2, 3].map((z) => (
              <option key={z} value={z}>
                {Math.round(z * 100)}%
              </option>
            ))}
          </select>
        </label>
        <label>
          Rotation{' '}
          <input
            type="number"
            value={view.rotation}
            step={5}
            onChange={(e) => setView({ ...view, rotation: Number(e.target.value) })}
          />
          °
        </label>
      </div>
      <div className="spike-stage" ref={stageRef}>
        <div className="spike-sizer" style={{ width: `${SLIDE.width * view.zoom}pt`, height: `${SLIDE.height * view.zoom}pt` }}>
          <div
            className="spike-slide"
            style={{ width: `${SLIDE.width}pt`, height: `${SLIDE.height}pt`, transform: `scale(${view.zoom})` }}
          >
            <svg viewBox={`0 0 ${SLIDE.width} ${SLIDE.height}`} width="100%" height="100%" className="spike-slide-svg">
              <rect width={SLIDE.width} height={SLIDE.height} fill="#fff" />
              <rect x={720} y={120} width={180} height={120} rx={12} fill="#d8eaec" stroke="#2b6f77" strokeWidth={2} />
              {view.host === 'foreignObject' && (
                <g transform={`rotate(${view.rotation} ${cx} ${cy})`}>
                  <foreignObject x={BOX.x} y={BOX.y} width={BOX.width} height={BOX.height}>
                    {/* Inside foreignObject, CSS px are SVG user units (= points here). */}
                    <div className="textbox textbox-fo">
                      <TextBoxEditor key="fo" />
                    </div>
                  </foreignObject>
                </g>
              )}
            </svg>
            {view.host === 'overlay' && (
              <div
                className="textbox textbox-overlay"
                style={{
                  left: `${BOX.x}pt`,
                  top: `${BOX.y}pt`,
                  width: `${BOX.width}pt`,
                  height: `${BOX.height}pt`,
                  transform: `rotate(${view.rotation}deg)`,
                }}
              >
                <TextBoxEditor key="overlay" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
