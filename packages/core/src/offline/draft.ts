import type { LocalContext } from './local-graphql';
import { applyEffect } from './rebase';
import type { Effect, Entity, RowData } from './types';

export type Row = RowData & { id: string };

const matches = (row: RowData, where: Record<string, unknown> | undefined) =>
  !where || Object.entries(where).every(([field, value]) => row[field] === value);

/**
 * A local change being built: the rows as they will be after the effects
 * written so far, like a database transaction. Commands with several steps
 * (a payment that marks a scheduled payment paid, which may finish the
 * debt) read their own writes through it, then record `effects` at once.
 */
export class Draft {
  readonly effects: Effect[] = [];

  constructor(private readonly ctx: LocalContext) {}

  async get(entity: Entity, id: string): Promise<Row | null> {
    let row = (await this.ctx.store.get(entity, id)) as RowData | null;
    for (const effect of this.effects) {
      if (effect.entity === entity && effect.id === id) row = applyEffect(row, effect);
    }
    return row ? ({ ...row, id } as Row) : null;
  }

  async list(entity: Entity, where?: Record<string, unknown>): Promise<Row[]> {
    const ids = new Set(
      ((await this.ctx.store.list(entity, where ? { where } : undefined)) as Row[]).map((row) => row.id),
    );
    for (const effect of this.effects) if (effect.entity === entity) ids.add(effect.id);
    const out: Row[] = [];
    for (const id of ids) {
      const row = await this.get(entity, id);
      if (row && matches(row, where)) out.push(row);
    }
    return out;
  }

  put(entity: Entity, id: string, data: RowData): void {
    this.effects.push({ kind: 'put', entity, id, data: { ...data, id } });
  }

  patch(entity: Entity, id: string, set?: RowData, inc?: Record<string, number>): void {
    this.effects.push({ kind: 'patch', entity, id, ...(set && { set }), ...(inc && { inc }) });
  }

  delete(entity: Entity, id: string): void {
    this.effects.push({ kind: 'delete', entity, id });
  }
}

/** Reads rows: the device's rows, or a draft's (with its writes so far). */
export interface Reader {
  get(entity: Entity, id: string): Promise<Row | null>;
  list(entity: Entity, where?: Record<string, unknown>): Promise<Row[]>;
}

export function readerOf(ctx: LocalContext): Reader {
  return {
    get: async (entity, id) => {
      const row = (await ctx.store.get(entity, id)) as RowData | null;
      return row ? ({ ...row, id } as Row) : null;
    },
    list: async (entity, where) => (await ctx.store.list(entity, where ? { where } : undefined)) as Row[],
  };
}
