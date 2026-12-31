import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { inheritedObjects } from './inherit.ts';
import { fillPlaceholders, mergePlan, mergeRecords } from './merge.ts';
import { SheetSchema, parsePaper, sheetLayout } from './sheet.ts';
import { parseLength } from './units.ts';
import { plainText } from './richtext.ts';
import { createDeck, type ImageObject, type Slide, type TextBox } from './schema.ts';
import { DocumentSession } from './session.ts';

const CSV = `name,role,score,copies,art
Ada Lovelace,Analyst,9,,media/ada.png
"Grace Hopper",Admiral,8,2,
Alan Turing,,7,0,media/alan.png
`;

function template() {
  const deck = createDeck();
  const s = new DocumentSession(deck, createRegistry());
  const id = deck.slides[0]!.id;
  s.execute('object.add', { slide: id, object: { type: 'text', id: 'name', x: 10, y: 10, width: 300, height: 40, content: '{{name}} ({{#}} of {{##}})' } });
  s.execute('object.add', { slide: id, object: { type: 'text', id: 'role', x: 10, y: 60, width: 300, height: 40, content: '{{ role }}' } });
  s.execute('object.add', { slide: id, object: { type: 'text', id: 'math', x: 10, y: 110, width: 300, height: 40, content: 'Score $s = {{score}}$' } });
  s.execute('object.add', { slide: id, object: { type: 'image', id: 'art', x: 400, y: 10, width: 100, height: 100, src: '{{art}}' } });
  return { s, id };
}

const slide = (s: DocumentSession, id: string) => s.deck.slides.find((x) => x.id === id)!;
const texts = (s: DocumentSession, sl: Slide) => Object.fromEntries(inheritedObjects(s.deck, sl).map((o) => [o.id, o.type === 'text' ? plainText((o as TextBox).content) : (o as ImageObject).src]));

describe('data merge (decision 0024)', () => {
  it('reads records and fills placeholders, leaving unknown names as written', () => {
    const { columns, rows } = mergeRecords(CSV, 'people.csv');
    expect(columns).toEqual(['name', 'role', 'score', 'copies', 'art']);
    expect(rows[1]).toMatchObject({ name: 'Grace Hopper', copies: '2', art: '' });
    const row = { values: rows[0]!, number: 1, total: 3 };
    expect(fillPlaceholders('{{name}} #{{#}}/{{##}} {{nope}}', row)).toBe('Ada Lovelace #1/3 {{nope}}');
  });

  it('makes no undo step when the data has not changed', () => {
    const { s, id } = template();
    s.execute('slide.merge', { id, text: CSV, source: 'people.csv', key: 'name' }, { label: 'Merge' });
    s.execute('object.add', { slide: id, object: { type: 'text', id: 'x', x: 0, y: 0, width: 10, height: 10, content: 'x' } }, { label: 'Add' });
    const before = s.deck;
    s.execute('slide.merge', { id, text: CSV }, { label: 'Refresh merge' });
    expect(s.deck).toBe(before);
    expect(s.undoLabel).toBe('Add');
    s.execute('slide.merge', { id, text: CSV.replace('Analyst', 'Countess') }, { label: 'Refresh merge' });
    expect(s.undoLabel).toBe('Refresh merge');
  });

  it('reads lengths and paper sizes', () => {
    expect(parseLength('3mm')).toBeCloseTo(8.504, 3);
    expect(parseLength('9')).toBe(9);
    expect(parseLength('0.5 in')).toBe(36);
    expect(parseLength('3 furlongs')).toBeNull();
    expect(parsePaper('A4')).toBe('a4');
    expect(parsePaper('100x150mm')).toMatchObject({ width: expect.closeTo(283.465, 2) });
    expect(parsePaper('huge')).toBeNull();
  });

  it('plans slides by key and copies', () => {
    const { rows } = mergeRecords(CSV, 'people.csv');
    const plan = mergePlan('t', rows, { key: 'name', copies: 'copies' });
    expect(plan.map((p) => p.id)).toEqual(['t-ada-lovelace', 't-grace-hopper', 't-grace-hopper-2']);
    expect(plan.map((p) => `${p.row.number}/${p.row.total}`)).toEqual(['1/3', '2/3', '3/3']);
    expect(mergePlan('t', rows, {}).map((p) => p.id)).toEqual(['t-row1', 't-row2', 't-row3']);
  });

  it('makes one child slide per row, fills what they inherit and hides what a row leaves empty', () => {
    const { s, id } = template();
    const r = s.execute<{ ids: string[]; added: string[] }>('slide.merge', { id, text: CSV, source: 'data/people.csv', key: 'name', copies: 'copies' });
    expect(r.ids).toEqual([`${id}-ada-lovelace`, `${id}-grace-hopper`, `${id}-grace-hopper-2`]);
    expect(slide(s, id)).toMatchObject({ hidden: true, merge: { source: 'data/people.csv', key: 'name', copies: 'copies' } });
    expect(s.deck.slides.map((x) => x.id)).toEqual([id, ...r.ids]);
    const ada = texts(s, slide(s, r.ids[0]!));
    expect(ada).toEqual({ name: 'Ada Lovelace (1 of 3)', role: 'Analyst', math: 'Score $s = 9$', art: 'media/ada.png' });
    // Grace has no picture: it is not drawn.
    expect(texts(s, slide(s, r.ids[1]!))).toEqual({ name: 'Grace Hopper (2 of 3)', role: 'Admiral', math: 'Score $s = 8$' });
  });

  it('updates the merged slides when the data changes, keeping what was added to them', () => {
    const { s, id } = template();
    s.execute('slide.merge', { id, text: CSV, source: 'people.csv', key: 'name', copies: 'copies' });
    const ada = `${id}-ada-lovelace`;
    s.execute('object.add', { slide: ada, object: { type: 'text', id: 'extra', x: 0, y: 300, width: 100, height: 30, content: 'Note' } });
    s.execute('slide.add', { id: 'ada-step', parent: ada });
    const next = `name,role,score\nAlan Turing,Logician,7\nAda Lovelace,Analyst,10\n`;
    const r = s.execute<{ ids: string[]; added: string[]; removed: string[] }>('slide.merge', { id, text: next, copies: null });
    expect(r.added).toEqual([`${id}-alan-turing`]);
    expect(r.removed).toEqual([`${id}-grace-hopper`, `${id}-grace-hopper-2`]);
    expect(s.deck.slides.map((x) => x.id)).toEqual([id, `${id}-alan-turing`, ada, 'ada-step']);
    expect(slide(s, ada).objects.map((o) => o.id)).toEqual(['extra']);
    expect(texts(s, slide(s, 'ada-step'))['math']).toBe('Score $s = 10$');
    s.undo();
    expect(s.deck.slides).toHaveLength(5);
    expect(() => s.execute('slide.merge', { id, text: next, key: 'id' })).toThrow(/no column "id"/);
    s.execute('slide.unmerge', { id });
    expect(s.deck.slides.map((x) => x.id)).toEqual([id]);
    expect(slide(s, id).hidden).toBeUndefined();
  });
});

describe('print sheets (decision 0024)', () => {
  it('lays cards out N-up, centred, with bleed and crop marks outside the grid', () => {
    const card = { width: 178.583, height: 249.449 }; // 63 × 88 mm
    const l = sheetLayout(card, SheetSchema.parse({ paper: 'a4', bleed: 9, margin: 18 }));
    expect([l.columns, l.rows, l.perPage]).toEqual([2, 3, 6]);
    expect(l.cells[0]!.x).toBeCloseTo((595.276 - 2 * (card.width + 18)) / 2 + 9);
    expect(l.cells[1]!.x - l.cells[0]!.x).toBeCloseTo(card.width + 18);
    // Two cut lines per column and row, each marked on both sides of the grid.
    expect(l.marks).toHaveLength(4 * 2 + 6 * 2);
    expect(sheetLayout(card, SheetSchema.parse({ paper: 'a4', landscape: true, margin: 18 })).columns).toBe(4);
    expect(() => sheetLayout({ width: 960, height: 540 }, SheetSchema.parse({ paper: 'a4' }))).toThrow(/does not fit/);
  });
});
