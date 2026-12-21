/**
 * Per-turn registries of the advisor:
 * - facts: every figure a tool returns gets an id (`f<n>`, unique in the
 *   conversation). The model sees `{"f":"f3","v":12.4,"unit":"percent"}`
 *   and writes `[[f3]]`; the client formats the stored value (locale,
 *   "Ocultar montos"). The model never writes a number itself.
 * - blocks: ids `b<n>`, placed in the text as `[[block:b2]]`.
 * - refs: short ids for the user's rows (`r1` recurring, `d1` debt, `c1`
 *   card, `g1` goal, `a1` account, `k1` category), kept per conversation in
 *   `AdvisorConversation.refs`, so real ids never reach the model.
 */
import type { AdvisorFacts, AdvisorValue } from '@finnit/rules/advisor-blocks';

/** A figure as the model sees it. */
export interface FactRef {
  f: string;
  v: number | string;
  unit: string;
}

const idNumber = (id: string, prefix: string): number => {
  const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
  return m ? Number(m[1]) : 0;
};

/** The highest `f<n>` / `b<n>` already used in stored messages. */
export function lastIds(
  messages: ReadonlyArray<{ facts: unknown; blocks: unknown }>,
): { fact: number; block: number } {
  let fact = 0;
  let block = 0;
  for (const m of messages) {
    if (m.facts && typeof m.facts === 'object') {
      for (const id of Object.keys(m.facts)) {
        fact = Math.max(fact, idNumber(id, 'f'));
      }
    }
    if (Array.isArray(m.blocks)) {
      for (const b of m.blocks as { id?: unknown }[]) {
        if (typeof b?.id === 'string')
          block = Math.max(block, idNumber(b.id, 'b'));
      }
    }
  }
  return { fact, block };
}

/** Fact and block ids of stored messages: placeholders a later turn may still cite. */
export function knownIds(
  messages: ReadonlyArray<{ facts: unknown; blocks: unknown }>,
): { facts: Set<string>; blocks: Set<string> } {
  const facts = new Set<string>();
  const blocks = new Set<string>();
  for (const m of messages) {
    if (m.facts && typeof m.facts === 'object' && !Array.isArray(m.facts)) {
      for (const id of Object.keys(m.facts)) facts.add(id);
    }
    if (Array.isArray(m.blocks)) {
      for (const b of m.blocks as { id?: unknown }[]) {
        if (typeof b?.id === 'string') blocks.add(b.id);
      }
    }
  }
  return { facts, blocks };
}

export class FactRegistry {
  private readonly facts: AdvisorFacts = {};
  private fresh: AdvisorFacts = {};

  constructor(
    private lastFact = 0,
    private lastBlock = 0,
  ) {}

  /** Registers a value; returns what the model sees. */
  add(value: AdvisorValue): FactRef {
    const id = `f${++this.lastFact}`;
    this.facts[id] = value;
    this.fresh[id] = value;
    return { f: id, ...modelView(value) };
  }

  money(amount: number, currency: string, isPrivate = false): FactRef {
    return this.add({
      kind: 'money',
      amount: Math.round(amount * 100) / 100,
      currency,
      ...(isPrivate ? { private: true } : {}),
    });
  }

  percent(value: number): FactRef {
    return this.add({ kind: 'percent', value: Math.round(value * 10) / 10 });
  }

  number(
    value: number,
    unit?: 'months' | 'days' | 'count' | 'points' | 'mxnPerUsd',
  ): FactRef {
    return this.add({ kind: 'number', value, ...(unit ? { unit } : {}) });
  }

  date(value: string): FactRef {
    return this.add({ kind: 'date', value });
  }

  blockId(): string {
    return `b${++this.lastBlock}`;
  }

  /** Every fact of this turn. */
  all(): AdvisorFacts {
    return { ...this.facts };
  }

  /** Facts added since the last call (for the `facts` event). */
  takeFresh(): AdvisorFacts {
    const out = this.fresh;
    this.fresh = {};
    return out;
  }

  has(id: string): boolean {
    return id in this.facts;
  }
}

function modelView(value: AdvisorValue): { v: number | string; unit: string } {
  switch (value.kind) {
    case 'money':
      return { v: value.amount, unit: value.currency };
    case 'percent':
      return { v: value.value, unit: 'percent' };
    case 'number':
      return { v: value.value, unit: value.unit ?? 'number' };
    case 'date':
      return { v: value.value, unit: 'date' };
    case 'text':
      return {
        v: 'text' in value.label ? value.label.text : value.label.key,
        unit: 'text',
      };
  }
}

export type RefKind = 'r' | 'd' | 'c' | 'g' | 'a' | 'k';

export const REF_KINDS: Record<RefKind, string> = {
  r: 'recurring expense',
  d: 'debt',
  c: 'credit card',
  g: 'goal',
  a: 'account',
  k: 'category',
};

/** A tool got an input it can't use: the model sees the message as an error. */
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolInputError';
  }
}

/** Short ids for real rows, stable within a conversation. */
export class RefRegistry {
  private readonly byRef = new Map<string, string>();
  private readonly byId = new Map<string, string>();
  private changed = false;

  constructor(stored: unknown = {}) {
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const [ref, id] of Object.entries(stored)) {
        if (typeof id === 'string' && /^[rdcgak]\d+$/.test(ref)) {
          this.byRef.set(ref, id);
          this.byId.set(`${ref[0]}:${id}`, ref);
        }
      }
    }
  }

  ref(kind: RefKind, id: string): string {
    const known = this.byId.get(`${kind}:${id}`);
    if (known) return known;
    let n = 0;
    for (const ref of this.byRef.keys()) {
      if (ref[0] === kind) n = Math.max(n, Number(ref.slice(1)));
    }
    const ref = `${kind}${n + 1}`;
    this.byRef.set(ref, id);
    this.byId.set(`${kind}:${id}`, ref);
    this.changed = true;
    return ref;
  }

  /** The real id of a ref of that kind; unknown → ToolInputError. */
  resolve(ref: unknown, kind: RefKind): string {
    const id =
      typeof ref === 'string' && ref[0] === kind
        ? this.byRef.get(ref.trim())
        : undefined;
    if (!id) {
      throw new ToolInputError(
        `Unknown ${REF_KINDS[kind]} reference "${String(ref)}": call the tool that lists them first`,
      );
    }
    return id;
  }

  get dirty(): boolean {
    return this.changed;
  }

  toJSON(): Record<string, string> {
    return Object.fromEntries(this.byRef);
  }
}
