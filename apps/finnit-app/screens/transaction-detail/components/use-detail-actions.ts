import { useTranslations } from 'use-intl';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  CalendarClock,
  CalendarSync,
  CheckCheck,
  CopyCheck,
  CreditCardCheck,
  Landmark,
  PencilLine,
  RefreshCw,
  Repeat,
  RotateCcw,
  Trash2,
  Undo2,
  Unlink,
  type LucideIcon,
} from 'lucide-react-native';

import {
  detailActionKeys,
  type DetailMenuAction,
} from '@finnit/core/transaction-detail/actions';
import type { TransactionDetailView } from '@finnit/core/transaction-detail/view';

import type { DetailAction } from '@/components/transaction-detail/actions-list';
import type { DetailCommands } from './use-detail-commands';
import type { DetailSheet } from './detail-sheets';

type ActionSpec = Omit<DetailAction, 'key'>;

/** The detail's action list: each action's label, icon and what it runs. */
export function useDetailActions(
  view: TransactionDetailView | undefined,
  commands: DetailCommands,
  open: (sheet: DetailSheet) => void,
): DetailAction[] {
  const t = useTranslations('transaction');
  const tx = useTranslations('transfers');
  const th = useTranslations('history');
  const tl = useTranslations('debts.links');
  if (!view) return [];
  const { busy } = commands;

  const spec = (key: DetailMenuAction): ActionSpec => {
    switch (key) {
      case 'edit':
        return { label: t('edit'), icon: PencilLine, run: () => open({ name: 'edit' }) };
      case 'applied':
        return { label: t('markApplied'), icon: CheckCheck, disabled: busy, run: () => commands.markApplied(view.id) };
      case 'convert':
        return { label: tx('convert.action'), icon: ArrowLeftRight, run: () => open({ name: 'convert', mode: 'transfer' }) };
      case 'cardPayment':
        return { label: tx('cardPayment.action'), icon: CreditCardCheck, run: () => open({ name: 'convert', mode: 'cardPayment' }) };
      case 'undo':
        return { label: tx('undo.action'), icon: Undo2, disabled: busy, run: () => commands.askUndo(view.counterpart!.transferId) };
      case 'linkRecurring':
        return { label: t('linkRecurring.action'), icon: Repeat, run: () => open({ name: 'recurring' }) };
      case 'unlinkRecurring':
        return {
          label: t('unlinkRecurring.action'),
          icon: Unlink,
          disabled: busy,
          run: () => commands.askUnlinkRecurring(view.recurring!.occurrenceId),
        };
      case 'linkCardInstallment':
        return { label: t('linkCardInstallment.action'), icon: CalendarClock, run: () => open({ name: 'card' }) };
      case 'unlinkCardInstallment':
        // The sheet shows the purchase it is and asks before unlinking.
        return { label: t('unlinkCardInstallment.action'), icon: Unlink, run: () => open({ name: 'card' }) };
      case 'linkInstallmentsReversal':
        return { label: t('installmentsReversal.action'), icon: CalendarSync, run: () => open({ name: 'reversal' }) };
      case 'unlinkInstallmentsReversal':
        // The sheet shows what it's linked to and asks before unlinking.
        return { label: t('installmentsReversal.unlink'), icon: Unlink, run: () => open({ name: 'reversal' }) };
      case 'linkLoan':
        return { label: tl('linkAction'), icon: Landmark, run: () => open({ name: 'linkLoan' }) };
      case 'unlinkLoan': {
        // One per loan (listed apart below); this is the first one.
        const [loan] = view.loanUnlinks;
        return { label: tl('unlink.fromLoan'), icon: Unlink, run: () => loan && open({ name: 'unlinkLoan', occurrenceId: loan.occurrenceId }) };
      }
      case 'merge':
        return { label: t('markDuplicate'), icon: CopyCheck, run: () => open({ name: 'merge' }) };
      case 'recalculate':
        return {
          label: t('bankDifference.recalculate'),
          icon: RefreshCw,
          disabled: busy,
          run: () => commands.recalculate(view.bankDifference!.accountId),
        };
      case 'direction': {
        const toIncome = view.turn!.to === 'income';
        const icon: LucideIcon = toIncome ? ArrowDownLeft : ArrowUpRight;
        return {
          label: t(toIncome ? 'direction.toIncome' : 'direction.toExpense'),
          icon,
          run: () => open({ name: 'direction' }),
        };
      }
      case 'cancel':
        return { label: t('cancel.action'), icon: Ban, disabled: busy, run: () => void commands.askCancel() };
      case 'restore':
        return { label: t('cancel.restore'), icon: RotateCcw, disabled: busy, run: () => commands.restore(view.id) };
      case 'deleteTransfer':
        return {
          label: th('deleteTransfer'),
          icon: Trash2,
          disabled: busy,
          destructive: true,
          run: () => commands.askDeleteTransfer(view.counterpart!.transferId),
        };
      case 'delete':
        return { label: t('delete'), icon: Trash2, disabled: busy, destructive: true, run: () => void commands.askDelete() };
    }
  };

  return detailActionKeys(view).flatMap((key): DetailAction[] =>
    // "Desligar de …" once per loan when it pays several.
    key === 'unlinkLoan' && view.loanUnlinks.length > 1
      ? view.loanUnlinks.map((loan) => ({
          key: `unlinkLoan:${loan.occurrenceId}`,
          label: tl('unlink.fromNamed', { name: loan.name }),
          icon: Unlink,
          run: () => open({ name: 'unlinkLoan', occurrenceId: loan.occurrenceId }),
        }))
      : [{ key, ...spec(key) }],
  );
}
