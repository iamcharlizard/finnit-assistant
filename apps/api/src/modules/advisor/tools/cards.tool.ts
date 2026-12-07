import { utilizationLevel } from '@finnit/rules/financial-thresholds';
import type { AdvisorBlock, AdvisorValue } from '@finnit/rules/advisor-blocks';
import { CreditCardPeriodStatus } from '../../credit-cards/dto/credit-card.dto';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import {
  day,
  dayOf,
  excludedNote,
  healthReport,
  key,
  money,
  percent,
  text,
  textValue,
} from './common';
import { optionalString } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export function cardsTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_card_status',
    description:
      'Credit cards (primary currency): what each owes, its limit and utilization, and the current billing cycle (cut-off date, due date, payment to avoid interest, minimum payment if known, what is left to pay, status open/due/paid/unpaid, interest estimate when unpaid). Optional cardRef (c1…) for one card. Cards get refs.',
    parameters: objectSchema({
      cardRef: {
        type: 'string',
        description:
          'A card ref (c1…) from an earlier call; omit for every card',
      },
    }),
    async run(ctx, input) {
      const ref = optionalString(input, 'cardRef');
      const report = await healthReport(ctx, deps);
      const { cards, baseline } = report.inputs;
      const currency = baseline.currency;
      const only = ref ? ctx.refs.resolve(ref, 'c') : null;
      const chosen = only ? cards.filter((c) => c.id === only) : cards;
      const rows = await Promise.all(
        chosen.map(async (card) => ({
          card,
          period: await deps.cards.period(ctx.userId, card.id),
        })),
      );
      const blocks: AdvisorBlock[] = [];
      if (rows.length > 0) {
        const id = ctx.facts.blockId();
        const note = excludedNote(baseline.excludedCurrencies);
        blocks.push({
          id,
          kind: 'table',
          title: key(ADVISOR_TITLE_KEYS.cardStatus),
          ...(note ? { note } : {}),
          columns: [
            { key: 'card', label: key(ADVISOR_COLUMN_KEYS.card) },
            {
              key: 'owed',
              label: key(ADVISOR_COLUMN_KEYS.owed),
              align: 'right',
            },
            {
              key: 'utilization',
              label: key(ADVISOR_COLUMN_KEYS.utilization),
              align: 'right',
            },
            {
              key: 'noInterest',
              label: key(ADVISOR_COLUMN_KEYS.noInterestPayment),
              align: 'right',
            },
            { key: 'due', label: key(ADVISOR_COLUMN_KEYS.dueDate) },
          ],
          rows: rows.map(({ card, period }) => {
            const util = card.limit ? (card.used / card.limit) * 100 : null;
            const none: AdvisorValue = textValue(key(ADVISOR_VALUE_KEYS.none));
            return {
              id: card.id,
              cells: {
                card: textValue(text(safeName(card.name, '—'))),
                owed: money(card.used, currency),
                utilization: util === null ? none : percent(util),
                noInterest: period ? money(period.remaining, currency) : none,
                due: period ? day(dayOf(period.paymentDueDate)) : none,
              },
              ...(period?.status === CreditCardPeriodStatus.unpaid
                ? { tone: 'negative' as const }
                : util !== null && util >= 50
                  ? { tone: 'warning' as const }
                  : {}),
            };
          }),
        });
      }
      return {
        data: {
          currency,
          cards: rows.map(({ card, period }) => {
            const util = card.limit ? (card.used / card.limit) * 100 : null;
            return {
              ref: ctx.refs.ref('c', card.id),
              name: safeName(card.name, '—'),
              owed: ctx.facts.money(card.used, currency),
              limit:
                card.limit === null
                  ? null
                  : ctx.facts.money(card.limit, currency),
              available:
                card.limit === null
                  ? null
                  : ctx.facts.money(
                      Math.max(0, card.limit - card.used),
                      currency,
                    ),
              utilization: util === null ? null : ctx.facts.percent(util),
              utilizationLevel: util === null ? null : utilizationLevel(util),
              cycle: period
                ? {
                    status: period.status,
                    statementDate: ctx.facts.date(dayOf(period.statementDate)),
                    dueDate: ctx.facts.date(dayOf(period.paymentDueDate)),
                    owedAtStatement: ctx.facts.money(
                      period.balanceAtStatement,
                      currency,
                    ),
                    noInterestPayment: ctx.facts.money(
                      period.noInterestPayment,
                      currency,
                    ),
                    paid: ctx.facts.money(period.paid, currency),
                    leftToPay: ctx.facts.money(period.remaining, currency),
                    minimumPayment:
                      period.minimumPayment === null
                        ? null
                        : ctx.facts.money(period.minimumPayment, currency),
                    interestEstimate:
                      period.interestEstimate === null
                        ? null
                        : ctx.facts.money(period.interestEstimate, currency),
                  }
                : 'no cut-off and payment days set',
            };
          }),
          excludedCurrencies: baseline.excludedCurrencies,
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
