import {
  AddDebtChargeInput,
  SettleChargeInstallmentsInput,
  UpdateChargeInstallmentInput,
  UpdateDebtChargeInput,
} from '../../debts/dto/debt.dto';
import {
  checkedBy,
  input,
  optionalId,
  required,
  restore,
  text,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** A loan's purchases (charges) and their stored installments. */
export function debtChargeHandlers({
  prisma,
  loans,
  chargeSchedule,
}: HandlerDeps): Handlers {
  const checked = checkedBy(prisma);
  return {
    'DebtCharge.restore': restore(async (row, related, userId, newId) => {
      const restoredCharge = await loans.addCharge(
        userId,
        await input(AddDebtChargeInput, {
          debtId: row.debtId,
          date: String(row.date),
          description: row.description ?? undefined,
          principal: Number(row.principal),
          installments: row.installments ?? undefined,
          interestMode: row.interestMode ?? undefined,
          interestRateAnnual:
            row.interestRateAnnual === null ||
            row.interestRateAnnual === undefined
              ? undefined
              : Number(row.interestRateAnnual),
          includesVat: Boolean(row.includesVat),
          totalToRepay:
            row.totalToRepay === null || row.totalToRepay === undefined
              ? undefined
              : Number(row.totalToRepay),
          firstPaymentDate: row.firstPaymentDate
            ? text(row.firstPaymentDate)
            : undefined,
          destination: 'purchase',
        }),
        { chargeId: newId },
      );
      // The installments the user had changed come back as they were.
      for (const installment of related.installments ?? []) {
        if (!installment.editedAt) continue;
        try {
          await chargeSchedule.updateInstallment(
            userId,
            await input(UpdateChargeInstallmentInput, {
              id: `${newId}#${String(installment.number)}`,
              dueDate: text(installment.dueDate),
              amount: Number(installment.amount),
            }),
          );
        } catch {
          // A date that no longer fits (or is paid): it keeps the new one.
        }
      }
      return restoredCharge;
    }),
    'Debt.addCharge': async (userId, op) =>
      loans.addCharge(userId, await input(AddDebtChargeInput, op.args?.input), {
        chargeId: optionalId(op.args?.chargeId),
      }),
    'DebtCharge.update': checked('DebtCharge', async (userId, op) =>
      loans.updateCharge(
        userId,
        required(op.entityId),
        await input(UpdateDebtChargeInput, op.args?.input),
      ),
    ),
    'DebtCharge.settle': checked('DebtCharge', async (userId, op) =>
      chargeSchedule.settle(
        userId,
        await input(SettleChargeInstallmentsInput, {
          ...((op.args?.input as object | undefined) ?? {}),
          chargeId: required(op.entityId),
        }),
      ),
    ),
    'DebtChargeInstallment.update': checked(
      'DebtChargeInstallment',
      async (userId, op) =>
        chargeSchedule.updateInstallment(
          userId,
          await input(UpdateChargeInstallmentInput, {
            ...((op.args?.input as object | undefined) ?? {}),
            id: required(op.entityId),
          }),
        ),
    ),
    'DebtCharge.delete': checked('DebtCharge', (userId, op) =>
      loans.deleteCharge(userId, required(op.entityId)),
    ),
  };
}
