import { LoanType, OccurrenceStatus } from '@finnit/database';
import { cents } from '@finnit/rules/advisor-math';
import { comparePayoff } from '@finnit/rules/payoff';
import {
  lenderItemsOf,
  type LenderLoanInput,
} from '@finnit/rules/lender-payment';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import type { OpenDebt } from '../../financial-health/finance-inputs.service';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_NOTE_KEYS,
  ADVISOR_SERIES_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import {
  day,
  dayOf,
  genericName,
  healthReport,
  key,
  money,
  percent,
  text,
  textValue,
} from './common';
import {
  objectSchema,
  type AdvisorTool,
  type ToolContext,
  type ToolDeps,
} from './tool.types';

/** The name the model and the client see: personal loans never by the lender's name. */
export function debtNames(
  ctx: ToolContext,
  debts: OpenDebt[],
): Map<string, string> {
  const names = new Map<string, string>();
  let personal = 0;
  for (const d of debts) {
    names.set(
      d.row.id,
      d.row.loanType === LoanType.personal
        ? genericName(ctx, 'personalLoan', ++personal)
        : safeName(d.row.name, '—'),
    );
  }
  return names;
}

const kindOf = (d: OpenDebt): string =>
  d.row.kind === 'card'
    ? 'card'
    : d.row.loanType === LoanType.card_installments
      ? 'card_installments'
      : (d.row.loanType ?? d.row.kind);

export function debtsTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_debts_overview',
    description:
      'Every open debt (loans, financing, card purchases in installments, personal loans) with balance, monthly payment, annual rate and projected payoff month paying only the minimums, plus totals and debt-to-income. Personal loans are grouped by lender (generic labels, never names), with overdue and undated amounts. Debts get refs (d1…).',
    parameters: objectSchema({}),
    async run(ctx) {
      const report = await healthReport(ctx, deps);
      const { debts, baseline, monthlyDebtPayments } = report.inputs;
      const currency = baseline.currency;
      const names = debtNames(ctx, debts);
      const startMonth = ctx.today.slice(0, 7);
      const plan = comparePayoff({
        debts: debts.map((d) => ({
          id: d.row.id,
          balance: d.balance,
          minPayment: d.monthlyPayment,
          monthlyRate: d.monthlyRate,
        })),
        extraMonthly: 0,
        startMonth,
      });
      const payoffOf = new Map(
        plan.baseline.debts.map((d) => [d.id, d.payoffMonth]),
      );
      const total = cents(debts.reduce((s, d) => s + d.balance, 0));
      const dti =
        baseline.monthlyIncome > 0
          ? (monthlyDebtPayments / baseline.monthlyIncome) * 100
          : null;

      const lenders = await personalLenders(deps, ctx, debts);

      const blocks: AdvisorBlock[] = [];
      const tableId = ctx.facts.blockId();
      blocks.push({
        id: tableId,
        kind: 'table',
        title: key(ADVISOR_TITLE_KEYS.debts),
        note: key(ADVISOR_NOTE_KEYS.primaryCurrency),
        columns: [
          { key: 'name', label: key(ADVISOR_COLUMN_KEYS.name) },
          {
            key: 'balance',
            label: key(ADVISOR_COLUMN_KEYS.balance),
            align: 'right',
          },
          {
            key: 'payment',
            label: key(ADVISOR_COLUMN_KEYS.monthly),
            align: 'right',
          },
          { key: 'rate', label: key(ADVISOR_COLUMN_KEYS.rate), align: 'right' },
          { key: 'payoff', label: key(ADVISOR_COLUMN_KEYS.payoffDate) },
        ],
        rows: debts.map((d) => {
          const payoff = payoffOf.get(d.row.id);
          return {
            id: d.row.id,
            cells: {
              name: textValue(text(names.get(d.row.id)!)),
              balance: money(d.balance, currency),
              payment: money(d.monthlyPayment, currency),
              rate: percent(d.monthlyRate * 1200),
              payoff: payoff
                ? day(payoff)
                : textValue(key(ADVISOR_VALUE_KEYS.noDate)),
            },
          };
        }),
        totals: {
          balance: money(total, currency),
          payment: money(monthlyDebtPayments, currency),
        },
      });
      if (debts.length > 0 && plan.baseline.series.length > 1) {
        const lineId = ctx.facts.blockId();
        blocks.push({
          id: lineId,
          kind: 'line',
          title: key(ADVISOR_TITLE_KEYS.debtProjection),
          unit: 'money',
          currency,
          series: [
            {
              key: 'debt',
              label: key(ADVISOR_SERIES_KEYS.debt),
              points: plan.baseline.series
                .filter((p) => p.month !== null)
                .slice(0, 121)
                .map((p) => ({
                  x: p.index === 0 ? startMonth : p.month!,
                  y: p.balance,
                })),
            },
          ],
        });
      }

      return {
        data: {
          currency,
          totalDebt: ctx.facts.money(total, currency),
          monthlyPayments: ctx.facts.money(monthlyDebtPayments, currency),
          debtToIncome: dti === null ? null : ctx.facts.percent(dti),
          debtFreeMonth:
            plan.baseline.months === null
              ? null
              : plan.baseline.debts.length
                ? ctx.facts.date(
                    plan.baseline.debts
                      .map((d) => d.payoffMonth ?? '')
                      .sort()
                      .pop() || startMonth,
                  )
                : null,
          debts: debts.map((d) => ({
            ref: ctx.refs.ref('d', d.row.id),
            name: names.get(d.row.id),
            kind: kindOf(d),
            balance: ctx.facts.money(d.balance, currency),
            monthlyPayment: ctx.facts.money(d.monthlyPayment, currency),
            annualRate: ctx.facts.percent(d.monthlyRate * 1200),
            nextPayment: d.row.recurringExpense?.nextDueDate
              ? ctx.facts.date(dayOf(d.row.recurringExpense.nextDueDate))
              : null,
            payoffMonthAtMinimum: payoffOf.get(d.row.id)
              ? ctx.facts.date(payoffOf.get(d.row.id)!)
              : null,
          })),
          personalLoansByLender: lenders.map((l) => ({
            lender: l.label,
            owed: ctx.facts.money(l.owed, currency),
            overdueCount: l.overdueCount,
            overdue: ctx.facts.money(l.overdue, currency),
            withoutDeadline: ctx.facts.money(l.undated, currency),
            nextDue: l.nextDue ? ctx.facts.date(l.nextDue) : null,
          })),
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}

interface LenderGroup {
  label: string;
  owed: number;
  overdue: number;
  overdueCount: number;
  undated: number;
  nextDue: string | null;
}

/** Personal loans by lender (contact, else the name typed), with generic labels. */
async function personalLenders(
  deps: ToolDeps,
  ctx: ToolContext,
  debts: OpenDebt[],
): Promise<LenderGroup[]> {
  const personal = debts.filter((d) => d.row.loanType === LoanType.personal);
  if (personal.length === 0) return [];
  const occurrences = await deps.prisma.recurringOccurrence.findMany({
    where: {
      recurringExpense: { debtId: { in: personal.map((d) => d.row.id) } },
      status: { in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed] },
    },
    select: {
      id: true,
      dueDate: true,
      expectedAmount: true,
      paidAmount: true,
      status: true,
      recurringExpense: { select: { debtId: true } },
    },
  });
  const groups = new Map<string, OpenDebt[]>();
  for (const d of personal) {
    const g =
      d.row.lenderContactId ??
      `name:${(d.row.lenderName ?? d.row.id).trim().toLowerCase()}`;
    groups.set(g, [...(groups.get(g) ?? []), d]);
  }
  let n = 0;
  return [...groups.values()].map((loans) => {
    const inputs: LenderLoanInput[] = loans.map((d) => ({
      id: d.row.id,
      name: d.row.name,
      description: null,
      installmentAmount: d.row.installmentAmount,
      balance: d.balance,
      charges: d.row.charges.map((c) => ({
        id: c.id,
        date: c.date,
        description: null,
        installments: c.installments,
        schedule: c.schedule.map((s) => ({
          id: s.id,
          number: s.number,
          dueDate: s.dueDate,
          amount: s.amount,
          paidAmount: s.paidAmount,
        })),
      })),
      occurrences: occurrences
        .filter((o) => o.recurringExpense.debtId === d.row.id)
        .map((o) => ({
          id: o.id,
          dueDate: o.dueDate,
          expectedAmount: o.expectedAmount,
          paidAmount: o.paidAmount,
          status: o.status,
        })),
    }));
    const items = lenderItemsOf(inputs, ctx.today).flatMap((l) => l.items);
    const dated = items
      .filter((i) => i.dueDate && !i.overdue)
      .map((i) => i.dueDate!)
      .sort();
    return {
      label: genericName(ctx, 'lender', ++n),
      owed: cents(loans.reduce((s, d) => s + d.balance, 0)),
      overdue: cents(
        items.filter((i) => i.overdue).reduce((s, i) => s + i.due, 0),
      ),
      overdueCount: items.filter((i) => i.overdue).length,
      undated: cents(
        items.filter((i) => !i.dueDate).reduce((s, i) => s + i.due, 0),
      ),
      nextDue: dated[0] ?? null,
    };
  });
}
