import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  DebtKind,
  DebtStatus,
  LoanType,
  NotificationType,
  OccurrenceStatus,
} from '@finnit/database';
import { lenderItemsOf } from '@finnit/rules/lender-payment';
import { PrismaService } from '../../services/prisma.service';
import { localToday } from '../../common/utils/local-date.util';
import { addDays } from '../recurring-expenses/schedule.util';
import { NotificationsService } from '../notifications/notifications.service';
import { balanceOf } from './debt-ledger';

/** The reminders' key: "<debt id>:<due day>:<before|today>". */
export const LOAN_REMINDER_ENTITY = 'debt';

export type LoanReminderKind = 'before' | 'today';

const money = (amount: number, locale: string) =>
  new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(amount);

/** What a personal loan's reminder says, in the user's language. */
export function loanReminderTexts(
  kind: LoanReminderKind,
  locale: string,
  facts: { lender: string; amount: number },
): { title: string; message: string } {
  const amount = money(facts.amount, locale);
  if (locale === 'en') {
    return kind === 'before'
      ? {
          title: `${facts.lender}: payment due tomorrow`,
          message: `${amount} to pay by tomorrow.`,
        }
      : {
          title: `${facts.lender}: payment due today`,
          message: `${amount} to pay today.`,
        };
  }
  return kind === 'before'
    ? {
        title: `${facts.lender}: mañana vence tu pago`,
        message: `Paga ${amount} a más tardar mañana.`,
      }
    : {
        title: `${facts.lender}: hoy vence tu pago`,
        message: `Paga ${amount} hoy.`,
      };
}

/**
 * Daily reminders of personal loans: the day before and on the day each
 * dated debt or installment is due (one per loan, date and kind, never
 * twice), while something is left on it. Users who asked to delete their
 * account get none. (Loans' scheduled payments are left out of the
 * generic 3-day recurring reminder.)
 */
@Injectable()
export class LoanRemindersService {
  private readonly logger = new Logger(LoanRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron('0 7 * * *', {
    name: 'loan-reminders',
    timeZone: 'America/Mexico_City',
  })
  async runDaily(): Promise<void> {
    try {
      const created = await this.remind();
      this.logger.log(`Personal loans: ${created} reminders created`);
    } catch (error) {
      this.logger.error('Personal loan reminders failed', error as Error);
    }
  }

  /** Creates today's reminders (never twice); returns how many. */
  async remind(
    today = localToday().toISOString().slice(0, 10),
  ): Promise<number> {
    const tomorrow = addDays(new Date(`${today}T00:00:00.000Z`), 1)
      .toISOString()
      .slice(0, 10);
    const loans = await this.prisma.debt.findMany({
      where: {
        kind: DebtKind.loan,
        loanType: LoanType.personal,
        status: DebtStatus.active,
        user: { deletionRequestedAt: null },
      },
      include: {
        user: { select: { locale: true } },
        lenderContact: { select: { name: true } },
        payments: { select: { amount: true } },
        charges: { include: { schedule: true } },
        recurringExpense: {
          select: {
            occurrences: {
              where: {
                status: {
                  in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed],
                },
                dueDate: {
                  gte: new Date(`${today}T00:00:00.000Z`),
                  lte: new Date(`${tomorrow}T00:00:00.000Z`),
                },
              },
            },
          },
        },
      },
    });

    let created = 0;
    for (const loan of loans) {
      const [view] = lenderItemsOf(
        [
          {
            id: loan.id,
            name: loan.name,
            installmentAmount:
              loan.installmentAmount === null
                ? null
                : Number(loan.installmentAmount),
            balance: balanceOf(loan),
            charges: loan.charges,
            occurrences: loan.recurringExpense?.occurrences ?? [],
          },
        ],
        today,
      );
      const lender = loan.lenderContact?.name ?? loan.lenderName ?? loan.name;
      for (const [day, kind] of [
        [tomorrow, 'before'],
        [today, 'today'],
      ] as const) {
        const due = (view?.items ?? [])
          .filter((item) => item.dueDate === day)
          .reduce((sum, item) => sum + item.due, 0);
        if (!(due > 0)) continue;
        const fresh = await this.notifications.notify({
          userId: loan.userId,
          type: NotificationType.debt_due,
          ...loanReminderTexts(kind, loan.user.locale ?? 'es', {
            lender,
            amount: Math.round(due * 100) / 100,
          }),
          relatedEntityType: LOAN_REMINDER_ENTITY,
          relatedEntityId: `${loan.id}:${day}:${kind}`,
        });
        if (fresh) created++;
      }
    }
    return created;
  }
}
