/**
 * Position and size, laid out as in Illustrator (decision 0034, seventh round): a small 9-point
 * reference picker, X over Y, W over H, and a chain that locks the aspect ratio beside W and H.
 * The Format panel adds a rotation field and the two flips below; Draw › Size shows the fields
 * alone, and Draw › Transform has the rotation field and Flip ▾.
 */
import {
  FLIPPABLE_TYPES,
  REF_POINTS,
  anchorPoint,
  boundsToBox,
  fromPt,
  isBoxObject,
  keptAspect,
  moveAnchorTo,
  normalizeAngle,
  objectBounds,
  resizeAbout,
  rotateAbout,
  toPt,
  unionBounds,
  walkObjects,
  type Box,
  type SlideObject,
  type Unit,
} from '@combodeck/core';
import type { ReactElement } from 'react';
import { dispatch, useEditor, type EditorState } from '../editor/store.ts';
import { Icon } from './icons.tsx';
import { NumberField } from './NumberField.tsx';

/** Rotation presets at 45° steps: absolute angles for one object, turns for a selection. */
const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
const TURNS = [-90, -45, 45, 90, 180] as const;

/** Decimals shown for positions and sizes. */
const DIGITS = 3;

const FLIPPABLE: ReadonlySet<string> = new Set(FLIPPABLE_TYPES);

/** The selected objects on the current slide (inside an isolated group, its selected children). */
function selectedIn(s: EditorState): SlideObject[] {
  const slide = s.deck.slides.find((x) => x.id === s.currentSlideId);
  return slide ? [...walkObjects(slide.objects)].filter((o) => s.selection.includes(o.id)) : [];
}

/** The frame the fields show and change: one box object's own box, or the bounds of the rest. */
function useFrame(slideId: string | null, objects: SlideObject[]) {
  const ref = useEditor((s) => s.refPoint);
  const only = objects.length === 1 && isBoxObject(objects[0]!) ? objects[0] : undefined;
  const box: Box | null = only
    ? { x: only.x, y: only.y, width: only.width, height: only.height, rotation: only.rotation }
    : objects.length
      ? boundsToBox(unionBounds(objects.map(objectBounds)))
      : null;
  const ids = objects.map((o) => o.id);
  const apply = (next: Box) => {
    if (!slideId || !box) return;
    if (only) dispatch('object.setFrame', { slide: slideId, id: only.id, ...next });
    else {
      const strip = (b: Box) => ({ x: b.x, y: b.y, width: b.width, height: b.height });
      dispatch('object.scale', { slide: slideId, ids, from: strip(box), to: strip(next) });
    }
  };
  return { ref, only, box, ids, apply, anchor: box ? anchorPoint(box, ref) : null };
}

/** The 9-point reference picker: which point of the frame X/Y refer to and resizing keeps fixed. */
export function RefPicker(): ReactElement {
  const ref = useEditor((s) => s.refPoint);
  return (
    <div className="ref-picker" role="radiogroup" aria-label="Reference point" title="The point that X and Y give, and that stays put when the size changes.">
      {REF_POINTS.map((p) => {
        const active = p.u === ref.u && p.v === ref.v;
        return (
          <button
            key={`${p.u},${p.v}`}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`Reference ${p.u},${p.v}`}
            className={active ? 'ref-dot active' : 'ref-dot'}
            onClick={() => useEditor.setState({ refPoint: p })}
          />
        );
      })}
    </div>
  );
}

/** The chain beside W and H: when pressed, changing one changes the other to keep the proportions. */
function LockAspect({ disabled }: { disabled: boolean }): ReactElement {
  const lock = useEditor((s) => s.lockAspect);
  return (
    <button
      type="button"
      className={lock ? 'ps-lock pressed' : 'ps-lock'}
      aria-label="Lock aspect ratio"
      aria-pressed={lock}
      disabled={disabled}
      title="Lock the aspect ratio: changing the width or the height changes the other to match."
      onClick={() => useEditor.setState({ lockAspect: !lock })}
    >
      <Icon name={lock ? 'aspect.locked' : 'aspect.unlocked'} />
    </button>
  );
}

/** X, Y, W and H with the reference picker and the lock. `suffix`: show the unit after each box. */
export function PositionSizeFields({ slideId, objects, units, suffix }: { slideId: string | null; objects: SlideObject[]; units: Unit; suffix: boolean }): ReactElement {
  const { ref, only, box, apply, anchor } = useFrame(slideId, objects);
  const lockAspect = useEditor((s) => s.lockAspect);
  const off = !box || !anchor;
  /** A regular polygon or star keeps its natural proportions (M24). */
  const aspect = only ? keptAspect(only) : null;
  const len = (pt: number) => fromPt(pt, units);
  const pt = (v: number) => toPt(v, units);
  const resize = (w: number, h: number) => box && apply(resizeAbout(box, ref, w, h));
  const unit = suffix ? { suffix: units } : {};
  const tip = (what: string) => `${what} (${units})`;
  return (
    <>
      <RefPicker />
      <NumberField className="ps-x" label="X" title={tip('Horizontal position')} digits={DIGITS} disabled={off} value={anchor ? len(anchor.x) : 0} {...unit} onCommit={(v) => box && anchor && apply(moveAnchorTo(box, ref, { x: pt(v), y: anchor.y }))} />
      <NumberField className="ps-y" label="Y" title={tip('Vertical position')} digits={DIGITS} disabled={off} value={anchor ? len(anchor.y) : 0} {...unit} onCommit={(v) => box && anchor && apply(moveAnchorTo(box, ref, { x: anchor.x, y: pt(v) }))} />
      <NumberField
        className="ps-w"
        label="W"
        title={tip('Width')}
        digits={DIGITS}
        disabled={off}
        value={box ? len(box.width) : 0}
        min={0}
        {...unit}
        onCommit={(v) => box && resize(pt(v), aspect ? pt(v) / aspect : lockAspect && box.width > 0 ? (box.height * pt(v)) / box.width : box.height)}
      />
      <NumberField
        className="ps-h"
        label="H"
        title={tip('Height')}
        digits={DIGITS}
        disabled={off}
        value={box ? len(box.height) : 0}
        min={0}
        {...unit}
        onCommit={(v) => box && resize(aspect ? pt(v) * aspect : lockAspect && box.height > 0 ? (box.width * pt(v)) / box.height : box.width, pt(v))}
      />
      <LockAspect disabled={off} />
    </>
  );
}

/**
 * The rotation field, with an angle icon for its label: one object's angle, or for a group or
 * several objects a turn by the amount typed (about the reference point).
 */
export function RotationField({ slideId, objects }: { slideId: string | null; objects: SlideObject[] }): ReactElement {
  const { ref, only, box, ids, apply, anchor } = useFrame(slideId, objects);
  const off = !slideId || !box || !anchor;
  return only ? (
    <NumberField
      className="ps-rotate"
      label="Rotation"
      title="Rotation: the angle, clockwise"
      icon={<Icon name="transform.angle" />}
      value={only.rotation ?? 0}
      suffix="°"
      presets={{ label: 'Common angles', values: ANGLES }}
      onCommit={(v) => box && apply(rotateAbout(box, ref, normalizeAngle(v)))}
    />
  ) : (
    <NumberField
      className="ps-rotate"
      label="Rotate by"
      title="Rotate by: turn the selection clockwise by this angle"
      icon={<Icon name="transform.angle" />}
      value={0}
      suffix="°"
      disabled={off}
      presets={{ label: 'Common angles', values: TURNS }}
      onCommit={(v) => v !== 0 && slideId && anchor && dispatch('object.rotate', { slide: slideId, ids, angle: v, about: anchor })}
    />
  );
}

/** Flip buttons for the panel: pressed while the one selected object is flipped that way. */
export function FlipButtons({ slideId, objects }: { slideId: string; objects: SlideObject[] }): ReactElement {
  const only = objects.length === 1 && FLIPPABLE.has(objects[0]!.type) ? (objects[0] as { flipH?: boolean; flipV?: boolean }) : undefined;
  const flip = (axis: 'horizontal' | 'vertical') =>
    dispatch('object.flip', { slide: slideId, ids: objects.map((o) => o.id), axis }, { label: axis === 'horizontal' ? 'Flip horizontal' : 'Flip vertical' });
  return (
    <div className="ps-flips" role="group" aria-label="Flip">
      <button type="button" className={only?.flipH ? 'rb rb-icon pressed' : 'rb rb-icon'} aria-pressed={only ? Boolean(only.flipH) : undefined} aria-label="Flip Horizontal" title="Flip Horizontal: mirror left and right" onClick={() => flip('horizontal')}>
        <Icon name="arrange.flipH" />
      </button>
      <button type="button" className={only?.flipV ? 'rb rb-icon pressed' : 'rb rb-icon'} aria-pressed={only ? Boolean(only.flipV) : undefined} aria-label="Flip Vertical" title="Flip Vertical: mirror top and bottom" onClick={() => flip('vertical')}>
        <Icon name="arrange.flipV" />
      </button>
    </div>
  );
}

/** The Format panel's block: position and size, then rotation and the flips. */
export function PositionSizePanel({ slideId, objects, units }: { slideId: string; objects: SlideObject[]; units: Unit }): ReactElement {
  return (
    <div className="possize possize-panel">
      <PositionSizeFields slideId={slideId} objects={objects} units={units} suffix />
      <div className="ps-rotate-row">
        <RotationField slideId={slideId} objects={objects} />
        <FlipButtons slideId={slideId} objects={objects} />
      </div>
    </div>
  );
}

/** Draw › Size: the fields for the current selection, greyed out when nothing is selected. */
export function RibbonSizeFields(): ReactElement {
  const slideId = useEditor((s) => s.currentSlideId);
  const units = useEditor((s) => s.deck.units);
  useEditor((s) => s.deck);
  useEditor((s) => s.selection);
  const objects = selectedIn(useEditor.getState());
  return (
    <div className="possize possize-ribbon">
      <PositionSizeFields slideId={slideId} objects={objects} units={units} suffix={false} />
    </div>
  );
}

/** Draw › Transform's rotation field, for the current selection. */
export function RibbonRotation(): ReactElement {
  const slideId = useEditor((s) => s.currentSlideId);
  useEditor((s) => s.deck);
  useEditor((s) => s.selection);
  const objects = selectedIn(useEditor.getState());
  return <RotationField slideId={slideId} objects={objects} />;
}
