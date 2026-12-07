import { addDaysTo, cents, dayDiff } from '@finnit/rules/advisor-math';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import { ToolInputError } from '../facts';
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
  text,
  textValue,
} from './common';
import { optionalDay } from './input';
import { debtNames } from './debts.tool';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

/** The longest window the tool lists. */
export const MAX_PAYMENT_DAYS = 62;

export function paymentsTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_period_payments',
    description: `Scheduled payments (recurring expenses and loan payments) still open between two dates (YYYY-MM-DD, at most ${MAX_PAYMENT_DAYS} days; default today to 30 days ahead), primary currency, with due date, amount left and status (upcoming, missed). Recurring expenses get refs (r1…).`,
    parameters: objectSchema({
      from: { type: 'string', description: 'YYYY-MM-DD' },
      to: { type: 'string', description: 'YYYY-MM-DD' },
    }),
    async run(ctx, input) {
      const from = optionalDay(input, 'from') ?? ctx.today;
      const to = optionalDay(input, 'to') ?? addDaysTo(from, 30);
      const span = dayDiff(from, to);
      if (span < 0) throw new ToolInputError('to must be on or after from');
      if (span > MAX_PAYMENT_DAYS) {
        throw new ToolInputError(
          `The range can't be longer than ${MAX_PAYMENT_DAYS} days`,
        );
      }
      const { baseline, debts } = (await healthReport(ctx, deps)).inputs;
      const currency = baseline.currency;
      const debtName = debtNames(ctx, debts);
      const nameOf = (e: { name: string; debtId?: string }) =>
        (e.debtId && debtName.get(e.debtId)) || safeName(e.name, '—');
      const open = await deps.finance.openPayments(
        ctx.userId,
        currency,
        from,
        to,
      );
      const total = cents(open.reduce((s, p) => s + p.due, 0));
      const blocks: AdvisorBlock[] = [];
      if (open.length) {
        const note = excludedNote(baseline.excludedCurrencies);
        blocks.push({
          id: ctx.facts.blockId(),
          kind: 'table',
          title: key(ADVISOR_TITLE_KEYS.periodPayments),
          ...(note ? { note } : {}),
          columns: [
            { key: 'name', label: key(ADVISOR_COLUMN_KEYS.name) },
            { key: 'date', label: key(ADVISOR_COLUMN_KEYS.dueDate) },
            {
              key: 'amount',
              label: key(ADVISOR_COLUMN_KEYS.amount),
              align: 'right',
            },
            { key: 'status', label: key(ADVISOR_COLUMN_KEYS.status) },
          ],
          rows: open.map(({ payment, due }, i) => ({
            id: payment.occurrenceId ?? `${payment.recurringExpense.id}:${i}`,
            cells: {
              name: textValue(text(nameOf(payment.recurringExpense))),
              date: day(dayOf(payment.dueDate)),
              amount: money(due, currency),
              status: textValue(
                key(
                  payment.status === 'missed' ||
                    dayOf(payment.dueDate) < ctx.today
                    ? ADVISOR_VALUE_KEYS.overdue
                    : ADVISOR_VALUE_KEYS.pending,
                ),
              ),
            },
            ...(payment.status === 'missed'
              ? { tone: 'negative' as const }
              : {}),
          })),
          totals: { amount: money(total, currency) },
        });
      }
      return {
        data: {
          currency,
          from,
          to,
          total: ctx.facts.money(total, currency),
          payments: open.map(({ payment, due }) => ({
            ref: payment.recurringExpense.debtId
              ? ctx.refs.ref('d', payment.recurringExpense.debtId)
              : ctx.refs.ref('r', payment.recurringExpense.id),
            name: nameOf(payment.recurringExpense),
            dueDate: ctx.facts.date(dayOf(payment.dueDate)),
            amountLeft: ctx.facts.money(due, currency),
            status: payment.status ?? 'reminder',
          })),
          excludedCurrencies: baseline.excludedCurrencies,
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
