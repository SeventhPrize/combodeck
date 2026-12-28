/**
 * The format panel: exact transform (9-point reference, document units) and style (fill, stroke,
 * arrowheads, opacity) of the selection. Every edit is a document command.
 */
import {
  ARROWHEADS,
  DASH_PRESETS,
  LINE_CAPS,
  LINE_JOINS,
  UNITS,
  canHoldText,
  childSlides,
  emptyShapeText,
  parentProblem,
  plainText,
  slideObjects,
  fromPt,
  walkObjects,
  listLayout,
  setListLayout,
  textFields,
  textScale,
  citeStyleTitle,
  textProps,
  toPt,
  type Deck,
  type Line,
  type Slide,
  type SlideObject,
  type Ellipse,
  type ImageObject,
  type LiveSource,
  type Rect,
  type Stroke,
  type TextBox,
  type TextFields,
  type TextHost,
  type Unit,
  COLUMN_ALIGNS,
  LiveTableSchema,
  TABLE_BORDERS,
  type TableBorders,
  type TableObject,
  type ReferencesObject,
  type CodeObject,
  type PathObject,
  type ShapeObject,
  cornerPathPoint,
  smoothPathPoint,
  ARROW_DIRECTIONS,
  SHAPE_DEFAULTS,
  keptAspect,
  type ConnectorObject,
  type Group as GroupObject,
  type Block,
  type BlockKind,
  BLOCK_KINDS,
  BLOCK_NAMES,
  ITALIC_BLOCKS,
  STYLE_NAME,
  styleFromObject,
  symbolTextIds,
  type SymbolInstance,
  type Gradient,
} from '@combodeck/core';
import { CODE_LANGUAGES } from '@combodeck/render';
import { mergeWatchId, refreshLiveTable, useLiveTables, type LiveTableStatus } from '../table/liveTables.ts';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { LayersPanel } from './LayersPanel.tsx';
import { CommentsPanel } from './CommentsPanel.tsx';
import { TerminalPanel } from './TerminalPanel.tsx';
import { useActivity } from '../editor/aiActivity.ts';
import { openPanel, useReview, type PanelTab } from '../editor/review.ts';
import { useAi } from '../editor/ai.ts';
import { Section } from './Section.tsx';
import { useDropdownStyle } from './dropdown.ts';
import { dispatch, isolateGroup, notify, saveNamedStyle, startEditingPoints, stopEditing, useEditor } from '../editor/store.ts';
import { appCommand, runAppCommand } from '../editor/appCommands.ts';
import { alignColumns, cellRange, formatCells, setColumnWidths, setRowHeights } from '../editor/tableCommands.ts';
import { pictureFileUrl, usePictures, type PictureStatus } from '../picture/pictures.ts';
import { mediaInfo, pictureMediaKind, type MediaInfo, type MediaKind } from '../picture/media.ts';
import { runScript, trustDeck, useLiveScripts } from '../picture/liveScripts.ts';
import { ColorPicker, OpacityRow } from './ColorPicker.tsx';
import { rememberFill, rememberStroke, rememberStrokeOpacity, restoredFill, restoredStroke } from './lastPaint.ts';
import { useTextEditor } from '../text/active.ts';
import { LatexSection } from './LatexSection.tsx';
import { format, NumberField } from './NumberField.tsx';
import { FlipButtons, PositionSizePanel } from './PositionSize.tsx';
import { Icon } from './icons.tsx';


let editCounter = 0;
/** One undo step for an edit that touches several objects. */
const editKey = () => `panel-${++editCounter}`;

/**
 * How far one click of a stroke-width arrow moves, per unit: 1 pt, as Draw › Style's outline weight
 * box steps, or the nearest round step in the other units.
 */
const STROKE_STEP: Record<Unit, number> = { pt: 1, px: 1, in: 0.01, mm: 0.25, cm: 0.025 };
/** How far one click of a list indent arrow moves, per unit. */
const INDENT_STEP: Record<Unit, number> = { pt: 1, px: 2, in: 0.02, mm: 0.4, cm: 0.04 };

function Select<T extends string>({
  label,
  value,
  options,
  labels,
  caption,
  onChange,
}: {
  label: string;
  /** Shown instead of `label` beside the list (which keeps `label` as its name). */
  caption?: string;
  value: T;
  options: readonly T[];
  /** Shown instead of the option values. */
  labels?: Partial<Record<T, string>>;
  onChange: (value: T) => void;
}): ReactElement {
  return (
    <label className="field">
      <span className="field-label wide">{caption ?? label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? o}
          </option>
        ))}
      </select>
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
  none,
  opacity,
  onOpacity,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  none?: string;
  /** The paint's opacity (fill or outline), set in the picker's Opacity row. */
  opacity?: number | undefined;
  onOpacity?: ((opacity: number, key: string) => void) | undefined;
}): ReactElement {
  return (
    <div className="field">
      <span className="field-label wide">{label}</span>
      <ColorPicker label={label} value={value} onChange={onChange} {...(none ? { none } : {})} opacity={opacity} onOpacity={onOpacity} />
    </div>
  );
}

type OutlineKind = 'none' | 'solid' | 'linear' | 'radial';
const OUTLINE_KIND_NAMES = { none: 'No outline', solid: 'Solid line', linear: 'Linear gradient', radial: 'Radial gradient' } as const;

/** Objects whose fill may be a gradient (decision 0027). */
type GradientHost = Rect | Ellipse | ShapeObject | TextBox | PathObject;
const FILL_KINDS = ['none', 'solid', 'linear', 'radial'] as const;
const FILL_KIND_NAMES = { none: 'No fill', solid: 'Solid color', linear: 'Linear gradient', radial: 'Radial gradient' } as const;

/** The fill type and, for a gradient, its direction or centre and its color stops. */
function GradientFields({ slideId, objects }: { slideId: string; objects: GradientHost[] }): ReactElement {
  const first = objects[0]!;
  const g = first.gradient;
  const set = (gradient: Gradient | null, label = 'Gradient fill') =>
    dispatch('shape.setGradient', { slide: slideId, ids: objects.map((o) => o.id), gradient }, { label });
  const kind = g ? g.kind : first.fill === 'none' ? 'none' : 'solid';
  const onKind = (k: (typeof FILL_KINDS)[number]) => {
    if (k === 'none' || k === 'solid') {
      // Drop any gradient and set the plain fill, as one undo step.
      const key = editKey();
      const label = k === 'none' ? 'No fill' : 'Solid fill';
      if (g) dispatch('shape.setGradient', { slide: slideId, ids: objects.map((o) => o.id), gradient: null }, { label, coalesceKey: key });
      // Turning the fill back on restores the colour each object had before "No fill".
      for (const o of objects) {
        if (k === 'none') rememberFill(slideId, o.id, o.fill);
        const fill = k === 'none' ? 'none' : o.fill === 'none' ? restoredFill(slideId, o.id, 'accent1') : o.fill;
        if (o.fill !== fill) dispatch('object.update', { slide: slideId, id: o.id, props: { fill } }, { label, coalesceKey: key });
      }
      return;
    }
    const from = first.fill === 'none' ? restoredFill(slideId, first.id, 'accent1') : first.fill;
    set(g ? { ...g, kind: k } : { kind: k, angle: 0, stops: [{ offset: 0, color: from }, { offset: 1, color: '#ffffff' }] });
  };
  return (
    <>
      <Select label="Fill type" value={kind} options={FILL_KINDS} labels={FILL_KIND_NAMES} onChange={onKind} />
      {g && <GradientEditor g={g} set={set} />}
    </>
  );
}

/** A gradient's direction or centre and its color stops (fill and outline gradients). */
function GradientEditor({ g, set }: { g: Gradient; set: (gradient: Gradient) => void }): ReactElement {
  const change = (patch: Partial<Gradient>) => set({ ...g, ...patch });
  const setStop = (i: number, patch: Partial<Gradient['stops'][number]>) => change({ stops: g.stops.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const addStop = () => {
    // A new stop in the middle of the widest gap, in the colour of the stop before it.
    const sorted = [...g.stops].sort((a, b) => a.offset - b.offset);
    let at = 0;
    for (let i = 1; i < sorted.length; i++) if (sorted[i]!.offset - sorted[i - 1]!.offset > sorted[at + 1]!.offset - sorted[at]!.offset) at = i - 1;
    const a = sorted[at]!;
    const b = sorted[at + 1]!;
    change({ stops: [...sorted.slice(0, at + 1), { offset: (a.offset + b.offset) / 2, color: a.color }, ...sorted.slice(at + 1)] });
  };
  return (
        <div className="gradient-fields" data-testid="gradient-fields">
          {g.kind === 'linear' ? (
            <>
              <NumberField label="Angle" title="At 0° the gradient runs from left to right. At 90° it runs from top to bottom." value={g.angle} suffix="°" onCommit={(angle) => change({ angle: ((angle % 360) + 360) % 360 })} />
            </>
          ) : (
            <>
              <div className="field-row">
                <NumberField label="Center across" value={percent(g.center?.x ?? 0.5)} suffix="%" onCommit={(x) => change({ center: { x: x / 100, y: g.center?.y ?? 0.5 } })} />
                <NumberField label="Center down" value={percent(g.center?.y ?? 0.5)} suffix="%" onCommit={(y) => change({ center: { x: g.center?.x ?? 0.5, y: y / 100 } })} />
              </div>
              <NumberField label="Radius" title="The center and the radius are measured as a share of the object's width and height." value={percent(g.radius ?? 0.5)} suffix="%" min={0.01} onCommit={(r) => change({ radius: r / 100 })} />
            </>
          )}
          {g.stops.map((s, i) => (
            <div className="gradient-stop" key={i} data-testid="gradient-stop">
              <ColorField label={`Stop ${i + 1} color`} value={s.color} onChange={(color) => setStop(i, { color })} />
              <div className="field-row">
                <NumberField label={`Stop ${i + 1} position`} value={percent(s.offset)} suffix="%" min={0} onCommit={(v) => setStop(i, { offset: Math.min(1, v / 100) })} />
                <NumberField label={`Stop ${i + 1} opacity`} value={percent(s.opacity ?? 1)} suffix="%" min={0} onCommit={(v) => setStop(i, { opacity: Math.min(1, v / 100) })} />
                <button type="button" disabled={g.stops.length <= 2} aria-label={`Remove stop ${i + 1}`} title={`Remove stop ${i + 1}`} onClick={() => change({ stops: g.stops.filter((_, j) => j !== i) })}>
                  ×
                </button>
              </div>
            </div>
          ))}
          <div className="button-row">
            <button type="button" onClick={addStop}>
              Add a color stop
            </button>
            <button type="button" onClick={() => change({ stops: [...g.stops].reverse().map((s) => ({ ...s, offset: 1 - s.offset })) })}>
              Reverse the gradient
            </button>
          </div>
        </div>
  );
}

// --- transform ---------------------------------------------------------------------------------

/** Transform of one box object, or of the bounds of a group or multi-selection. */
function BoxTransform({ slideId, objects, units }: { slideId: string; objects: SlideObject[]; units: Unit }): ReactElement {
  return (
    <Section title="Position and size">
      <PositionSizePanel slideId={slideId} objects={objects} units={units} />
    </Section>
  );
}

/** A text field that commits on Enter or blur and reverts on Escape; empty commits undefined. */
function TextField({ label, value, placeholder, onCommit }: { label: string; value: string | undefined; placeholder?: string; onCommit: (value: string | undefined) => void }): ReactElement {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  const commit = () => {
    const v = text.trim() || undefined;
    if (v !== value) onCommit(v);
  };
  return (
    <label className="field">
      <span className="field-label wide">{label}</span>
      <input
        value={text}
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setText(value ?? '');
        }}
      />
    </label>
  );
}

/** A text box as a styled block: kind, title, name and number (decision 0014). */
function BlockSection({ slideId, box }: { slideId: string; box: TextBox }): ReactElement {
  const block = box.block;
  const setBlock = (next: Block | null) => {
    const key = editKey();
    dispatch('text.setBlock', { slide: slideId, id: box.id, block: next }, { label: 'Block style', coalesceKey: key });
    // Theorem-like statements are set in italics, as amsthm's plain style does.
    const italic = next ? ITALIC_BLOCKS.has(next.kind) : false;
    const was = block ? ITALIC_BLOCKS.has(block.kind) : false;
    if (italic !== was) dispatch('object.update', { slide: slideId, id: box.id, props: { style: { ...box.style, italic } } }, { label: 'Block style', coalesceKey: key });
  };
  const patch = (p: Partial<Block>) => {
    if (!block) return;
    const next: Block = { ...block, ...p };
    for (const k of ['title', 'heading', 'number'] as const) if (next[k] === undefined) delete next[k];
    setBlock(next);
  };
  return (
    <Section className="block-section" title="Block">
      <label className="field">
        <span className="field-label wide">Style</span>
        <select
          aria-label="Block style"
          value={block?.kind ?? ''}
          onChange={(e) => {
            const kind = e.target.value as BlockKind | '';
            setBlock(kind ? { ...(block ?? {}), kind, numbered: block?.numbered ?? kind !== 'proof' } : null);
          }}
        >
          <option value="">None (plain text)</option>
          {BLOCK_KINDS.map((k) => (
            <option key={k} value={k}>
              {BLOCK_NAMES[k]}
            </option>
          ))}
        </select>
      </label>
      {block && (
        <>
          <TextField label="Title" value={block.title} placeholder={block.kind === 'algorithm' ? 'Gradient descent' : 'Cauchy–Schwarz'} onCommit={(title) => patch({ title })} />
          <TextField label="Name" value={block.heading} placeholder={BLOCK_NAMES[block.kind]} onCommit={(heading) => patch({ heading })} />
          {block.kind !== 'proof' && (
            <>
              <label className="field">
                <input type="checkbox" checked={block.numbered} onChange={(e) => patch({ numbered: e.target.checked })} /> Numbered
              </label>
              {block.numbered && <TextField label="Number" value={block.number} placeholder="automatic" onCommit={(number) => patch({ number })} />}
            </>
          )}
        </>
      )}
    </Section>
  );
}

/** A path: closed or open, straight or smooth, and its corner radii (decision 0015). */
function PathSection({ slideId, path, units }: { slideId: string; path: PathObject; units: Unit }): ReactElement {
  const editing = useEditor((s) => s.editingId === path.id && s.editPoints);
  const vertex = useEditor((s) => (s.editingId === path.id && s.editPoints ? s.pathVertex : null));
  const set = (props: Partial<PathObject>) => dispatch('object.update', { slide: slideId, id: path.id, props }, { label: 'Edit path' });
  const radii = vertex !== null ? [path.points[vertex]?.r ?? 0] : path.points.map((p) => p.r ?? 0);
  const shown = radii.every((r) => r === radii[0]) ? radii[0]! : 0;
  return (
    <Section className="path-section" title="Path">
      <label className="check">
        <input type="checkbox" checked={path.closed} onChange={(e) => set({ closed: e.target.checked })} /> Closed
      </label>
      <label className="check">
        <input type="checkbox" checked={path.smooth} onChange={(e) => set({ smooth: e.target.checked })} /> Smooth curve
      </label>
      {!path.smooth && (
        <div className="field-grid">
          <NumberField
            label={vertex !== null ? `Corner ${vertex + 1}` : 'Corners'}
            value={fromPt(shown, units)}
            suffix={units}
            min={0}
            onCommit={(v) => dispatch('path.setCorners', { slide: slideId, id: path.id, radius: toPt(v, units), ...(vertex !== null ? { indices: [vertex] } : {}) }, { label: 'Round corners' })}
          />
        </div>
      )}
      {editing && vertex !== null && !path.smooth && path.points[vertex] && (
        <div className="field-row">
          <button
            type="button"
            aria-pressed={!!(path.points[vertex]!.in || path.points[vertex]!.out)}
            onClick={() => dispatch('path.setPoints', { slide: slideId, id: path.id, points: smoothPathPoint(path.points, vertex, path.closed) }, { label: 'Smooth point' })}
          >
            Smooth point
          </button>
          <button
            type="button"
            aria-pressed={!path.points[vertex]!.in && !path.points[vertex]!.out}
            onClick={() => dispatch('path.setPoints', { slide: slideId, id: path.id, points: cornerPathPoint(path.points, vertex) }, { label: 'Corner point' })}
          >
            Corner point
          </button>
        </div>
      )}
      <button
        type="button"
        className="wide-button"
        aria-pressed={editing}
        title={editing ? undefined : path.closed ? `This path has ${path.points.length} points. Edit points moves, adds or deletes them. Double-click the path to type text in it.` : `This path has ${path.points.length} points. Double-click the path, or click Edit points, to move, add or delete them.`}
        onClick={() => (editing ? stopEditing() : startEditingPoints(path.id))}
      >
        {editing ? 'Done editing points' : 'Edit points'}
      </button>
      {/* While editing, how to edit stays in view; otherwise the button's tooltip says it. */}
      {editing && (
        <p className="muted">
          {`This path has ${path.points.length} points. Drag a point to move it. Drag a round handle to bend the curve through a smooth point; hold Alt to bend one side only. Drag a yellow handle into its corner to round that corner. Double-click the outline to add a point. Press Delete to remove the selected point.`}
        </p>
      )}
    </Section>
  );
}

const DIRECTION_NAMES: Record<(typeof ARROW_DIRECTIONS)[number], string> = { right: 'Right', left: 'Left', up: 'Up', down: 'Down' };
const SHAPE_NAMES: Record<ShapeObject['kind'], string> = { blockArrow: 'Block arrow', polygon: 'Polygon', star: 'Star' };

/** Percent shown for a share from 0 to 1. */
const percent = (v: number) => Math.round(v * 1000) / 10;

/** A preset shape's settings (decision 0019), and Edit points, which turns it into a path. */
function ShapeSection({ slideId, shape }: { slideId: string; shape: ShapeObject }): ReactElement {
  const set = (props: Partial<ShapeObject>) => dispatch('object.update', { slide: slideId, id: shape.id, props }, { label: 'Adjust shape' });
  /** Apply `props`; a regular shape's box then takes its natural proportions about its centre. */
  const setKeepingRegular = (props: Partial<ShapeObject>) => {
    const aspect = keptAspect({ ...shape, ...props });
    const height = aspect ? shape.width / aspect : shape.height;
    set(Math.abs(height - shape.height) > 1e-6 ? { ...props, height, y: shape.y + (shape.height - height) / 2 } : props);
  };
  return (
    <Section className="shape-section" title={SHAPE_NAMES[shape.kind]}>
      {/* The yellow handles on the shape set the same values as these fields. */}
      {shape.kind === 'blockArrow' && (
        <>
          <label className="field">
            <span className="field-label wide">Direction</span>
            <select aria-label="Direction" value={shape.direction ?? SHAPE_DEFAULTS.direction} onChange={(e) => set({ direction: e.target.value as ShapeObject['direction'] })}>
              {ARROW_DIRECTIONS.map((d) => (
                <option key={d} value={d}>
                  {DIRECTION_NAMES[d]}
                </option>
              ))}
            </select>
          </label>
          <div className="field-grid">
            <NumberField label="Shaft thickness" value={percent(shape.shaft ?? SHAPE_DEFAULTS.shaft)} suffix="%" min={0} onCommit={(v) => set({ shaft: Math.min(v, 100) / 100 })} />
            <NumberField label="Head length" value={percent(shape.head ?? SHAPE_DEFAULTS.head)} suffix="%" min={0} onCommit={(v) => set({ head: v / 100 })} />
          </div>
        </>
      )}
      {shape.kind !== 'blockArrow' && (
        <div className="field-grid">
          <NumberField
            label={shape.kind === 'star' ? 'Points' : 'Sides'}
            value={shape.sides ?? (shape.kind === 'star' ? SHAPE_DEFAULTS.starPoints : SHAPE_DEFAULTS.polygonSides)}
            min={3}
            step={1}
            onCommit={(v) => setKeepingRegular({ sides: Math.min(Math.round(v), 64) })}
          />
          {shape.kind === 'star' && (
            <NumberField label="Inner radius" value={percent(shape.inner ?? SHAPE_DEFAULTS.inner)} suffix="%" min={0} onCommit={(v) => set({ inner: Math.min(v, 100) / 100 })} />
          )}
        </div>
      )}
      {shape.kind !== 'blockArrow' && (
        <label className="check" title="A regular shape has equal sides and angles. It keeps its proportions when you resize it.">
          <input type="checkbox" checked={shape.regular !== false} onChange={(e) => setKeepingRegular({ regular: e.target.checked })} />
          Keep the {shape.kind === 'star' ? 'star' : 'polygon'} regular
        </label>
      )}
      <CornerField slideId={slideId} object={shape} />
      <EditPointsButton slideId={slideId} id={shape.id} what="shape" />
    </Section>
  );
}

/** Turn a shape, rectangle or oval into a path and start editing its points (as in PowerPoint). */
function EditPointsButton({ slideId, id, what }: { slideId: string; id: string; what: string }): ReactElement {
  return (
    <button
      type="button"
      className="wide-button"
      title={`Turn this ${what} into a path with points you can move. The settings above then no longer apply to it.`}
      onClick={() => {
        dispatch('object.convertToPath', { slide: slideId, ids: [id] }, { label: 'Edit points' });
        startEditingPoints(id);
      }}
    >
      Edit points
    </button>
  );
}

/** Corner rounding of a rectangle or preset shape: the yellow corner handle sets the same value. */
function CornerField({ slideId, object }: { slideId: string; object: Rect | ShapeObject }): ReactElement {
  const strokeUnit = useEditor((s) => s.strokeUnit);
  return (
    <div className="field-grid">
      <NumberField
        label="Corner radius"
        value={fromPt(object.cornerRadius, strokeUnit)}
        suffix={strokeUnit}
        min={0}
        onCommit={(v) => dispatch('object.update', { slide: slideId, id: object.id, props: { cornerRadius: toPt(v, strokeUnit) } }, { label: 'Round corners' })}
      />
    </div>
  );
}

/** A rectangle's own settings: what its yellow handle sets, and Edit points. */
function RectSection({ slideId, rect }: { slideId: string; rect: Rect }): ReactElement {
  return (
    <Section className="rect-section" title="Rectangle">
      <CornerField slideId={slideId} object={rect} />
      <EditPointsButton slideId={slideId} id={rect.id} what="rectangle" />
    </Section>
  );
}

/**
 * An oval's own settings: the ring's hole and the slice its yellow handles set (decision 0037),
 * whether it is an open arc, and Edit points. A slice from 0° to 360° is the whole oval.
 */
function OvalSection({ slideId, oval }: { slideId: string; oval: Ellipse }): ReactElement {
  const theme = useEditor((s) => s.theme);
  const set = (props: Partial<Ellipse>, label: string) => dispatch('object.update', { slide: slideId, id: oval.id, props }, { label });
  /** An open arc needs an outline to show: one in the theme's line color, with round ends. */
  const setArc = (on: boolean) => {
    if (!on) return set({ arc: undefined }, 'Closed oval');
    const stroke = oval.stroke ?? { ...theme.defaults.line, dash: 'solid' as const, cap: 'round' as const, join: 'round' as const };
    set({ arc: true, stroke }, 'Open arc');
  };
  const start = oval.startAngle ?? 0;
  const end = oval.endAngle ?? 360;
  const setSlice = (from: number, to: number) => {
    const sweep = (((to - from) % 360) + 360) % 360;
    // No sweep left is the whole oval again.
    set(sweep === 0 ? { startAngle: undefined, endAngle: undefined } : { startAngle: from, endAngle: to }, 'Oval slice');
  };
  return (
    <Section className="oval-section" title="Oval">
      <label className="check" title="Draw only the oval's outline, from the start of the slice to its end, with no fill. Set the line's width and ends under Outline.">
        <input type="checkbox" checked={oval.arc === true} onChange={(e) => setArc(e.target.checked)} /> Open arc (outline only)
      </label>
      {!oval.arc && (
        <div className="field-grid">
          <NumberField label="Hole" title="The hole in the middle, as a share of the oval's size: a ring" value={percent(oval.hole ?? 0)} suffix="%" min={0} onCommit={(v) => set({ hole: v <= 0 ? undefined : Math.min(95, v) / 100 }, 'Oval hole')} />
        </div>
      )}
      <div className="field-grid">
        <NumberField label="Slice from" title="Where the slice starts, in degrees clockwise from the right" value={start} suffix="°" onCommit={(v) => setSlice(v, end)} />
        <NumberField label="Slice to" title="Where the slice ends. From 0° to 360° is the whole oval." value={end} suffix="°" onCommit={(v) => setSlice(start, v)} />
      </div>
      <EditPointsButton slideId={slideId} id={oval.id} what="oval" />
    </Section>
  );
}

/** A connector: straight or elbow, and what its ends are attached to. */
function ConnectorSection({ slideId, connector }: { slideId: string; connector: ConnectorObject }): ReactElement {
  const end = (e: ConnectorObject['from']) => (e ? `${e.object} (${e.anchor})` : 'not attached');
  return (
    <Section className="connector-section" title="Connector">
      <Select
        label="Routing"
        value={connector.routing}
        options={['straight', 'elbow'] as const}
        onChange={(routing) => dispatch('object.update', { slide: slideId, id: connector.id, props: { routing } }, { label: 'Connector routing' })}
      />
      <p className="muted">
        From {end(connector.from)}, to {end(connector.to)}. Drag an end onto a shape to attach it.
      </p>
    </Section>
  );
}

/** A code listing: language, size and line numbers; double-click the listing to edit its source. */
function CodeSection({ slideId, code }: { slideId: string; code: CodeObject }): ReactElement {
  const set = (p: Partial<Pick<CodeObject, 'language' | 'fontSize' | 'lineNumbers'>>) => dispatch('code.set', { slide: slideId, id: code.id, ...p }, { label: 'Edit code' });
  const languages = CODE_LANGUAGES.includes(code.language) ? CODE_LANGUAGES : [code.language, ...CODE_LANGUAGES];
  return (
    <Section className="code-section" title="Code">
      {/* Double-clicking the listing edits its source. */}
      <Select label="Language" value={code.language} options={languages} onChange={(language) => set({ language })} />
      <div className="field-grid">
        <NumberField label="Size" value={code.fontSize} suffix="pt" min={1} step={1} onCommit={(fontSize) => set({ fontSize })} />
      </div>
      <label className="field">
        <input type="checkbox" checked={code.lineNumbers} onChange={(e) => set({ lineNumbers: e.target.checked })} /> Line numbers
      </label>
    </Section>
  );
}

/** The references list: its type size (the entries come from the project's bibliography). */
function ReferencesSection({ slideId, box }: { slideId: string; box: ReferencesObject }): ReactElement {
  const project = useEditor((s) => s.project);
  return (
    <Section title="References">
      <div className="field-grid">
        <NumberField label="Size" value={box.fontSize} suffix="pt" min={1} step={1} onCommit={(v) => dispatch('object.update', { slide: slideId, id: box.id, props: { fontSize: v } })} />
      </div>
      <p className="muted">
        {project?.status === 'ok' ? `From ${project.project?.bib.join(', ') || 'no .bib'} (${citeStyleTitle(project.citeStyle)}).` : 'No project bibliography: showing the copy saved with the deck.'} Cite with \cite{'{'}key{'}'} in a text box.
      </p>
    </Section>
  );
}

/**
 * A line (panel review): its start over its end in two stacks, as Position and size stacks X over
 * Y, then the angle, the flips and Reverse direction, and the length.
 */
function LineTransform({ slideId, line, units }: { slideId: string; line: Line; units: Unit }): ReactElement {
  const set = (props: Partial<Line>, label = 'Move line') => dispatch('object.update', { slide: slideId, id: line.id, props }, { label });
  const field = (key: 'x1' | 'y1' | 'x2' | 'y2', label: string, title: string) => (
    <NumberField className={`ln-${key}`} label={label} title={`${title} (${units})`} digits={3} value={fromPt(line[key], units)} suffix={units} onCommit={(v) => set({ [key]: toPt(v, units) })} />
  );
  const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
  const angle = (Math.atan2(line.y2 - line.y1, line.x2 - line.x1) * 180) / Math.PI;
  return (
    <Section title="Line">
      <div className="possize line-pos">
        {field('x1', 'X1', 'Start: horizontal position')}
        {field('y1', 'Y1', 'Start: vertical position')}
        {field('x2', 'X2', 'End: horizontal position')}
        {field('y2', 'Y2', 'End: vertical position')}
        <div className="ps-rotate-row">
          <NumberField
            className="ps-rotate"
            label="Angle"
            title="Angle: the direction from the start to the end, clockwise from the right"
            icon={<Icon name="transform.angle" />}
            value={angle}
            suffix="°"
            onCommit={(v) => {
              const r = (v * Math.PI) / 180;
              set({ x2: line.x1 + length * Math.cos(r), y2: line.y1 + length * Math.sin(r) }, 'Rotate line');
            }}
          />
          <FlipButtons slideId={slideId} objects={[line]} />
          <button
            type="button"
            className="rb rb-icon"
            aria-label="Reverse Direction"
            title="Reverse direction: swap the start and the end, so the arrowheads point the other way"
            onClick={() => set({ x1: line.x2, y1: line.y2, x2: line.x1, y2: line.y1 }, 'Reverse direction')}
          >
            <Icon name="line.reverse" />
          </button>
        </div>
        <NumberField
          className="ln-length"
          label="Length"
          title={`Length (${units}), keeping the start and the angle`}
          digits={3}
          value={fromPt(length, units)}
          suffix={units}
          min={0}
          onCommit={(v) => {
            const r = (angle * Math.PI) / 180;
            const l = toPt(v, units);
            set({ x2: line.x1 + l * Math.cos(r), y2: line.y1 + l * Math.sin(r) }, 'Line length');
          }}
        />
      </div>
    </Section>
  );
}

// --- style -------------------------------------------------------------------------------------

/**
 * The theme's named styles (decision 0023): link the selection to one, or save the look of the
 * selected object as a new style in the theme.
 */
function NamedStyleSection({ slideId, objects }: { slideId: string; objects: SlideObject[] }): ReactElement | null {
  const theme = useEditor((s) => s.theme);
  const [name, setName] = useState('');
  const styled = objects.filter((o) => o.type !== 'group' && o.type !== 'symbol');
  const first = objects[0];
  if (!first) return null;
  const opacity = (
    <div className="field-grid">
      <NumberField
        label="Opacity"
        title="How opaque the whole object is: fill, outline and text together"
        value={first.opacity * 100}
        suffix="%"
        min={0}
        onCommit={(v) => {
          const key = editKey();
          for (const o of objects) dispatch('object.update', { slide: slideId, id: o.id, props: { opacity: Math.min(100, v) / 100 } }, { label: 'Opacity', coalesceKey: key });
        }}
      />
    </div>
  );
  if (styled.length === 0) return <Section className="named-style-section" title="Style">{opacity}</Section>;
  const names = Object.keys(theme.styles);
  const linked = new Set(styled.map((o) => o.namedStyle ?? ''));
  const value = linked.size === 1 ? [...linked][0]! : '*';
  const trimmed = name.trim();
  const nameError = trimmed === '' ? null : !STYLE_NAME.test(trimmed) ? 'A style name starts with a letter and uses letters, digits, spaces, hyphens and underscores.' : null;
  const save = async () => {
    if (!trimmed || nameError) return;
    const exists = trimmed in theme.styles;
    if (await saveNamedStyle(trimmed, styleFromObject(styled[0]!))) {
      dispatch('object.applyStyle', { slide: slideId, ids: styled.map((o) => o.id), style: trimmed }, { label: 'Apply Style' });
      notify(exists ? `The style "${trimmed}" now has the look of the selected object.` : `The theme has a new style "${trimmed}", and the selected object follows it.`);
      setName('');
    }
  };
  return (
    <Section className="named-style-section" title="Style">
      {opacity}
      <label
        className="field"
        title={value !== '' && value !== '*' ? `This object follows the style "${value}". Editing the style in the theme restyles it; changing its fill, outline or text style here unlinks it.` : 'A named style from the theme gives objects the same look.'}
      >
        <span className="field-label wide">Named style</span>
        <select
          aria-label="Named style"
          value={value}
          onChange={(e) => dispatch('object.applyStyle', { slide: slideId, ids: styled.map((o) => o.id), style: e.target.value || null }, { label: e.target.value ? 'Apply Style' : 'Unlink Style' })}
        >
          {value === '*' && <option value="*">(mixed)</option>}
          <option value="">None</option>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
          {value !== '*' && value !== '' && !names.includes(value) && <option value={value}>{value} (not in the theme)</option>}
        </select>
      </label>
      {styled.length === 1 && (
        <div className="field save-style">
          <input aria-label="New style name" placeholder="New style name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void save()} />
          <button type="button" title="Save this object's look in the theme under a new name, and link the object to it." disabled={!trimmed || nameError !== null} onClick={() => void save()}>
            Save style
          </button>
        </div>
      )}
      {nameError && <p className="error-text">{nameError}</p>}
    </Section>
  );
}

/** A symbol instance (decision 0023): the symbol's name, the instance's own text, and detaching. */
function SymbolSection({ slideId, instance }: { slideId: string; instance: SymbolInstance }): ReactElement {
  const def = useEditor((s) => s.deck.symbols?.find((d) => d.id === instance.symbol));
  if (!def) {
    return (
      <Section title="Symbol">
        <p className="error-text">The deck has no symbol "{instance.symbol}". Delete this instance or restore the symbol in deck.json.</p>
      </Section>
    );
  }
  const children = [...walkObjects(def.objects)];
  const textIds = symbolTextIds(def);
  return (
    <Section className="symbol-section" title="Symbol">
      <TextField label="Symbol name" value={def.name} onCommit={(v) => v && dispatch('symbol.rename', { symbol: def.id, name: v }, { label: 'Rename Symbol' })} />
      {textIds.map((id) => {
        const child = children.find((c) => c.id === id)!;
        const own = textFields(child)?.content;
        const replaced = instance.text?.[id];
        return (
          <SymbolTextField
            key={id}
            label={`Text of ${child.name ?? id}`}
            value={plainText(replaced ?? own ?? { type: 'doc' })}
            replaced={replaced !== undefined}
            onCommit={(text) => dispatch('symbol.setText', { slide: slideId, id: instance.id, child: id, text }, { label: 'Symbol Text' })}
          />
        );
      })}
      <button type="button" className="wide-button" onClick={() => runAppCommand('symbol.detach')}>
        Detach from the symbol
      </button>
      <p className="muted">Every instance of the symbol "{def.name}" updates when the symbol is redefined (Draw › Symbols › Redefine). Text typed here belongs to this instance only.</p>
    </Section>
  );
}

/** An instance's own text for one of the symbol's text boxes; emptying it goes back to the symbol's text. */
function SymbolTextField({ label, value, replaced, onCommit }: { label: string; value: string; replaced: boolean; onCommit: (text: string | null) => void }): ReactElement {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    if (text.trim() === '') {
      if (replaced) onCommit(null);
      else setText(value);
    } else if (text !== value) onCommit(text);
  };
  return (
    <label className="field symbol-text" title="Text typed here belongs to this instance only. Empty the field to use the symbol's own text again.">
      <span className="field-label wide">{label}</span>
      <textarea aria-label={label} rows={2} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} />
    </label>
  );
}

/** Fill and outline of the selection; `part` shows only one (Draw › Style opens them in popovers). */
export function StyleSection({ slideId, objects, part }: { slideId: string; objects: SlideObject[]; part?: 'fill' | 'outline' }): ReactElement | null {
  const strokeUnit = useEditor((s) => s.strokeUnit);
  const theme = useEditor((s) => s.theme);
  // Outline opacity set with no outline is remembered, not in the deck: redraw to show it.
  const [, redraw] = useState(0);
  const DEFAULT_STROKE: Stroke = { color: 'accent1', width: 1, ...theme.defaults.shape.stroke, dash: 'solid', cap: 'butt', join: 'miter' };
  const filled = objects.filter(
    (o): o is Rect | Ellipse | ShapeObject | TextBox | PathObject | CodeObject =>
      // An open arc draws no fill (decision 0037), and like a line it keeps its outline.
      o.type === 'rect' || (o.type === 'ellipse' && !o.arc) || o.type === 'shape' || o.type === 'text' || o.type === 'path' || o.type === 'code',
  );
  const stroked = objects.filter((o) => o.type !== 'group' && o.type !== 'image' && o.type !== 'table' && o.type !== 'latex' && o.type !== 'references' && o.type !== 'symbol') as Exclude<SlideObject, { type: 'group' | 'image' | 'table' | 'latex' | 'references' | 'symbol' }>[];
  /** Objects with arrowheads: lines, connectors and open paths. */
  const lines = objects.filter((o): o is Line | ConnectorObject | PathObject => o.type === 'line' || o.type === 'connector' || (o.type === 'path' && !o.closed));
  const first = objects[0];
  if (!first) return null;

  /** Apply per-object props as one undo step. */
  const each = <T extends SlideObject>(targets: T[], props: (o: T) => Record<string, unknown>, label?: string) => {
    const key = editKey();
    for (const o of targets) dispatch('object.update', { slide: slideId, id: o.id, props: props(o) }, { coalesceKey: key, ...(label ? { label } : {}) });
  };
  const strokeOf = (o: (typeof stroked)[number]): Stroke | null => o.stroke;
  const setStroke = (patch: Partial<Stroke>) =>
    each(stroked, (o) => ({ stroke: { ...(strokeOf(o) ?? DEFAULT_STROKE), ...patch } }));

  const shownFill = filled[0]?.fill;
  const hasFill = shownFill !== undefined && (shownFill !== 'none' || (filled[0] as Partial<GradientHost>).gradient !== undefined);
  const shownStroke = stroked.length ? strokeOf(stroked[0]!) : undefined;
  const allStrokesFixed = filled.length === stroked.length; // no lines: stroke may be removed
  // Gradient outlines are drawn for the shapes that take gradient fills (not lines or text boxes).
  const strokeGradients = stroked.length > 0 && stroked.every((o) => o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape' || o.type === 'path');
  const outlineKinds = [...(allStrokesFixed ? (['none'] as const) : []), 'solid' as const, ...(strokeGradients ? (['linear', 'radial'] as const) : [])];
  const outlineKind: OutlineKind = shownStroke === null ? 'none' : shownStroke?.gradient ? shownStroke.gradient.kind : 'solid';
  const onOutlineKind = (k: OutlineKind) => {
    if (k === outlineKind) return;
    const label = k === 'none' ? 'No outline' : k === 'solid' ? 'Solid outline' : 'Gradient outline';
    each(stroked, (o) => {
      const s = strokeOf(o);
      if (k === 'none') {
        // "No outline" remembers the outline so that choosing Solid again restores it.
        rememberStroke(slideId, o.id, s);
        return { stroke: null };
      }
      const base = s ?? restoredStroke(slideId, o.id, DEFAULT_STROKE);
      const { gradient: _g, ...plain } = base;
      if (k === 'solid') return { stroke: plain };
      return { stroke: { ...plain, gradient: base.gradient ? { ...base.gradient, kind: k } : { kind: k, angle: 0, stops: [{ offset: 0, color: base.color }, { offset: 1, color: '#ffffff' }] } } };
    }, label);
  };

  return (
    <>
      {part !== 'outline' && filled.length === objects.length && shownFill !== undefined && (
        <Section title="Fill">
          {filled.every((o): o is GradientHost => o.type !== 'code') && <GradientFields slideId={slideId} objects={filled as GradientHost[]} />}
          {!(filled[0] as Partial<GradientHost>).gradient && !(shownFill === 'none' && filled.every((o) => o.type !== 'code')) && <ColorField
              label="Fill color"
              value={shownFill}
              none="No fill"
              opacity={filled[0]!.fillOpacity}
              onChange={(c) =>
                each(filled, (o) => {
                  if (c === 'none') rememberFill(slideId, o.id, o.fill);
                  return { fill: c };
                })
              }
            />}
          {/* The panel hides it with no fill; the Draw › Style popover always shows it (panel review). */}
          {(part !== undefined || hasFill) && <OpacityRow
            label="Fill"
            className="panel-opacity"
            opacity={filled[0]!.fillOpacity ?? 1}
            onOpacity={(v, key) => {
              for (const o of filled) dispatch('object.update', { slide: slideId, id: o.id, props: { fillOpacity: v >= 1 ? undefined : v } }, { label: 'Fill opacity', coalesceKey: key });
            }}
          />}
        </Section>
      )}
      {part !== 'fill' && stroked.length === objects.length && shownStroke !== undefined && (
        <Section title={lines.length === objects.length ? 'Line style' : 'Outline'}>
          {outlineKinds.length > 1 && (
            <Select label={lines.length === objects.length ? 'Line type' : 'Outline type'} value={outlineKind} options={outlineKinds} labels={OUTLINE_KIND_NAMES} onChange={onOutlineKind} />
          )}
          {shownStroke?.gradient && <GradientEditor g={shownStroke.gradient} set={(gradient) => setStroke({ gradient })} />}
          {/* Type, color, then opacity, as in Fill. */}
          {shownStroke && !shownStroke.gradient && <ColorField
            label={lines.length === objects.length ? 'Line color' : 'Outline color'}
            key="outline-color"
            value={shownStroke.color}
            onChange={(color) => setStroke({ color })}
            opacity={shownStroke.opacity}
          />}
          {/* The panel hides it with no outline; the Draw › Style popover always shows it, keeping the
              opacity for when the outline comes back (panel review). */}
          {(part !== undefined || outlineKind !== 'none') && <OpacityRow
            label={lines.length === objects.length ? 'Line' : 'Outline'}
            className="panel-opacity"
            opacity={(shownStroke ?? (stroked[0] ? restoredStroke(slideId, stroked[0].id, DEFAULT_STROKE) : null))?.opacity ?? 1}
            onOpacity={(v, key) => {
              let remembered = false;
              for (const o of stroked) {
                const s = strokeOf(o);
                if (!s) {
                  rememberStrokeOpacity(slideId, o.id, v, DEFAULT_STROKE);
                  remembered = true;
                  continue;
                }
                const { opacity: _old, ...rest } = s;
                dispatch('object.update', { slide: slideId, id: o.id, props: { stroke: v >= 1 ? rest : { ...rest, opacity: v } } }, { label: 'Outline opacity', coalesceKey: key });
              }
              if (remembered) redraw((n) => n + 1);
            }}
          />}
          {shownStroke && (
            <>
              {/* One line: Width, the value with its arrows, and the unit (panel review). */}
              <NumberField
                label="Width"
                className="stroke-width"
                value={fromPt(shownStroke.width, strokeUnit)}
                min={0}
                step={STROKE_STEP[strokeUnit]}
                onCommit={(v) => setStroke({ width: toPt(v, strokeUnit) })}
                suffix={
                  <select
                    aria-label="Stroke unit"
                    value={strokeUnit}
                    onChange={(e) => useEditor.setState({ strokeUnit: e.target.value as Unit })}
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                }
              />
              <Select
                label="Dash"
                value={Array.isArray(shownStroke.dash) ? 'custom' : shownStroke.dash}
                options={Array.isArray(shownStroke.dash) ? [...DASH_PRESETS, 'custom'] : DASH_PRESETS}
                onChange={(dash) => dash !== 'custom' && setStroke({ dash })}
              />
              <Select label="Cap" value={shownStroke.cap} options={LINE_CAPS} onChange={(cap) => setStroke({ cap })} />
              <Select label="Join" value={shownStroke.join} options={LINE_JOINS} onChange={(join) => setStroke({ join })} />
            </>
          )}
          {lines.length === objects.length && (
            <>
              <Select
                label="Start arrow"
                value={lines[0]!.startArrow}
                options={ARROWHEADS}
                onChange={(startArrow) => each(lines, () => ({ startArrow }))}
              />
              <Select
                label="End arrow"
                value={lines[0]!.endArrow}
                options={ARROWHEADS}
                onChange={(endArrow) => each(lines, () => ({ endArrow }))}
              />
              {lines.some((l) => l.startArrow !== 'none' || l.endArrow !== 'none') && (
                <NumberField
                  label="Arrowhead size"
                  value={Math.round((lines[0]!.arrowSize ?? 1) * 100)}
                  suffix="%"
                  min={10}
                  onCommit={(p) => each(lines, () => ({ arrowSize: p / 100 }))}
                />
              )}
            </>
          )}
        </Section>
      )}
    </>
  );
}

/** How text fits its box (decision 0020): `grow` is a text box's auto height. */
export type Fit = 'grow' | 'shrink' | 'fit' | 'none';
export const FIT_LABELS: Record<Fit, string> = {
  grow: 'Resize the box to fit the text',
  shrink: 'Shrink the text when it overflows',
  fit: 'Size the text to fill the box',
  none: 'Keep the text size',
};
export const fitOf = (f: TextFields): Fit => (f.autoHeight ? 'grow' : (f.autofit ?? 'none'));

/** A host's text fields; a shape without text yet shows the defaults it would get. */
export const fieldsOf = (o: TextHost): TextFields => textFields(o) ?? { ...emptyShapeText(), autoHeight: false };

/** Set how the text of each host fits its box, as one undo step (the panel's Fit and Home › Fit ▾). */
export function setFit(slideId: string, hosts: TextHost[], fit: Fit): void {
  const key = editKey();
  for (const o of hosts) {
    if (fit === 'grow' && o.type !== 'text') continue;
    const rest = fit === 'grow' ? {} : { autofit: fit === 'none' ? undefined : fit, fontScale: undefined };
    const props = o.type === 'text' ? { ...rest, autoHeight: fit === 'grow' } : textProps(o, rest);
    dispatch('object.update', { slide: slideId, id: o.id, props }, { label: 'Fit text', coalesceKey: key });
  }
}

/**
 * Text layout of text boxes and shapes: auto height (text boxes), vertical alignment, line spacing,
 * insets.
 */
const ALERT_STEPS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
const ALERT_STEP_LABELS: Record<string, string> = Object.fromEntries(ALERT_STEPS.map((s) => [s, s === '1' ? 'Every build step' : `Build step ${s} and later`]));

/** While alerted text is selected in the editor: the build step its alert starts on (decision 0021). */
function AlertStepField(): ReactElement | null {
  const editor = useTextEditor((s) => s.editor);
  useTextEditor((s) => s.tick);
  if (!editor || !editor.isActive('alert')) return null;
  const from = (editor.getAttributes('alert') as { from?: number | null }).from;
  const value = String(typeof from === 'number' ? Math.min(from, 8) : 1) as (typeof ALERT_STEPS)[number];
  return (
    <Select
      label="Alert on"
      value={value}
      options={ALERT_STEPS}
      labels={ALERT_STEP_LABELS}
      onChange={(v) => editor.chain().focus().extendMarkRange('alert').updateAttributes('alert', { from: v === '1' ? null : Number(v) }).run()}
    />
  );
}

const LINE_SPACINGS = [1, 1.15, 1.2, 1.5, 2, 2.5, 3] as const;
const PARAGRAPH_SPACES = [0, 3, 6, 12, 18, 24] as const;
/** Indent and hanging presets, in pt (shown in the panel's unit). */
const INDENT_PRESETS_PT = [0, 9, 18, 27, 36, 54] as const;

/**
 * Line spacing of the boxes, and the indent and hanging of their lists: the Format panel's Text
 * section and the ribbon's Paragraph ▾ both show these.
 */
export function ParagraphFields({ slideId, boxes, note = false }: { slideId: string; boxes: TextHost[]; note?: boolean }): ReactElement | null {
  const strokeUnit = useEditor((s) => s.strokeUnit);
  const host = boxes[0];
  if (!host) return null;
  const first = fieldsOf(host);
  const each = (patch: (f: TextFields) => Partial<TextFields>) => {
    const key = editKey();
    for (const o of boxes) {
      const { autoHeight, ...rest } = patch(fieldsOf(o));
      const props = o.type === 'text' ? { ...rest, ...(autoHeight !== undefined ? { autoHeight } : {}) } : textProps(o, rest);
      dispatch('object.update', { slide: slideId, id: o.id, props }, { coalesceKey: key });
    }
  };
  const lists = listLayout(first.content);
  const indentStep = INDENT_STEP[strokeUnit];
  const indentPresets = INDENT_PRESETS_PT.map((pt) => Math.round(fromPt(pt, strokeUnit) * 1000) / 1000);
  return (
    <>
      <div className="field-row insets">
      <NumberField
        label="Line spacing"
        value={first.style.lineHeight}
        min={0.5}
        step={0.05}
        suffix="lines"
        presets={{ label: 'Line spacing', values: LINE_SPACINGS }}
        onCommit={(lineHeight) => dispatch('text.setStyle', { slide: slideId, ids: boxes.map((o) => o.id), lineHeight })}
      />
      {/* An empty partner keeps the field as wide as the paired ones below. */}
      <span className="field" aria-hidden="true" />
      </div>
      <div className="field-row insets">
        <NumberField
          label="Before paragraph"
          value={first.style.spaceBefore ?? 0}
          suffix="pt"
          min={0}
          step={1}
          presets={{ label: 'Space before', values: PARAGRAPH_SPACES }}
          onCommit={(spaceBefore) => dispatch('text.setStyle', { slide: slideId, ids: boxes.map((o) => o.id), spaceBefore })}
        />
        <NumberField
          label="After paragraph"
          value={first.style.spaceAfter ?? 0}
          suffix="pt"
          min={0}
          step={1}
          presets={{ label: 'Space after', values: PARAGRAPH_SPACES }}
          onCommit={(spaceAfter) => dispatch('text.setStyle', { slide: slideId, ids: boxes.map((o) => o.id), spaceAfter })}
        />
      </div>
      {lists ? (
        <div className="field-row insets">
          <NumberField
            label="Indent"
            value={fromPt(lists.indent ?? first.style.fontSize * 1.1, strokeUnit)}
            suffix={strokeUnit}
            min={0}
            step={indentStep}
            presets={{ label: 'Indent', values: indentPresets }}
            onCommit={(v) => each((f) => ({ content: setListLayout(f.content, { indent: toPt(v, strokeUnit) }) }))}
          />
          <NumberField
            label="Hanging"
            value={fromPt(lists.hanging ?? first.style.fontSize * 0.8, strokeUnit)}
            suffix={strokeUnit}
            min={0}
            step={indentStep}
            presets={{ label: 'Hanging', values: indentPresets }}
            onCommit={(v) => each((f) => ({ content: setListLayout(f.content, { hanging: toPt(v, strokeUnit) }) }))}
          />
        </div>
      ) : (
        note && <p className="muted">The indent and the gap after the bullet can be set once the text has a bulleted or numbered list.</p>
      )}
    </>
  );
}

function TextSection({ slideId, boxes }: { slideId: string; boxes: TextHost[] }): ReactElement | null {
  const strokeUnit = useEditor((s) => s.strokeUnit);
  const host = boxes[0];
  if (!host) return null;
  const first = fieldsOf(host);
  const allBoxes = boxes.every((o) => o.type === 'text');
  /** Change text fields of each host, as one undo step. */
  const each = (patch: (f: TextFields) => Partial<TextFields>) => {
    const key = editKey();
    for (const o of boxes) {
      const { autoHeight, ...rest } = patch(fieldsOf(o));
      const props = o.type === 'text' ? { ...rest, ...(autoHeight !== undefined ? { autoHeight } : {}) } : textProps(o, rest);
      dispatch('object.update', { slide: slideId, id: o.id, props }, { coalesceKey: key });
    }
  };
  const pad = (side: keyof TextBox['padding'], label: string) => (
    <NumberField
      label={label}
      value={fromPt(first.padding[side], strokeUnit)}
      suffix={strokeUnit}
      min={0}
      onCommit={(v) => each((f) => ({ padding: { ...f.padding, [side]: toPt(v, strokeUnit) } }))}
    />
  );
  return (
    <Section title={allBoxes ? 'Text box' : 'Text'}>
      <AlertStepField />
      <Select
        label="Fit"
        caption={first.autofit && !first.autoHeight ? `Fit (${Math.round(textScale(first) * 100)}%)` : 'Fit'}
        value={fitOf(first)}
        options={allBoxes ? (['grow', 'shrink', 'fit', 'none'] as const) : (['shrink', 'fit', 'none'] as const)}
        labels={FIT_LABELS}
        onChange={(fit) => setFit(slideId, boxes, fit)}
      />
      {!first.autoHeight && (
        <Select
          label="Vertical align"
          value={first.verticalAlign}
          options={['top', 'middle', 'bottom'] as const}
          onChange={(verticalAlign) => each(() => ({ verticalAlign }))}
        />
      )}
      <ParagraphFields slideId={slideId} boxes={boxes} />
      <h4 className="subhead">Insets</h4>
      <div className="field-row insets">
        {pad('left', 'Left')}
        {pad('right', 'Right')}
      </div>
      <div className="field-row insets">
        {pad('top', 'Top')}
        {pad('bottom', 'Bottom')}
      </div>
      {allBoxes && boxes.length === 1 && host.type === 'text' && <PlaceholderField slideId={slideId} box={host} />}
    </Section>
  );
}

/** A text box's placeholder prompt (decision 0012): shown in the editor while the box is empty. */
function PlaceholderField({ slideId, box }: { slideId: string; box: TextBox }): ReactElement {
  const [text, setText] = useState(box.placeholder ?? '');
  useEffect(() => setText(box.placeholder ?? ''), [box.placeholder]);
  const commit = () => {
    const v = text.trim();
    if (v === (box.placeholder ?? '')) return;
    dispatch('object.update', { slide: slideId, id: box.id, props: { placeholder: v === '' ? undefined : v } });
  };
  return (
    <label className="field" title="Prompt shown while the box is empty; on a hidden slide, the slides that inherit from it click it to fill it in">
      <span className="field-label wide">Placeholder</span>
      <input
        aria-label="Placeholder prompt"
        placeholder="(none)"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setText(box.placeholder ?? '');
        }}
      />
    </label>
  );
}

/** A short name for a slide in lists: its number, a hint of its text, and whether it is hidden. */
export function slideLabel(deck: Pick<Deck, 'slides'>, slide: Slide): string {
  const index = deck.slides.indexOf(slide) + 1;
  const hint = slide.name ?? slideHint(slide);
  return `${index}${slide.hidden ? ' (hidden)' : ''}${hint ? ` · ${hint}` : ''}`;
}

/** The first line of a slide's text, shortened: what a slide without a name is called in lists. */
export function slideHint(slide: Slide): string {
  const text = slide.objects
    .map((o) => (canHoldText(o) ? plainText(textFields(o)?.content ?? { type: 'doc' }) : ''))
    .find((t) => t.trim() !== '')
    ?.trim()
    .split('\n')[0];
  return text ? (text.length > 28 ? `${text.slice(0, 27)}…` : text) : '';
}

/**
 * The slide itself (nothing selected): its name, parent, section and whether it is hidden. Which
 * inherited objects it shows, and how, is chosen in the Layers panel (panel review). Details and
 * the rarely used data merge come last.
 */
function SlideSection({ deck, slide }: { deck: Deck; slide: Slide }): ReactElement {
  const units = deck.units;
  const parents = deck.slides.filter((s) => s.id !== slide.id && parentProblem(deck, slide.id, s.id) === null);
  const parent = deck.slides.find((s) => s.id === slide.parent);
  const inheritable = parent ? slideObjects(deck, parent) : [];
  const hiddenCount = inheritable.filter((o) => (slide.hide ?? []).includes(o.id)).length;
  const children = childSlides(deck, slide.id).length;
  return (
    <section className="slide-section">
      <h2>Slide {deck.slides.indexOf(slide) + 1}</h2>
      <TextField label="Name" value={slide.name} placeholder={slideHint(slide) || '(no name)'} onCommit={(name) => dispatch('slide.rename', { id: slide.id, name: name ?? null }, { label: 'Rename Slide' })} />
      <label className="field">
        <span className="field-label wide">Parent</span>
        <select
          aria-label="Parent slide"
          value={slide.parent ?? ''}
          onChange={(e) => dispatch('slide.setParent', { id: slide.id, parent: e.target.value === '' ? null : e.target.value })}
        >
          <option value="">None</option>
          {parents.map((s) => (
            <option key={s.id} value={s.id}>
              {slideLabel(deck, s)}
            </option>
          ))}
          {slide.parent !== undefined && !parent && <option value={slide.parent}>{`${slide.parent} (missing)`}</option>}
        </select>
      </label>
      <TextField
        label="Starts section"
        value={slide.section}
        placeholder="(continues the section before)"
        onCommit={(v) => dispatch('slide.setSection', { id: slide.id, section: v ?? null })}
      />
      <label className="check" title="A hidden slide is not presented or exported; other slides can still inherit from it">
        <input type="checkbox" checked={slide.hidden === true} onChange={(e) => dispatch('slide.setHidden', { ids: [slide.id], hidden: e.target.checked })} />
        Hidden
      </label>
      {parent && (
        <>
          <p className="muted" data-testid="inherited-summary">
            {inheritable.length === 0
              ? 'The parent slide shows nothing.'
              : `Shows ${inheritable.length - hiddenCount} of the ${inheritable.length} objects from the parent slide. Choose which, and how they look, in the Layers panel.`}
          </p>
          <div className="button-row">
            <PanelButton command="slide.detach" />
          </div>
        </>
      )}
      <h4 className="subhead">Details</h4>
      <dl>
        <dt>Size</dt>
        <dd>
          {format(fromPt(deck.slideSize.width, units))} × {format(fromPt(deck.slideSize.height, units))} {units}
        </dd>
        <dt>Objects</dt>
        <dd>{slide.objects.length}</dd>
        {children > 0 && (
          <>
            <dt>Children</dt>
            <dd>{children}</dd>
          </>
        )}
        <dt>Id</dt>
        <dd>
          <code>{slide.id}</code>
        </dd>
      </dl>
      <MergeSection deck={deck} slide={slide} />
    </section>
  );
}

/**
 * Data merge (decision 0024): a template slide makes one child slide per row of a CSV/TSV file,
 * with `{{column}}` placeholders filled. The file is followed like a live table's.
 */
function MergeSection({ deck, slide }: { deck: Deck; slide: Slide }): ReactElement | null {
  const live = useLiveTables((s) => s[mergeWatchId(slide.id)]);
  if (slide.mergeRow) {
    const template = deck.slides.find((s) => s.id === slide.parent);
    return (
      <>
        <h4 className="subhead">Data merge</h4>
        <p className="muted" data-testid="merge-row">
          This slide shows row {slide.mergeRow.number} of {slide.mergeRow.total} from the data merge of {template ? slideLabel(deck, template) : 'its template'}. Edit the template slide to change every merged slide.
        </p>
      </>
    );
  }
  const choose = async () => {
    try {
      const path = await window.combodeck.table.choose();
      if (!path) return;
      const file = await window.combodeck.table.read(path);
      dispatch('slide.merge', { id: slide.id, text: file.text, source: file.path }, { label: 'Merge Data' });
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };
  if (!slide.merge) {
    return (
      <>
        <h4 className="subhead">Data merge</h4>
        <p className="muted">A data merge makes one copy of this slide for each row of a CSV or TSV file. Write {'{{column}}'} in the slide's text to show a column's value.</p>
        <div className="button-row">
          <button type="button" onClick={() => void choose()}>
            Merge data from a file
          </button>
        </div>
      </>
    );
  }
  const merge = slide.merge;
  const merged = deck.slides.filter((s) => s.parent === slide.id && s.mergeRow);
  const columns = [...new Set(merged.flatMap((s) => Object.keys(s.mergeRow!.values)))];
  const setColumn = (which: 'key' | 'copies', value: string) => dispatch('slide.merge', { id: slide.id, [which]: value === '' ? null : value }, { label: 'Merge Settings' });
  const columnSelect = (which: 'key' | 'copies', label: string, none: string) => (
    <label className="field">
      <span className="field-label wide">{label}</span>
      <select aria-label={label} value={merge[which] ?? ''} onChange={(e) => setColumn(which, e.target.value)}>
        <option value="">{none}</option>
        {[...new Set([...columns, ...(merge[which] ? [merge[which]] : [])])].map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <h4 className="subhead">Data merge</h4>
      <dl className="picture-info">
        <dt>Source</dt>
        <dd>
          <code title={live?.path ?? merge.source}>{merge.source}</code>
        </dd>
        <dt>Status</dt>
        <dd data-testid="merge-status">{live?.status === 'error' ? `Stale: ${live.message}` : MERGE_STATUS[live?.status ?? 'loading']}</dd>
        <dt>Slides</dt>
        <dd data-testid="merge-count">{merged.length}</dd>
      </dl>
      {columnSelect('key', 'Slide names from', 'Row numbers')}
      {columnSelect('copies', 'Copies from', 'One slide per row')}
      {columns.length > 0 && <p className="muted">The data has the columns {columns.map((c) => `{{${c}}}`).join(', ')}. Use {'{{#}}'} for the slide's number in the merge.</p>}
      <div className="button-row">
        <button type="button" onClick={() => refreshLiveTable(mergeWatchId(slide.id))}>
          Refresh merge
        </button>
        <button type="button" onClick={() => void choose()}>
          Change data file
        </button>
        <button type="button" onClick={() => dispatch('slide.unmerge', { id: slide.id }, { label: 'Remove Merge' })}>
          Remove merge
        </button>
      </div>
    </>
  );
}

const MERGE_STATUS: Record<LiveTableStatus, string> = {
  loading: 'Loading',
  ok: 'Up to date',
  frozen: 'Frozen',
  missing: 'The data file is missing. The merged slides show the last rows that were read.',
  unreadable: 'The data file could not be read. The merged slides show the last rows that were read.',
  unsupported: 'The data file is not a CSV or TSV file.',
  error: 'Stale',
};

export const BORDER_NAMES: Record<TableBorders, string> = { all: 'All borders', outer: 'Outside only', horizontal: 'Horizontal lines', booktabs: 'Booktabs', none: 'No borders' };

/**
 * The selected cells of a table (panel review): their columns' width and alignment, their rows'
 * height, and their own type and fill over the table style. Without a cell selected, the first.
 */
function CellSection({ table: t, units }: { table: TableObject; units: Unit }): ReactElement {
  const cursor = useEditor((s) => s.cell);
  const { r0, c0, r1, c1 } = cellRange();
  const one = r0 === r1 && c0 === c1;
  const row = Math.min(r0, t.rows.length - 1);
  const col = Math.min(c0, t.columns.length - 1);
  const column = t.columns[col]!;
  const cell = t.rows[row]?.cells[col] ?? null;
  const s = t.style;
  const where = cursor ? (one ? `Row ${row + 1}, column ${col + 1}` : `Rows ${r0 + 1}–${r1 + 1}, columns ${c0 + 1}–${c1 + 1}`) : 'Row 1, column 1 (click a cell to choose)';
  const header = (s.headerRow && row === 0) || (s.firstColumn && col === 0);
  const bold = cell?.bold ?? header;
  const italic = cell?.italic ?? false;
  return (
    <Section className="cell-section" title="Cell">
      <p className="muted" data-testid="cell-where">{where}</p>
      <div className="field-row">
        <NumberField label="Column width" value={fromPt(column.width, units)} suffix={units} min={0.01} onCommit={(v) => setColumnWidths(toPt(v, units))} />
        <NumberField label="Row height" title="The row's least height: a row whose text needs more grows to fit" value={fromPt(t.rows[row]?.height ?? 0, units)} suffix={units} min={0.01} onCommit={(v) => setRowHeights(toPt(v, units))} />
      </div>
      <Select label="Column align" value={column.align} options={COLUMN_ALIGNS} onChange={(align) => alignColumns(align)} />
      <div className="field-row cell-type">
        <NumberField label="Size" title="The type size of the selected cells" value={cell?.fontSize ?? s.fontSize} suffix="pt" min={1} step={1} onCommit={(fontSize) => formatCells({ fontSize: fontSize === s.fontSize ? null : fontSize }, 'Cell type size')} />
        <button type="button" className={bold ? 'rb rb-icon pressed' : 'rb rb-icon'} aria-pressed={bold} aria-label="Bold cells" title="Bold: the selected cells" onClick={() => formatCells({ bold: !bold === header ? null : !bold }, 'Bold cells')}>
          <b>B</b>
        </button>
        <button type="button" className={italic ? 'rb rb-icon pressed' : 'rb rb-icon'} aria-pressed={italic} aria-label="Italic cells" title="Italic: the selected cells" onClick={() => formatCells({ italic: italic ? null : true }, 'Italic cells')}>
          <i>I</i>
        </button>
      </div>
      <ColorField label="Cell text color" value={cell?.color ?? s.color} onChange={(color) => formatCells({ color: color === s.color ? null : color }, 'Cell text color')} />
      <ColorField label="Cell fill" value={cell?.fill ?? 'none'} none="No fill" onChange={(fill) => formatCells({ fill: fill === 'none' ? null : fill }, 'Cell fill')} />
    </Section>
  );
}

/** A table (decision 0013): its style, and a live table's source and settings. */
function TableSection({ slideId, table: t, units }: { slideId: string; table: TableObject; units: Unit }): ReactElement {
  const strokeUnit = useEditor((s) => s.strokeUnit);
  const live = useLiveTables((s) => s[t.id]);
  const setStyle = (patch: Record<string, unknown>) => dispatch('table.setStyle', { slide: slideId, ids: [t.id], ...patch });
  return (
    <Section title="Table">
      <label className="field">
        <span className="field-label wide">Borders</span>
        <select aria-label="Borders" value={t.style.borders} onChange={(e) => setStyle({ borders: e.target.value })}>
          {TABLE_BORDERS.map((b) => (
            <option key={b} value={b}>
              {BORDER_NAMES[b]}
            </option>
          ))}
        </select>
      </label>
      {(['headerRow', 'firstColumn', 'bandedRows'] as const).map((k) => (
        <label key={k} className="check">
          <input type="checkbox" checked={t.style[k]} onChange={(e) => setStyle({ [k]: e.target.checked })} />
          {k === 'headerRow' ? 'Header row' : k === 'firstColumn' ? 'First column' : 'Banded rows'}
        </label>
      ))}
      <NumberField label="Font size" value={t.style.fontSize} min={1} step={1} onCommit={(fontSize) => setStyle({ fontSize })} />
      <ColorField label="Text color" value={t.style.color} onChange={(color) => setStyle({ color })} />
      <ColorField label="Border color" value={t.style.borderColor} onChange={(borderColor) => setStyle({ borderColor })} />
      <NumberField label="Border width" value={fromPt(t.style.borderWidth, strokeUnit)} suffix={strokeUnit} min={0} onCommit={(v) => setStyle({ borderWidth: toPt(v, strokeUnit) })} />
      <ColorField label="Header fill" value={t.style.headerFill} none="No fill" onChange={(headerFill) => setStyle({ headerFill })} />
      {t.style.bandedRows && <ColorField label="Band fill" value={t.style.bandFill} onChange={(bandFill) => setStyle({ bandFill })} />}
      {t.live && (
        <>
          <h4 className="subhead">Live table</h4>
          <SourceRow path={live?.path ?? t.live.path} shown={t.live.path} change="table.changeSource" />
          <dl className="picture-info">
            <dt>Status</dt>
            <dd data-testid="table-status">{t.live.frozen ? 'Frozen (showing the last rows)' : live?.status === 'error' ? `Stale: ${live.message}` : TABLE_STATUS[live?.status ?? 'loading']}</dd>
          </dl>
          <div className="button-row">
            <PanelButton command="table.refresh" />
            <PanelButton command={t.live.frozen ? 'table.unfreeze' : 'table.freeze'} />
            <PanelButton command="table.makeStatic" />
          </div>
          <LiveSettings slideId={slideId} table={t} />
        </>
      )}
    </Section>
  );
}

const TABLE_STATUS: Record<LiveTableStatus, string> = {
  loading: 'Loading',
  ok: 'Up to date',
  frozen: 'Frozen',
  missing: 'Source file missing — showing the last rows',
  unreadable: 'Source could not be read — showing the last rows',
  unsupported: 'Not a CSV or TSV file',
  error: 'Stale',
};

/**
 * A live table's settings as JSON (columns by name, filter, sort, limit, missing): the same shape
 * as in the slide file, so what works here works for scripts and LLMs too (docs/format.md).
 */
function LiveSettings({ slideId, table: t }: { slideId: string; table: TableObject }): ReactElement {
  const { path: _path, frozen: _frozen, ...settings } = t.live!;
  const shown = JSON.stringify(settings, null, 2);
  const [text, setText] = useState(shown);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    if (text === shown) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
      return;
    }
    const r = LiveTableSchema.safeParse({ ...(parsed as object), path: t.live!.path, frozen: t.live!.frozen });
    if (!r.success) {
      setError(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      return;
    }
    setError(null);
    dispatch('object.update', { slide: slideId, id: t.id, props: { live: r.data } }, { label: 'Live table settings' });
  };
  return (
    <label className="field live-settings">
      <span className="field-label wide">Settings (JSON)</span>
      <textarea aria-label="Live table settings" spellCheck={false} rows={8} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} />
      {error && <span className="error-text">{error}</span>}
    </label>
  );
}

/** Crop, as percentages trimmed from each side (the canvas crop handles do the same). */
function CropFields({ slideId, picture }: { slideId: string; picture: ImageObject }): ReactElement {
  const crop = picture.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const field = (side: keyof typeof crop, label: string, short: string) => (
    <NumberField
      className={`crop-${side}`}
      label={label}
      icon={short}
      value={Math.round(crop[side] * 1000) / 10}
      suffix="%"
      min={0}
      onCommit={(v) => {
        const next = { ...crop, [side]: Math.min(v / 100, 0.98) };
        if (next.left + next.right >= 1 || next.top + next.bottom >= 1) return;
        dispatch('image.crop', { slide: slideId, id: picture.id, crop: next }, { label: 'Crop picture' });
      }}
    />
  );
  return (
    <div className="crop-grid">
      <button type="button" className="crop-button" data-command="picture.crop" title="Crop with handles on the picture: drag an edge to trim it" onClick={() => runAppCommand('picture.crop')}>
        <Icon name="picture.crop" />
        Crop
      </button>
      {field('left', 'Crop left', 'Left')}
      {field('top', 'Crop top', 'Top')}
      {field('right', 'Crop right', 'Right')}
      {field('bottom', 'Crop bottom', 'Bottom')}
    </div>
  );
}

/** A group: plain, or a clipping mask (its topmost object clips the rest). */
function GroupSection({ slideId, group }: { slideId: string; group: GroupObject }): ReactElement {
  return (
    <Section className="group-section" title="Group">
      <button type="button" className="wide-button" title="Change the objects inside the group without ungrouping them (or double-click the group)" onClick={() => isolateGroup(group.id)}>
        Edit inside the group
      </button>
      <label className="check">
        <input
          type="checkbox"
          aria-label="Clipping mask"
          checked={group.clip === true}
          disabled={group.children.length < 2}
          onChange={(e) => dispatch('group.setClip', { slide: slideId, id: group.id, clip: e.target.checked }, { label: 'Clipping mask' })}
        />{' '}
        <span title="The others show only inside the topmost object, which is not drawn.">Clipping mask</span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          aria-label="Opacity mask"
          checked={group.mask !== undefined}
          disabled={group.children.length < 2}
          onChange={(e) => dispatch('group.setMask', { slide: slideId, id: group.id, mask: e.target.checked ? {} : null }, { label: 'Opacity mask' })}
        />{' '}
        <span title="The topmost object, not drawn, fades the others: a gradient or a picture on top fades what is under it.">Opacity mask</span>
      </label>
      {group.mask ? (
        <>
          <Select
            label="The others show"
            value={group.mask.mode}
            options={['luminance', 'alpha'] as const}
            labels={{ luminance: 'Where the mask is light', alpha: 'Where the mask is opaque' }}
            onChange={(mode) => dispatch('group.setMask', { slide: slideId, id: group.id, mask: { mode } }, { label: 'Opacity mask' })}
          />
          <label className="check">
            <input
              type="checkbox"
              aria-label="Invert the mask"
              checked={group.mask.invert}
              onChange={(e) => dispatch('group.setMask', { slide: slideId, id: group.id, mask: { invert: e.target.checked } }, { label: 'Invert opacity mask' })}
            />{' '}
            Invert the mask
          </label>
        </>
      ) : null}
      {/* One line for both masks, the same whether a mask is on or not. */}
      <p className="muted">The topmost object is the mask.</p>
    </Section>
  );
}

/**
 * Where a picture or live table comes from (panel review): clicking the label or the path chooses
 * another file (Change Source); the folder icon shows the file in the file manager.
 */
function SourceRow({ path, shown, change }: { path: string; shown: string; change: string }): ReactElement {
  return (
    <div className="source-row">
      <button type="button" className="source-pick" data-command={change} title={`${path}\nClick to choose another file.`} onClick={() => runAppCommand(change)}>
        <span className="source-label">Source</span>
        <code>{shown}</code>
      </button>
      <button type="button" className="rb rb-icon" aria-label="Show in Folder" title="Show the file in its folder" onClick={() => void window.combodeck.deck.showFile(path)}>
        <Icon name="file.showFolder" />
      </button>
    </div>
  );
}

function PictureSection({ slideId, picture }: { slideId: string; picture: ImageObject }): ReactElement {
  const state = usePictures((s) => s[picture.id]);
  const live = picture.live;
  const status = live ? (live.frozen ? 'Frozen (showing the snapshot)' : STATUS_TEXT[state?.status ?? 'loading']) : 'Stored in the deck';
  const mediaKind = pictureMediaKind(picture);
  const noun = mediaKind === 'video' ? 'video' : 'picture';
  return (
    <Section title={live ? `Live ${noun}` : mediaKind === 'video' ? 'Video' : 'Picture'}>
      <SourceRow path={state?.path ?? live?.path ?? picture.src ?? ''} shown={live?.path ?? picture.src ?? '(none)'} change="picture.changeSource" />
      <dl className="picture-info">
        {picture.sourceUrl && (
          <>
            <dt>From</dt>
            <dd data-testid="picture-url">
              <code title="The web address this picture was downloaded from">{picture.sourceUrl}</code>
            </dd>
          </>
        )}
        <dt>Status</dt>
        <dd data-testid="picture-status">{status}</dd>
        {state?.message && (
          <>
            <dt>Problem</dt>
            <dd data-testid="picture-message">{state.message}</dd>
          </>
        )}
        {state?.mtimeMs && (
          <>
            <dt>Modified</dt>
            <dd>{new Date(state.mtimeMs).toLocaleString()}</dd>
          </>
        )}
      </dl>
      {live && (
        <div className="button-row">
          <PanelButton command="picture.refresh" />
          <PanelButton command={live.frozen ? 'picture.unfreeze' : 'picture.freeze'} />
          <PanelButton command="picture.makeStatic" />
        </div>
      )}
      {mediaKind && <MediaFields slideId={slideId} picture={picture} kind={mediaKind} />}
      {live && /\.pdf$/i.test(live.path) && (
        <div className="field-grid">
          <NumberField
            label="PDF page"
            value={live.page ?? 1}
            min={1}
            onCommit={(v) => dispatch('object.update', { slide: slideId, id: picture.id, props: { live: { ...live, page: Math.round(v) } } }, { label: 'PDF page' })}
          />
        </div>
      )}
      {!picture.crop && <PictureFit slideId={slideId} picture={picture} />}
      <CropFields slideId={slideId} picture={picture} />
      {live && <ScriptFields slideId={slideId} picture={picture as ImageObject & { live: LiveSource }} />}
    </Section>
  );
}

/**
 * A live picture's script (decision 0025): the command that makes its file, run with the box size
 * in its environment. It runs on Run script, or by itself in a deck the user allowed.
 */
function ScriptFields({ slideId, picture }: { slideId: string; picture: ImageObject & { live: LiveSource } }): ReactElement {
  const live = picture.live;
  const script = live.script;
  const run = useLiveScripts((s) => s.runs[picture.id]);
  const trusted = useLiveScripts((s) => s.trusted);
  const dir = useEditor((s) => s.dir);
  const setCommand = (command: string | undefined) => {
    const { script: _old, ...rest } = live;
    dispatch('object.update', { slide: slideId, id: picture.id, props: { live: command ? { ...rest, script: { ...script, command } } : rest } }, { label: 'Picture script' });
  };
  const size = `${format(picture.width / 72)} × ${format(picture.height / 72)} in`;
  return (
    <details className="script-details">
      <summary title="A command that makes the picture's file, such as a plotting script an assistant wrote">
        Script: {script ? <code>{script.command}</code> : 'none'}
      </summary>
      <TextField label="Command" value={script?.command} placeholder="python plot.py" onCommit={setCommand} />
      {script && (
        <>
          <p className="muted">
            The command runs in the folder that holds the deck and should write {live.path}. It is told the box size ({size}) in COMBODECK_WIDTH_IN and COMBODECK_HEIGHT_IN.
          </p>
          <dl className="picture-info">
            <dt>Last run</dt>
            <dd data-testid="script-status">{run ? (run.status === 'running' ? 'Running' : run.status === 'ok' ? `Finished in ${format((run.ms ?? 0) / 1000)} s` : 'Failed') : 'Not run since the deck was opened'}</dd>
          </dl>
          {run?.status === 'failed' && run.output && <pre className="script-output" data-testid="script-output">{run.output}</pre>}
          <div className="button-row">
            <button type="button" disabled={run?.status === 'running' || !dir} onClick={() => void runScript(picture.id)}>
              Run script
            </button>
          </div>
          {dir && (
            <label className="check" title="Scripts are commands from the deck's files. Allow this only for decks you trust.">
              <input type="checkbox" checked={trusted} onChange={(e) => void trustDeck(dir, e.target.checked)} />
              Run this deck's scripts by themselves when a box is resized or an input file changes
            </label>
          )}
        </>
      )}
    </details>
  );
}

/**
 * A video or animated GIF (decision 0026): how it plays in the show, and the frame that stands for
 * it in the editor, thumbnails and exports.
 */
function MediaFields({ slideId, picture, kind }: { slideId: string; picture: ImageObject; kind: MediaKind }): ReactElement {
  const pictures = usePictures();
  const url = pictureFileUrl(picture, pictures);
  const preview = useRef<HTMLVideoElement>(null);
  const [info, setInfo] = useState<MediaInfo | null>(null);
  useEffect(() => {
    setInfo(null);
    if (!url) return;
    let live = true;
    void mediaInfo(url, kind).then(
      (i) => live && setInfo(i),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [url, kind]);
  const m = picture.media;
  const set = (media: Record<string, number | boolean | null>, label: string) => dispatch('image.setMedia', { slide: slideId, id: picture.id, media }, { label });
  const seconds = (v: string | undefined): number | null | undefined => {
    if (v === undefined || v.trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const video = kind === 'video';
  const frame = m?.frame ?? 0;
  return (
    <>
      <h4 className="subhead">{video ? 'Video' : 'Animated GIF'}</h4>
      {url &&
        (video ? (
          <video ref={preview} className="media-preview" src={url} controls muted preload="metadata" data-testid="media-preview" onLoadedMetadata={(e) => (e.currentTarget.currentTime = frame)} />
        ) : (
          <img className="media-preview" src={url} alt="" data-testid="media-preview" />
        ))}
      <p className="muted" data-testid="media-info">
        {info ? `${video ? 'The video' : 'The GIF'} is ${info.duration > 0 ? `${format(info.duration)} s long` : 'of unknown length'} at ${info.width} × ${info.height} pixels.` : ' '}
        {' '}It plays in the slide show. The editor, the slide thumbnails and exports show the frame at {format(frame)} s.
      </p>
      <div className="field-grid">
        <NumberField label="Frame shown when not playing" value={frame} min={0} suffix="s" onCommit={(v) => set({ frame: v }, 'Video frame')} />
      </div>
      {video && (
        <div className="button-row">
          <button
            type="button"
            onClick={() => {
              const t = preview.current?.currentTime;
              if (t !== undefined) set({ frame: Math.round(t * 1000) / 1000 }, 'Video frame');
            }}
          >
            Show the preview's current frame when not playing
          </button>
        </div>
      )}
      {video && (
        <>
          <label className="check">
            <input type="checkbox" checked={m?.autoplay ?? true} onChange={(e) => set({ autoplay: e.target.checked }, 'Video settings')} />
            Start the video when its slide appears in the show
          </label>
          <label className="check">
            <input type="checkbox" checked={m?.loop ?? false} onChange={(e) => set({ loop: e.target.checked }, 'Video settings')} />
            Play the video again from the start when it ends
          </label>
          <label className="check">
            <input type="checkbox" checked={m?.muted ?? false} onChange={(e) => set({ muted: e.target.checked }, 'Video settings')} />
            Play the video without sound
          </label>
          <label className="check">
            <input type="checkbox" checked={m?.controls ?? false} onChange={(e) => set({ controls: e.target.checked }, 'Video settings')} />
            Show the play bar on the video in the show
          </label>
          <TextField
            label="Start at (s)"
            value={m?.start === undefined ? undefined : format(m.start)}
            placeholder="(the beginning)"
            onCommit={(v) => {
              const s = seconds(v);
              if (s !== undefined) set({ start: s }, 'Video start');
            }}
          />
          <TextField
            label="Stop at (s)"
            value={m?.end === undefined ? undefined : format(m.end)}
            placeholder="(the end)"
            onCommit={(v) => {
              const s = seconds(v);
              if (s !== undefined && s !== 0) set({ end: s }, 'Video end');
            }}
          />
        </>
      )}
    </>
  );
}

const PICTURE_FIT_LABELS: Record<ImageObject['fit'], string> = {
  contain: 'Show the whole picture',
  cover: 'Fill the box and trim the edges',
  fill: 'Stretch the picture to the box',
};

/** How an uncropped picture fills its box, and which part stays in view (decision 0020). */
function PictureFit({ slideId, picture }: { slideId: string; picture: ImageObject }): ReactElement {
  const set = (props: Partial<ImageObject>, label: string) => dispatch('object.update', { slide: slideId, id: picture.id, props }, { label });
  const focus = picture.focus ?? { x: 0.5, y: 0.5 };
  return (
    <div className="field-grid picture-fit">
      <Select label="Fit" value={picture.fit} options={['contain', 'cover', 'fill'] as const} labels={PICTURE_FIT_LABELS} onChange={(fit) => set({ fit }, 'Picture fit')} />
      {picture.fit === 'cover' && (
        <div className="field-row">
          <NumberField label="Keep in view across" value={Math.round(focus.x * 100)} min={0} suffix="%" onCommit={(v) => set({ focus: { ...focus, x: Math.min(1, Math.max(0, v / 100)) } }, 'Picture focus')} />
          <NumberField label="Keep in view down" value={Math.round(focus.y * 100)} min={0} suffix="%" onCommit={(v) => set({ focus: { ...focus, y: Math.min(1, Math.max(0, v / 100)) } }, 'Picture focus')} />
        </div>
      )}
    </div>
  );
}

const STATUS_TEXT: Record<PictureStatus, string> = {
  loading: 'Loading',
  ok: 'Up to date',
  frozen: 'Frozen',
  missing: 'Source file missing — showing the last good version',
  unreadable: 'Source could not be read — showing the last good version',
  unsupported: 'Unsupported file type',
};

function PanelButton({ command }: { command: string }): ReactElement {
  const c = appCommand(command);
  return (
    <button type="button" data-command={command} onClick={() => runAppCommand(command)}>
      {c.title}
    </button>
  );
}

const TYPE_NAMES: Record<SlideObject['type'], string> = {
  rect: 'Rectangle',
  ellipse: 'Oval',
  shape: 'Shape',
  text: 'Text box',
  image: 'Picture',
  line: 'Line',
  group: 'Group',
  table: 'Table',
  latex: 'LaTeX box',
  references: 'References',
  code: 'Code',
  path: 'Path',
  connector: 'Connector',
  symbol: 'Symbol',
};

export function PropertiesPanel(): ReactElement {
  const chosen = useReview((s) => s.panelTab);
  const aiOn = useAi((s) => s.on);
  // The Terminal tab shows only while AI features are on (decision 0050 §5).
  const pane: PanelTab = chosen === 'terminal' && !aiOn ? 'format' : chosen;
  // The AI color (decision 0050): the Terminal tab while the assistant works, the Comments tab
  // while AI items wait unseen, and a pulse on both when it finishes.
  const busy = useActivity((s) => s.busy);
  const unseen = useActivity((s) => s.unseen);
  const pulse = useActivity((s) => s.pulse);
  const waiting = useEditor((s) => (s.deck.changes?.length ?? 0) + s.deck.slides.reduce((n, sl) => n + (sl.comments?.filter((c) => !c.resolved).length ?? 0), 0));
  const tab = (id: PanelTab, label: string, extra: { ai?: boolean; pulse?: number; badge?: number; title?: string } = {}) => (
    <button
      type="button"
      role="tab"
      aria-selected={pane === id}
      className={extra.ai ? 'ai' : undefined}
      title={extra.title}
      onClick={() => openPanel(id)}
    >
      {label}
      {extra.badge ? (
        <span className="tab-count">({extra.badge})</span>
      ) : null}
      {extra.pulse ? <span key={extra.pulse} className="tab-pulse" aria-hidden /> : null}
    </button>
  );
  return (
    <aside className={pane === 'terminal' ? 'properties with-terminal' : 'properties'} aria-label="Properties">
      <div className="pane-tabs" role="tablist">
        {tab('format', 'Format')}
        {tab('layers', 'Layers')}
        {tab('comments', 'Comments', {
          ai: unseen > 0,
          pulse: pulse.comments,
          badge: waiting,
          title: unseen > 0 ? 'New replies or changes from the AI assistant are waiting here' : 'Open comments and changes waiting for review',
        })}
        {aiOn && tab('terminal', 'Terminal', { ai: busy, pulse: pulse.terminal, ...(busy ? { title: 'The AI assistant is working' } : {}) })}
      </div>
      {pane === 'format' && <FormatPane />}
      {pane === 'layers' && <LayersPanel />}
      {pane === 'comments' && <CommentsPanel />}
      {pane === 'terminal' && <TerminalPanel />}
    </aside>
  );
}

function FormatPane(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const slideId = useEditor((s) => s.currentSlideId);
  const selection = useEditor((s) => s.selection);
  const slide = deck.slides.find((s) => s.id === slideId);
  // Inside an isolated group the selection is some of its children (decision 0019).
  const selected = slide ? [...walkObjects(slide.objects)].filter((o) => selection.includes(o.id)) : [];
  const units = deck.units;
  const only = selected.length === 1 ? selected[0] : undefined;
  const allText = selected.length > 0 && selected.every((o) => o.type === 'text');
  return (
    <>
      {slide && selected.length > 0 ? (
        <>
          <h2>
            {only ? TYPE_NAMES[only.type] : `${selected.length} objects`}{' '}
            {only && <span className="muted">{only.name ?? only.id}</span>}
          </h2>
          {only?.type === 'line' ? (
            <LineTransform slideId={slide.id} line={only} units={units} />
          ) : (
            <BoxTransform slideId={slide.id} objects={selected} units={units} />
          )}
          {/*
            Order (panel review): position and size; the object's own settings, which only the
            panel has (what the yellow handles set); its style; then fill and outline. A text box's
            Style comes before its long Text box section.
          */}
          {allText && <NamedStyleSection slideId={slide.id} objects={selected} />}
          {allText && <TextSection slideId={slide.id} boxes={selected.filter(canHoldText)} />}
          {only?.type === 'text' && <BlockSection slideId={slide.id} box={only} />}
          {only?.type === 'rect' && <RectSection slideId={slide.id} rect={only} />}
          {only?.type === 'ellipse' && <OvalSection slideId={slide.id} oval={only} />}
          {only?.type === 'shape' && <ShapeSection slideId={slide.id} shape={only} />}
          {only?.type === 'path' && <PathSection slideId={slide.id} path={only} units={units} />}
          {only?.type === 'connector' && <ConnectorSection slideId={slide.id} connector={only} />}
          {only?.type === 'image' && <PictureSection slideId={slide.id} picture={only} />}
          {only?.type === 'group' && <GroupSection slideId={slide.id} group={only} />}
          {only?.type === 'table' && <TableSection slideId={slide.id} table={only} units={units} />}
          {only?.type === 'table' && <CellSection table={only} units={units} />}
          {only?.type === 'latex' && <LatexSection slideId={slide.id} box={only} />}
          {only?.type === 'references' && <ReferencesSection slideId={slide.id} box={only} />}
          {only?.type === 'code' && <CodeSection slideId={slide.id} code={only} />}
          {only?.type === 'symbol' && <SymbolSection slideId={slide.id} instance={only} />}
          {!allText && <NamedStyleSection slideId={slide.id} objects={selected} />}
          <StyleSection slideId={slide.id} objects={selected} />
          {/* A shape's text options come after its fill and outline. */}
          {selected.every((o) => canHoldText(o)) && !selected.every((o) => o.type === 'text') && (
            <TextSection slideId={slide.id} boxes={selected.filter(canHoldText)} />
          )}
        </>
      ) : slide ? (
        <SlideSection deck={deck} slide={slide} />
      ) : (
        <section>
          <h2>Slide</h2>
          <p className="muted">No slide.</p>
        </section>
      )}
    </>
  );
}

