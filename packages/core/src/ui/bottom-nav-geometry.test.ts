import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  barSlots,
  notchArcs,
  notchRadius,
} from '@finnit/core/ui/bottom-nav-geometry';

describe('barSlots', () => {
  it('fits a phone bar in 346 × 74', () => {
    const bar = barSlots(56, 72, 8);
    assert.equal(bar.width, 346);
    assert.equal(bar.height, 74);
    assert.deepEqual(bar.left, [0, 64, 128, 208, 272]);
  });

  it('sizes the tablet bar at 470 × 94', () => {
    const bar = barSlots(76, 84, 16);
    assert.equal(bar.width, 470);
    assert.equal(bar.height, 94);
  });
});

describe('notchArcs', () => {
  it('bites a symmetric notch that ends back on the edge', () => {
    const { dx, arcs } = notchArcs(100, 10, notchRadius(56));
    assert.equal(arcs.length, 3);
    assert.ok(dx > notchRadius(56));
    assert.equal(arcs[2], `A8 8 0 0 1 ${(100 + dx).toFixed(3)} 10.000`);
    const [, hole] = arcs;
    const [, x1, y1] = /A34 34 0 0 0 ([\d.]+) ([\d.]+)/.exec(hole!) ?? [];
    assert.ok(x1 && y1);
    const first = /A8 8 0 0 1 ([\d.]+) ([\d.]+)/.exec(arcs[0]!)!;
    assert.equal((Number(first[1]) + Number(x1)).toFixed(2), (200).toFixed(2));
    assert.equal(first[2], y1);
  });
});
