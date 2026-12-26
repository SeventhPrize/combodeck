/**
 * Illustrator-style drawing commands (decision 0027): pathfinder, outline stroke, opacity masks and
 * recolor. Each runs a document command on the selection.
 */
import { isFillShape, walkObjects, type PathfinderOp, type SlideObject } from '@combodeck/core';
import { dispatch, select, useEditor, type EditorState } from './store.ts';

/** The selected objects on the current slide (inside an isolated group, its selected children). */
export function selectedObjects(s: EditorState = useEditor.getState()): SlideObject[] {
  const slide = s.deck.slides.find((x) => x.id === s.currentSlideId);
  return slide ? [...walkObjects(slide.objects)].filter((o) => s.selection.includes(o.id)) : [];
}

/** At least two closed shapes and nothing else. */
export const canCombine = (s: EditorState) => {
  const objects = selectedObjects(s);
  return objects.length >= 2 && objects.every(isFillShape);
};

const PATHFINDER_LABELS: Record<PathfinderOp, string> = {
  unite: 'Unite Shapes',
  intersect: 'Intersect Shapes',
  subtract: 'Subtract Front Shapes',
  exclude: 'Exclude Overlap',
};

export function combineShapes(op: PathfinderOp): void {
  const { currentSlideId, selection } = useEditor.getState();
  if (!currentSlideId || selection.length < 2) return;
  const r = dispatch<{ id: string }>('path.combine', { slide: currentSlideId, ids: selection, op }, { label: PATHFINDER_LABELS[op] });
  if (r) select([r.id]);
}

/** Objects whose stroke Outline Stroke can turn into a filled shape. */
const STROKED_TYPES: ReadonlySet<SlideObject['type']> = new Set(['line', 'connector', 'path', 'rect', 'ellipse', 'shape']);

/**
 * Every selected object has a stroke to convert. A cheap check on types and strokes: it runs on
 * every change while the button shows, so it must not work out the outline itself.
 */
export const canOutlineStroke = (s: EditorState) => {
  const objects = selectedObjects(s);
  return objects.length > 0 && objects.every((o) => STROKED_TYPES.has(o.type) && 'stroke' in o && o.stroke !== null && o.stroke.width > 0);
};

/** Every selected object is a rectangle, oval or preset shape, whose outline can become a path. */
export const canConvertToPath = (s: EditorState) => {
  const objects = selectedObjects(s);
  return objects.length > 0 && objects.every((o) => o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape');
};

export function outlineStroke(): void {
  const { currentSlideId, selection } = useEditor.getState();
  if (!currentSlideId || !selection.length) return;
  dispatch('path.outlineStroke', { slide: currentSlideId, ids: selection }, { label: 'Outline Stroke' });
}

let maskCounter = 0;

/** Group the selection as an opacity mask: the topmost object fades the others. */
export function makeOpacityMask(): void {
  const { currentSlideId, selection } = useEditor.getState();
  if (!currentSlideId || selection.length < 2) return;
  const key = `mask-${++maskCounter}`;
  const g = dispatch<{ id: string }>('object.group', { slide: currentSlideId, ids: selection }, { label: 'Make Opacity Mask', coalesceKey: key });
  if (!g) return;
  dispatch('group.setMask', { slide: currentSlideId, id: g.id, mask: {} }, { label: 'Make Opacity Mask', coalesceKey: key });
  select([g.id]);
}

export const selectedMaskGroup = (s: EditorState) => selectedObjects(s).find((o) => o.type === 'group' && o.mask !== undefined);

export function releaseOpacityMask(): void {
  const { currentSlideId } = useEditor.getState();
  const g = selectedMaskGroup(useEditor.getState());
  if (currentSlideId && g) dispatch('group.setMask', { slide: currentSlideId, id: g.id, mask: null }, { label: 'Release Opacity Mask' });
}
