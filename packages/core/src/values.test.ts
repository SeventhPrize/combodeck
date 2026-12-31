import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { fillObject } from './merge.ts';
import { plainText } from './richtext.ts';
import { createDeck, type TextBox } from './schema.ts';
import { DocumentSession } from './session.ts';
import { formatValue, parseValueRef, readValues, valueLookup, valueRefs } from './values.ts';

describe('live values (decision 0025)', () => {
  it('parses references and leaves merge fields alone', () => {
    expect(parseValueRef('results.json#/test/acc | .2%')).toEqual({ source: 'results.json', pointer: '/test/acc', format: '.2%' });
    expect(parseValueRef('../runs/r.csv#adam/acc')).toEqual({ source: '../runs/r.csv', pointer: '/adam/acc', format: undefined });
    expect(parseValueRef('version.txt')).toEqual({ source: 'version.txt', pointer: '', format: undefined });
    expect(parseValueRef('name')).toBeNull();
    expect(parseValueRef('#')).toBeNull();
  });

  it('formats numbers like Python format specs', () => {
    expect(formatValue(0.91234, '.2%')).toBe('91.23%');
    expect(formatValue(0.91234, '.3f')).toBe('0.912');
    expect(formatValue(0.91234, '.3')).toBe('0.912');
    expect(formatValue(1234567, ',d')).toBe('1,234,567');
    expect(formatValue(-0.5, '.1f')).toBe('\u22120.5');
    expect(formatValue(0.012, '+.1%')).toBe('+1.2%');
    expect(formatValue(0.000123, '.2e')).toBe('1.23e-4');
    expect(formatValue(123.456, '.3g')).toBe('123');
    expect(formatValue('SGD', '.2f')).toBe('SGD');
    expect(formatValue('0.5', '.0%')).toBe('50%');
    expect(formatValue(3, 'banana')).toBeNull();
    expect(formatValue(null, undefined)).toBe('');
  });

  it('reads JSON, CSV and text files', () => {
    expect(readValues('{"test":{"acc":0.91}}', 'r.json', ['/test/acc', '/test/loss'])).toEqual({ values: { '/test/acc': 0.91 }, missing: ['/test/loss'] });
    const csv = 'method,acc\nsgd,0.9\nadam,0.95\n';
    expect(readValues(csv, 'r.csv', ['/1/acc', '/adam/acc', '/sgd/method']).values).toEqual({ '/1/acc': 0.95, '/adam/acc': 0.95, '/sgd/method': 'sgd' });
    expect(readValues(' v1.2 \n', 'version.txt', ['']).values).toEqual({ '': 'v1.2' });
    expect(() => readValues('{', 'r.json', ['/a'])).toThrow(/not valid JSON/);
  });

  it('keeps the last reading in the deck and fills text from it', () => {
    const deck = createDeck();
    const s = new DocumentSession(deck, createRegistry());
    const id = deck.slides[0]!.id;
    s.execute('object.add', { slide: id, object: { type: 'text', id: 't', x: 0, y: 0, width: 300, height: 40, content: 'Accuracy **{{results.json#/test/acc | .1%}}** on {{results.json#/test/n | ,d}} images' } });
    expect([...valueRefs(s.deck).keys()]).toEqual(['results.json']);
    const r = s.execute<{ missing: string[] }>('deck.setValues', { source: 'results.json', text: '{"test":{"acc":0.9123}}' }, { label: 'Refresh values' });
    expect(r.missing).toEqual(['/test/n']);
    expect(s.deck.values).toEqual({ 'results.json': { '/test/acc': 0.9123 } });
    const show = () => plainText((fillObject(s.deck.slides[0]!.objects[0]!, valueLookup(s.deck.values!)) as TextBox).content);
    expect(show()).toBe('Accuracy 91.2% on {{results.json#/test/n | ,d}} images');
    s.execute('deck.setValues', { source: 'results.json', text: '{"test":{"acc":0.95,"n":10000}}' });
    expect(show()).toBe('Accuracy 95.0% on 10,000 images');
    // An unchanged file makes no undo step; a broken one keeps the last values.
    s.execute('object.add', { slide: id, object: { type: 'rect', id: 'r', x: 0, y: 0, width: 9, height: 9 } }, { label: 'Add' });
    s.execute('deck.setValues', { source: 'results.json', text: '{"test":{"acc":0.95,"n":10000}}' });
    expect(s.undoLabel).toBe('Add');
    expect(() => s.execute('deck.setValues', { source: 'results.json', text: '{"test":' })).toThrow(/not valid JSON/);
    expect(show()).toBe('Accuracy 95.0% on 10,000 images');
    // Values no placeholder uses are dropped.
    s.execute('object.delete', { slide: id, ids: ['t'] });
    s.execute('deck.setValues', { source: 'other.json', text: '{}' });
    expect(s.deck.values).toBeUndefined();
  });
});
