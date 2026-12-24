import { fromPt, toPt, type SlideObject, type Unit } from '@combodeck/core';
import { useEffect, useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';

function format(value: number): string {
  return String(Number(value.toFixed(4)));
}

/** A number field that commits on Enter or blur and reverts on Escape or bad input. */
function NumberField({
  label,
  value,
  suffix,
  onCommit,
}: {
  label: string;
  value: number;
  suffix: string;
  onCommit: (value: number) => void;
}): ReactElement {
  const [text, setText] = useState(format(value));
  useEffect(() => setText(format(value)), [value]);
  const commit = () => {
    const v = Number(text);
    if (text.trim() !== '' && Number.isFinite(v) && format(v) !== format(value)) onCommit(v);
    else setText(format(value));
  };
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        value={text}
        inputMode="decimal"
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setText(format(value));
        }}
      />
      <span className="field-suffix">{suffix}</span>
    </label>
  );
}

function ObjectProperties({ slideId, object, units }: { slideId: string; object: SlideObject; units: Unit }): ReactElement {
  const update = (props: Record<string, unknown>) => dispatch('object.update', { slide: slideId, id: object.id, props });
  const length = (key: 'x' | 'y' | 'width' | 'height', label: string) => (
    <NumberField
      label={label}
      value={fromPt(object[key], units)}
      suffix={units}
      onCommit={(v) => update({ [key]: toPt(v, units) })}
    />
  );
  return (
    <section>
      <h2>
        Rectangle <span className="muted">{object.name ?? object.id}</span>
      </h2>
      <div className="field-grid">
        {length('x', 'X')}
        {length('y', 'Y')}
        {length('width', 'W')}
        {length('height', 'H')}
        <NumberField label="Rotation" value={object.rotation} suffix="°" onCommit={(v) => update({ rotation: v })} />
      </div>
      {object.type === 'rect' && (
        <label className="field">
          <span className="field-label">Fill</span>
          <input
            type="color"
            aria-label="Fill"
            value={object.fill === 'none' ? '#ffffff' : object.fill.slice(0, 7)}
            onChange={(e) => update({ fill: e.target.value })}
          />
        </label>
      )}
    </section>
  );
}

export function PropertiesPanel(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const slideId = useEditor((s) => s.currentSlideId);
  const selection = useEditor((s) => s.selection);
  const slide = deck.slides.find((s) => s.id === slideId);
  const selected = slide?.objects.filter((o) => selection.includes(o.id)) ?? [];
  const units = deck.units;
  const only = selected.length === 1 ? selected[0] : undefined;
  return (
    <aside className="properties" aria-label="Properties">
      {only && slide ? (
        <ObjectProperties slideId={slide.id} object={only} units={units} />
      ) : selected.length > 1 ? (
        <section>
          <h2>{selected.length} objects selected</h2>
        </section>
      ) : (
        <section>
          <h2>Slide</h2>
          <dl>
            <dt>Size</dt>
            <dd>
              {format(fromPt(deck.slideSize.width, units))} × {format(fromPt(deck.slideSize.height, units))} {units}
            </dd>
            <dt>Objects</dt>
            <dd>{slide?.objects.length ?? 0}</dd>
            <dt>Id</dt>
            <dd>
              <code>{slide?.id ?? '—'}</code>
            </dd>
          </dl>
        </section>
      )}
    </aside>
  );
}
