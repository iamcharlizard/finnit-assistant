import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  barExtent,
  barSegments,
  labeledIndexes,
  lineGeometry,
  yScale,
} from './chart-scale';

describe('lineGeometry', () => {
  it('joins the x of every series and leaves gaps where one has none', () => {
    const g = lineGeometry([
      { points: [{ x: '2026-01', y: 10 }, { x: '2026-03', y: 30 }] },
      { points: [{ x: '2026-02', y: 20 }] },
    ]);
    assert.deepEqual(g.xs, ['2026-01', '2026-02', '2026-03']);
    assert.deepEqual(g.positions, [0, 50, 100]);
    assert.deepEqual(g.values, [
      [10, null, 30],
      [null, 20, null],
    ]);
    assert.ok(g.paths[0]!.startsWith('M0,'));
    // The gap starts a new segment.
    assert.equal(g.paths[0]!.match(/M/g)!.length, 2);
  });

  it('handles no points', () => {
    const g = lineGeometry([{ points: [] }]);
    assert.deepEqual(g.xs, []);
    assert.deepEqual(g.paths, ['']);
  });
});

describe('yScale', () => {
  it('keeps zero in range for bars', () => {
    const s = yScale([5, 10], true);
    assert.equal(s.min, 0);
    assert.equal(s.zeroY, 100);
    assert.equal(s.y(10), 0);
  });

  it('puts zero between negatives and positives', () => {
    const s = yScale([-10, 10], true);
    assert.equal(s.zeroY, 50);
    assert.deepEqual(
      s.ticks.map((t) => t.value),
      [10, 0, -10],
    );
  });

  it('spreads a flat line', () => {
    const s = yScale([5, 5]);
    assert.ok(s.max > 5 && s.min < 5);
  });
});

describe('bars', () => {
  it('stacks positives up and negatives down', () => {
    const scale = yScale(barExtent([{ values: { a: 4, b: 6, c: -5 } }], ['a', 'b', 'c'], true), true);
    const [a, b, c] = barSegments({ a: 4, b: 6, c: -5 }, ['a', 'b', 'c'], scale, true);
    assert.ok(Math.abs(a!.top + a!.height - scale.y(0)) < 0.01);
    assert.ok(Math.abs(b!.top + b!.height - a!.top) < 0.01);
    assert.ok(Math.abs(c!.top - scale.y(0)) < 0.01);
  });

  it('stack extent is the sums', () => {
    assert.deepEqual(barExtent([{ values: { a: 4, b: 6 } }], ['a', 'b'], true), [10, 0]);
  });
});

describe('labeledIndexes', () => {
  it('always keeps the first and last', () => {
    const list = labeledIndexes(12, 4);
    assert.equal(list[0], 0);
    assert.equal(list.at(-1), 11);
    assert.ok(list.length <= 4);
  });
});
