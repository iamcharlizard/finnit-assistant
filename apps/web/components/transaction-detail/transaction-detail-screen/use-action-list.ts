'use client';

import { useTranslations } from 'next-intl';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  CalendarClock,
  CalendarRange,
  CopyCheck,
  CreditCardCheck,
  Landmark,
  RefreshCw,
  Repeat,
  RotateCcw,
  Trash2,
  Undo2,
  Unlink,
} from 'lucide-react';

import type { TransactionDetailData } from '@/lib/transaction-detail/load';
import type { DetailAction, DetailDialog } from './types';
import type { DetailCommands } from './use-detail-commands';

/** The pieces of `useMovementActions` the menu uses. */
interface MovementActions {
  busy: boolean;
  askCancel: (target: { id: string }) => unknown;
  restore: (id: string) => void;
}

/**
 * The "⋯" menu: every action the movement allows besides "Editar",
 * deleting last.
 */
export function useActionList({
  view,
  commands,
  movement,
  askDelete,
  open,
}: {
  view: TransactionDetailData['view'];
  commands: DetailCommands;
  movement: MovementActions;
  askDelete: () => void;
  open: (dialog: DetailDialog) => void;
}): DetailAction[] {
  const tt = useTranslations('transaction');
  const tx = useTranslations('transfers');
  const tl = useTranslations('debts.links');
  const { applying } = commands;
  const recurringLink = view.recurring;
  const all: (DetailAction | false | null | undefined)[] = [
    view.convertSource && {
      key: 'convert',
      label: tx('convert.action'),
      icon: ArrowLeftRight,
      run: () => open('convert'),
    },
    view.convertSource &&
      view.canRecordCardPayment && {
        key: 'cardPayment',
        label: tx('cardPayment.action'),
        icon: CreditCardCheck,
        run: () => open('cardPayment'),
      },
    view.counterpart?.converted && {
      key: 'undo',
      label: tx('undo.action'),
      icon: Undo2,
      run: () => commands.askUndo(view.counterpart!.transferId),
      disabled: applying,
    },
    view.canLinkRecurring && {
      key: 'linkRecurring',
      label: tt('linkRecurring.action'),
      icon: Repeat,
      run: () => open('linkRecurring'),
    },
    recurringLink && {
      key: 'unlinkRecurring',
      label: tt('unlinkRecurring.action'),
      icon: Unlink,
      run: () => commands.askUnlinkRecurring(recurringLink.occurrenceId),
      disabled: applying,
    },
    view.canLinkCardInstallment && {
      key: 'linkCardInstallment',
      label: tt('linkCardInstallment.action'),
      icon: CalendarClock,
      run: () => open('linkCardInstallment'),
    },
    // The dialog shows the purchase it is and asks before unlinking.
    view.installmentsPurchase && {
      key: 'unlinkCardInstallment',
      label: tt('unlinkCardInstallment.action'),
      icon: Unlink,
      run: () => open('linkCardInstallment'),
    },
    view.canLinkInstallmentsReversal && {
      key: 'linkInstallmentsReversal',
      label: tt('installmentsReversal.action'),
      icon: CalendarRange,
      run: () => open('linkInstallmentsReversal'),
    },
    view.installmentsReversal && {
      key: 'unlinkInstallmentsReversal',
      label: tt('installmentsReversal.unlink'),
      icon: Unlink,
      run: () => open('linkInstallmentsReversal'),
    },
    view.canLinkLoan && {
      key: 'linkLoan',
      label: tl('linkAction'),
      icon: Landmark,
      run: () => open('linkLoan'),
    },
    // "Desligar de …" once per loan when it pays several.
    ...view.loanUnlinks.map((loan) => ({
      key: `unlinkLoan:${loan.occurrenceId}`,
      label:
        view.loanUnlinks.length > 1
          ? tl('unlink.fromNamed', { name: loan.name })
          : tl('unlink.fromLoan'),
      icon: Unlink,
      run: () => open(`unlinkLoan:${loan.occurrenceId}`),
    })),
    view.mergeable && {
      key: 'merge',
      label: tt('markDuplicate'),
      icon: CopyCheck,
      run: () => open('merge'),
    },
    view.bankDifference && {
      key: 'recalculate',
      label: tt('bankDifference.recalculate'),
      icon: RefreshCw,
      run: () => commands.recalculate(view.bankDifference!.accountId),
      disabled: applying,
    },
    view.turn && {
      key: 'direction',
      label: tt(
        view.turn.to === 'income'
          ? 'direction.toIncome'
          : 'direction.toExpense',
      ),
      icon: view.turn.to === 'income' ? ArrowDownLeft : ArrowUpRight,
      run: () => open('direction'),
    },
    view.canCancel && {
      key: 'cancel',
      label: tt('cancel.action'),
      icon: Ban,
      run: () => void movement.askCancel({ id: view.id }),
      disabled: movement.busy,
    },
    view.cancelled && {
      key: 'restore',
      label: tt('cancel.restore'),
      icon: RotateCcw,
      run: () => movement.restore(view.id),
      disabled: movement.busy,
    },
    view.deleteBlock === null && {
      key: 'delete',
      label: tt('delete'),
      icon: Trash2,
      run: askDelete,
      disabled: movement.busy,
      destructive: true,
    },
  ];
  return all.filter((action): action is DetailAction => Boolean(action));
}
