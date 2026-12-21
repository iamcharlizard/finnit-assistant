import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import {
  EXCHANGE_SERIES,
  RATE_KINDS,
  type RateKind,
} from '../../exchange-rates/banxico';
import {
  ADVISOR_METRIC_KEYS,
  ADVISOR_NOTE_KEYS,
  ADVISOR_TITLE_KEYS,
} from '../labels';
import { count, day, key, money } from './common';
import { ToolInputError } from '../facts';
import { oneOf, optionalDay, optionalNumber } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const DIRECTIONS = ['usd_to_mxn', 'mxn_to_usd'] as const;
const MAX_AMOUNT = 1_000_000_000;

/**
 * The official peso-dollar rate (Banco de México: the one published in the
 * DOF, or FIX) on a day, and an amount converted with it. Not the user's
 * data: an official figure, registered as facts like any other.
 */
export function exchangeRateTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_exchange_rate',
    description:
      'Official peso-dollar exchange rate from Banco de México: kind dof (default; the rate published in the Diario Oficial de la Federación, used to pay obligations in dollars) or fix, on a date (YYYY-MM-DD, default today; weekends and holidays take the last published one). Optional amount to convert (direction usd_to_mxn, default, or mxn_to_usd); to convert a figure from another tool, pass its "v" value. Never convert amounts yourself.',
    parameters: objectSchema({
      kind: { type: 'string', enum: [...RATE_KINDS] },
      date: { type: 'string', description: 'YYYY-MM-DD' },
      amount: { type: 'number', minimum: 0 },
      direction: { type: 'string', enum: [...DIRECTIONS] },
    }),
    async run(ctx, input) {
      const kind: RateKind =
        input.kind === undefined ? 'dof' : oneOf(input, 'kind', RATE_KINDS);
      const direction =
        input.direction === undefined
          ? 'usd_to_mxn'
          : oneOf(input, 'direction', DIRECTIONS);
      const date = optionalDay(input, 'date') ?? ctx.today;
      if (date > ctx.today) {
        throw new ToolInputError('date must be today or earlier');
      }
      const amount = optionalNumber(input, 'amount', {
        min: 0,
        max: MAX_AMOUNT,
      });
      const found = await deps.rates.rateOn(kind, date);
      if (!found) {
        return {
          data: {
            unavailable: deps.rates.configured()
              ? 'Banco de México did not answer and no rate is stored for that date; say it is not available right now'
              : 'official exchange rates are not set up in Finnit yet; say it is not available',
          },
        };
      }
      const f = ctx.facts;
      const converted =
        amount === undefined
          ? null
          : direction === 'usd_to_mxn'
            ? { amount: amount * found.rate, currency: 'MXN', from: 'USD' }
            : { amount: amount / found.rate, currency: 'USD', from: 'MXN' };
      const id = f.blockId();
      const block: AdvisorBlock = {
        id,
        kind: 'kpis',
        title: key(ADVISOR_TITLE_KEYS.exchangeRate),
        note: key(ADVISOR_NOTE_KEYS[kind === 'dof' ? 'rateDof' : 'rateFix']),
        items: [
          {
            label: key(ADVISOR_METRIC_KEYS.exchangeRate),
            value: count(found.rate, 'mxnPerUsd'),
          },
          {
            label: key(ADVISOR_METRIC_KEYS.rateDate),
            value: day(found.date),
          },
          ...(converted && amount !== undefined
            ? [
                {
                  label: key(ADVISOR_METRIC_KEYS.amountToConvert),
                  value: money(amount, converted.from),
                },
                {
                  label: key(ADVISOR_METRIC_KEYS.convertedAmount),
                  value: money(converted.amount, converted.currency),
                },
              ]
            : []),
        ],
      };
      return {
        data: {
          kind,
          source: `Banco de México, series ${EXCHANGE_SERIES[kind]}`,
          rate: f.number(found.rate, 'mxnPerUsd'),
          rateDate: f.date(found.date),
          ...(found.date < date
            ? {
                note: 'no rate on the asked date; this is the last one before it',
              }
            : {}),
          ...(converted && amount !== undefined
            ? {
                amount: f.money(amount, converted.from),
                converted: f.money(converted.amount, converted.currency),
              }
            : {}),
          blocks: [id],
        },
        blocks: [block],
      };
    },
  };
}
