import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { LoanInterestMode, LoanType, Prisma } from '@finnit/database';
import {
  installmentDateFits,
  installmentsTotal,
  isInstallmentPaid,
  moveInstallment,
  paymentDayDates,
  spreadDifference,
  type StoredPlan,
} from '@finnit/rules/charge-installments';
import { PrismaService } from '../../services/prisma.service';
import {
  DebtOverpaymentError,
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import {
  addDays,
  dueDatesAfter,
  dueDatesBetween,
  toDateOnly,
} from '../recurring-expenses/schedule.util';
import { DebtsService } from './debts.service';
import {
  isPaidByInstallments,
  paidDueDates,
  syncChargeInstallments,
  syncDebtStatus,
  totalOwedOf,
  writeInstallments,
} from './debt-ledger';
import {
  ChargeSettleMode,
  Debt,
  SettleChargeInstallmentsInput,
  UpdateChargeInstallmentInput,
} from './dto/debt.dto';

const CENT = 0.005;
const cents = (n: number) => Math.round(n * 100) / 100;

/** Due dates looked at when the next installments move with one. */
const SHIFT_HORIZON = 600;

/**
 * The stored installments of financed purchases (`DebtChargeInstallment`):
 * change one (another of the loan's due dates, another amount), make them
 * add up to the purchase's total again, and build them for purchases
 * registered before they were stored.
 */
@Injectable()
export class ChargeScheduleService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChargeScheduleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly debts: DebtsService,
    private readonly recurring: RecurringExpensesService,
  ) {}

  /**
   * Purchases registered before their installments were stored get them
   * once, with the rule that worked them out (nothing they owe changes).
   * Runs in the background: until then the schedule still works them out.
   */
  onApplicationBootstrap(): void {
    void this.backfill().catch((error: Error) =>
      this.logger.warn(`Charge installments backfill failed: ${error.message}`),
    );
  }

  async backfill(): Promise<number> {
    const charges = await this.prisma.debtCharge.findMany({
      where: {
        installments: { not: null },
        schedule: { none: {} },
        debt: {
          OR: [
            { loanType: LoanType.purchase_financing },
            { loanType: LoanType.personal, installmentAmount: null },
          ],
        },
      },
      select: { id: true },
    });
    for (const charge of charges) {
      await this.prisma.$transaction((tx) =>
        syncChargeInstallments(tx, charge.id),
      );
    }
    if (charges.length > 0) {
      this.logger.log(`Stored the installments of ${charges.length} charges`);
    }
    return charges.length;
  }

  /**
   * Changes one open installment of a purchase: another of the loan's due
   * dates (after the previous one; before the next one unless the next ones
   * move too) and/or another amount. The loan's scheduled payments follow.
   */
  async updateInstallment(
    userId: string,
    input: UpdateChargeInstallmentInput,
  ): Promise<Debt> {
    const row = await this.prisma.debtChargeInstallment.findFirst({
      where: { id: input.id, charge: { debt: { userId } } },
      include: {
        charge: {
          include: { schedule: { orderBy: { number: 'asc' } } },
        },
      },
    });
    if (!row) throw new NotFoundError('Installment not found');
    const { charge } = row;
    const debt = await this.prisma.debt.findUniqueOrThrow({
      where: { id: charge.debtId },
      select: { loanType: true, installmentAmount: true },
    });
    // A personal loan's debts have their own dates (deadline, card day).
    const ownDates = isPaidByInstallments(debt);
    const rule = await this.prisma.recurringExpense.findUnique({
      where: { debtId: charge.debtId },
    });
    if (!rule && !ownDates) {
      throw new ValidationError('The loan has no schedule');
    }
    const paid = rule
      ? await paidDueDates(this.prisma, rule.id)
      : new Set<number>();
    if (
      ownDates
        ? Number(row.paidAmount) >= Number(row.amount) ||
          row.number <= charge.installmentsPaid
        : isInstallmentPaid(row, charge.installmentsPaid, paid)
    ) {
      throw new ValidationError('A paid installment cannot change');
    }

    const dueDate = input.dueDate
      ? toDateOnly(new Date(input.dueDate))
      : row.dueDate;
    const amount = input.amount ?? Number(row.amount);
    const shift = input.shiftFollowing ?? false;
    if (input.dueDate && !row.dueDate) {
      throw new ValidationError('An amount without a deadline has no date');
    }
    const moved =
      dueDate !== null &&
      row.dueDate !== null &&
      dueDate.getTime() !== row.dueDate.getTime();
    if (moved && dueDate) {
      if (!ownDates && dueDatesBetween(rule!, dueDate, dueDate).length !== 1) {
        throw new ValidationError(
          "The date is not one of the loan's due dates",
        );
      }
      if (!installmentDateFits(charge.schedule, row.number, dueDate, shift)) {
        throw new ValidationError(
          'The date must fall between the previous and the next installment',
        );
      }
      if (!ownDates && paid.has(dueDate.getTime())) {
        throw new ValidationError('That due date is already paid');
      }
    }
    const earliest = new Date(
      Math.min(row.dueDate?.getTime() ?? 0, dueDate?.getTime() ?? 0),
    );
    // Personal loans' next installments move by months (card payment day).
    const dates =
      shift && moved
        ? ownDates
          ? paymentDayDates(earliest, earliest.getUTCDate(), SHIFT_HORIZON)
          : dueDatesAfter(rule!, addDays(earliest, -1), SHIFT_HORIZON)
        : [];
    const changed: StoredPlan[] =
      row.dueDate && dueDate
        ? moveInstallment(
            charge.schedule.flatMap((r) =>
              r.dueDate ? [{ ...r, dueDate: r.dueDate }] : [],
            ),
            row.number,
            dueDate,
            amount,
            shift,
            dates,
          ).filter(
            // The next ones that moved onto a paid due date stay where they were.
            (next) =>
              next.number === row.number || !paid.has(next.dueDate.getTime()),
          )
        : [{ id: row.id, number: row.number, dueDate: null, amount }];

    await this.prisma.$transaction(async (tx) => {
      await writeInstallments(tx, charge.id, changed, [], new Date());
      await this.recurring.resyncLoanOccurrences(tx, charge.debtId);
      await syncDebtStatus(tx, charge.debtId);
    });
    return this.debts.findById(charge.debtId, userId);
  }

  /**
   * When a purchase's installments don't add up to its total: the total
   * becomes their sum (its interest is then given by that total), or the
   * difference is spread over the installments still open.
   */
  async settle(
    userId: string,
    input: SettleChargeInstallmentsInput,
  ): Promise<Debt> {
    const charge = await this.prisma.debtCharge.findFirst({
      where: { id: input.chargeId, debt: { userId } },
      include: { schedule: { orderBy: { number: 'asc' } } },
    });
    if (!charge) throw new NotFoundError('Charge not found');
    if (charge.schedule.length === 0) {
      throw new ValidationError('The purchase has no installments');
    }
    const rule = await this.prisma.recurringExpense.findUnique({
      where: { debtId: charge.debtId },
    });
    const paid = rule
      ? await paidDueDates(this.prisma, rule.id)
      : new Set<number>();
    const sum = installmentsTotal(charge.schedule);

    await this.prisma.$transaction(async (tx) => {
      if (input.mode === ChargeSettleMode.total) {
        if (sum + CENT < Number(charge.principal)) {
          throw new ValidationError(
            'The installments add up to less than the purchase',
          );
        }
        await this.checkNotOverpaid(tx, charge.debtId, charge.id, sum);
        await tx.debtCharge.update({
          where: { id: charge.id },
          data: {
            totalToRepay: sum,
            // The rate no longer gives that total: it is given by itself.
            interestMode: LoanInterestMode.total_amount,
            interestRateAnnual: null,
            includesVat: false,
          },
        });
      } else {
        const changed = spreadDifference(
          charge.schedule,
          Number(charge.totalToRepay),
          (row) => isInstallmentPaid(row, charge.installmentsPaid, paid),
        );
        if (!changed) {
          throw new ValidationError(
            'No open installment can take the difference',
          );
        }
        await writeInstallments(tx, charge.id, changed, [], new Date());
      }
      await this.recurring.resyncLoanOccurrences(tx, charge.debtId);
      await syncDebtStatus(tx, charge.debtId);
    });
    return this.debts.findById(charge.debtId, userId);
  }

  /** A smaller total must still cover what was already paid on the loan. */
  private async checkNotOverpaid(
    tx: Prisma.TransactionClient,
    debtId: string,
    chargeId: string,
    total: number,
  ) {
    const debt = await tx.debt.findUniqueOrThrow({
      where: { id: debtId },
      include: { charges: true, payments: true },
    });
    const owed = totalOwedOf({
      ...debt,
      charges: debt.charges.map((c) =>
        c.id === chargeId ? { ...c, totalToRepay: total } : c,
      ),
    });
    const paid = debt.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    if (paid > owed + CENT) {
      throw new DebtOverpaymentError(
        `Payments made (${cents(paid)}) exceed the new amount to repay (${owed})`,
      );
    }
  }
}
