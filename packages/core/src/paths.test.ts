import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { blockArrow, pathData, regularPolygon, routeConnector, simplifyPoints } from './paths.ts';
import { createDeck, type ConnectorObject, type Deck, type PathObject } from './schema.ts';
import { objectBounds, translateObject } from './transform.ts';

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

describe('path geometry', () => {
  it('draws sharp polygons with straight segments and rounds only the vertices with a radius', () => {
    expect(pathData(square, true, false)).toBe('M 0 0 L 100 0 L 100 100 L 0 100 L 0 0 Z');
    const d = pathData(square.map((p, i) => (i === 1 ? { ...p, r: 10 } : p)), true, false);
    expect(d).toContain('L 90 0 A 10 10 0 0 1 100 10');
    expect(d.match(/A /g)).toHaveLength(1);
  });

  it('limits a radius to half of each neighbouring edge', () => {
    const d = pathData(square.map((p) => ({ ...p, r: 500 })), true, false);
    expect(d).toContain('A 50 50 0 0 1');
  });

  it('never rounds the ends of an open path', () => {
    const d = pathData(square.map((p) => ({ ...p, r: 10 })), false, false);
    expect(d.startsWith('M 0 0')).toBe(true);
    expect(d.endsWith('L 0 100')).toBe(true);
  });

  it('draws smooth paths as cubic curves through every point', () => {
    const d = pathData(square, false, true);
    expect(d.match(/C /g)).toHaveLength(3);
    expect(d.endsWith('0 100')).toBe(true);
  });

  it('simplifies freehand strokes', () => {
    const wobbly = Array.from({ length: 50 }, (_, i) => ({ x: i, y: i % 2 === 0 ? 0 : 0.2 }));
    expect(simplifyPoints(wobbly, 1)).toEqual([{ x: 0, y: 0 }, { x: 49, y: 0.2 }]);
  });

  it('makes regular polygons and block arrows that fill their box', () => {
    const hex = regularPolygon(6, { x: 10, y: 20, width: 100, height: 80, rotation: 0 });
    expect(hex).toHaveLength(6);
    const b = objectBounds({ type: 'path', id: 'p', opacity: 1, points: hex, closed: true, smooth: false, fill: 'none', stroke: null, startArrow: 'none', endArrow: 'none' });
    expect([b.minX, b.minY, b.maxX, b.maxY].map((v) => Math.round(v))).toEqual([10, 20, 110, 100]);
    const arrow = blockArrow({ x: 0, y: 0, width: 200, height: 100, rotation: 0 }, 'right');
    expect(arrow).toHaveLength(7);
    expect(arrow[3]).toEqual({ x: 200, y: 50 });
    expect(blockArrow({ x: 0, y: 0, width: 100, height: 200, rotation: 0 }, 'up')[3]).toEqual({ x: 50, y: 0 });
  });
});

describe('connectors', () => {
  it('routes elbows with axis-aligned segments', () => {
    const r = routeConnector({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 100, y: 50 }, { x: 1, y: 0 }, 'elbow');
    expect(r).toEqual([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 50 }]);
    const r2 = routeConnector({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 1 }, 'elbow');
    expect(r2).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }]);
  });

  it('follows the shapes it joins through every command', () => {
    const reg = createRegistry();
    let d: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    const add = (object: Record<string, unknown>) => {
      const r = reg.run<{ id: string }>(d, 'object.add', { slide: 's', object });
      d = r.deck;
      return r.result.id;
    };
    add({ type: 'rect', id: 'a', x: 0, y: 0, width: 100, height: 50 });
    add({ type: 'rect', id: 'b', x: 300, y: 200, width: 100, height: 50 });
    add({ type: 'connector', id: 'c', from: { object: 'a', anchor: 'right' }, to: { object: 'b', anchor: 'left' }, routing: 'elbow' });
    const c = () => d.slides[0]!.objects.find((o) => o.id === 'c') as ConnectorObject;
    expect(c().points).toEqual([{ x: 100, y: 25 }, { x: 200, y: 25 }, { x: 200, y: 225 }, { x: 300, y: 225 }]);
    d = reg.run(d, 'object.move', { slide: 's', ids: ['b'], dx: 0, dy: -200 }).deck;
    expect(c().points).toEqual([{ x: 100, y: 25 }, { x: 300, y: 25 }]);
    // Moving the connector itself leaves it attached.
    d = reg.run(d, 'object.move', { slide: 's', ids: ['c'], dx: 40, dy: 40 }).deck;
    expect(c().points[0]).toEqual({ x: 100, y: 25 });
  });

  it('rounds and replaces path vertices by command', () => {
    const reg = createRegistry();
    let d: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    d = reg.run(d, 'object.add', { slide: 's', object: { type: 'path', id: 'p', points: square } }).deck;
    d = reg.run(d, 'path.setCorners', { slide: 's', id: 'p', radius: 8, indices: [0, 2] }).deck;
    const p = () => d.slides[0]!.objects[0] as PathObject;
    expect(p().points.map((q) => q.r ?? 0)).toEqual([8, 0, 8, 0]);
    d = reg.run(d, 'path.setCorners', { slide: 's', id: 'p', radius: 0 }).deck;
    expect(p().points.some((q) => 'r' in q)).toBe(false);
    expect(translateObject(p(), 5, 5).points[0]).toEqual({ x: 5, y: 5 });
  });
});
