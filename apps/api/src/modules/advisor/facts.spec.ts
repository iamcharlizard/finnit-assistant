import {
  FactRegistry,
  knownIds,
  lastIds,
  RefRegistry,
  ToolInputError,
} from './facts';

describe('FactRegistry', () => {
  it('collects the fact and block ids of stored messages', () => {
    const ids = knownIds([
      { facts: { f1: {}, f2: {} }, blocks: [{ id: 'b1' }, { kind: 'x' }] },
      { facts: null, blocks: null },
      { facts: { f5: {} }, blocks: [{ id: 'b3' }] },
    ]);
    expect([...ids.facts]).toEqual(['f1', 'f2', 'f5']);
    expect([...ids.blocks]).toEqual(['b1', 'b3']);
  });

  it('numbers facts and blocks after the ones already stored', () => {
    const ids = lastIds([
      { facts: { f3: {}, f12: {} }, blocks: [{ id: 'b4' }] },
      { facts: null, blocks: null },
    ]);
    expect(ids).toEqual({ fact: 12, block: 4 });
    const facts = new FactRegistry(ids.fact, ids.block);
    expect(facts.money(1234.567, 'MXN')).toEqual({
      f: 'f13',
      v: 1234.57,
      unit: 'MXN',
    });
    expect(facts.percent(12.44)).toEqual({
      f: 'f14',
      v: 12.4,
      unit: 'percent',
    });
    expect(facts.date('2026-12')).toEqual({
      f: 'f15',
      v: '2026-12',
      unit: 'date',
    });
    expect(facts.blockId()).toBe('b5');
    expect(facts.all().f13).toEqual({
      kind: 'money',
      amount: 1234.57,
      currency: 'MXN',
    });
  });

  it('flags private amounts and hands out only new facts once', () => {
    const facts = new FactRegistry();
    facts.money(10, 'MXN', true);
    expect(facts.takeFresh()).toEqual({
      f1: { kind: 'money', amount: 10, currency: 'MXN', private: true },
    });
    expect(facts.takeFresh()).toEqual({});
    expect(facts.has('f1')).toBe(true);
  });
});

describe('RefRegistry', () => {
  it('keeps refs stable and continues after stored ones', () => {
    const refs = new RefRegistry({ r1: 'rec-a', d1: 'debt-a', bad: 'x' });
    expect(refs.ref('r', 'rec-a')).toBe('r1');
    expect(refs.dirty).toBe(false);
    expect(refs.ref('r', 'rec-b')).toBe('r2');
    expect(refs.ref('d', 'debt-b')).toBe('d2');
    expect(refs.dirty).toBe(true);
    expect(refs.resolve('r2', 'r')).toBe('rec-b');
    expect(refs.toJSON()).toEqual({
      r1: 'rec-a',
      d1: 'debt-a',
      r2: 'rec-b',
      d2: 'debt-b',
    });
  });

  it('refuses unknown refs and refs of another kind', () => {
    const refs = new RefRegistry({ r1: 'rec-a' });
    expect(() => refs.resolve('r9', 'r')).toThrow(ToolInputError);
    expect(() => refs.resolve('r1', 'g')).toThrow(ToolInputError);
    expect(() => refs.resolve(undefined, 'r')).toThrow(ToolInputError);
    expect(() => refs.resolve('rec-a', 'r')).toThrow(ToolInputError);
  });
});
