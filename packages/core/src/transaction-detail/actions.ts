import type { TransactionDetailView } from './view';

/** An action a movement's detail lists under its data. */
export type DetailMenuAction =
  | 'edit'
  | 'applied'
  | 'convert'
  | 'cardPayment'
  | 'undo'
  | 'linkRecurring'
  | 'unlinkRecurring'
  | 'linkCardInstallment'
  | 'unlinkCardInstallment'
  | 'linkInstallmentsReversal'
  | 'unlinkInstallmentsReversal'
  | 'linkLoan'
  | 'unlinkLoan'
  | 'merge'
  | 'recalculate'
  | 'direction'
  | 'cancel'
  | 'restore'
  | 'deleteTransfer'
  | 'delete';

type ActionFacts = Pick<
  TransactionDetailView,
  | 'inProcess'
  | 'convertSource'
  | 'canRecordCardPayment'
  | 'counterpart'
  | 'canLinkRecurring'
  | 'recurring'
  | 'canLinkCardInstallment'
  | 'canLinkInstallmentsReversal'
  | 'installmentsReversal'
  | 'canLinkLoan'
  | 'loan'
  | 'loanUnlinks'
  | 'installmentsPurchase'
  | 'mergeable'
  | 'bankDifference'
  | 'turn'
  | 'canCancel'
  | 'cancelled'
  | 'deleteBlock'
>;

/**
 * The actions a movement offers, in the order its detail lists them:
 * "Editar" first, deleting last.
 */
export function detailActionKeys(view: ActionFacts): DetailMenuAction[] {
  const keys: [DetailMenuAction, boolean][] = [
    ['edit', true],
    ['applied', view.inProcess],
    ['convert', Boolean(view.convertSource)],
    ['cardPayment', Boolean(view.convertSource) && view.canRecordCardPayment],
    ['undo', Boolean(view.counterpart?.converted)],
    ['linkRecurring', view.canLinkRecurring],
    ['unlinkRecurring', Boolean(view.recurring)],
    ['linkCardInstallment', view.canLinkCardInstallment],
    ['unlinkCardInstallment', Boolean(view.installmentsPurchase)],
    ['linkInstallmentsReversal', view.canLinkInstallmentsReversal],
    ['unlinkInstallmentsReversal', Boolean(view.installmentsReversal)],
    ['linkLoan', view.canLinkLoan],
    ['unlinkLoan', view.loanUnlinks.length > 0],
    ['merge', view.mergeable],
    ['recalculate', Boolean(view.bankDifference)],
    ['direction', Boolean(view.turn)],
    ['cancel', view.canCancel],
    ['restore', view.cancelled],
    ['deleteTransfer', Boolean(view.counterpart)],
    ['delete', view.deleteBlock === null],
  ];
  return keys.filter(([, shown]) => shown).map(([key]) => key);
}
