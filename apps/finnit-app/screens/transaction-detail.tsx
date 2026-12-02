import * as React from 'react';
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  CalendarClock,
  CheckCheck,
  PencilLine,
  CopyCheck,
  CreditCardCheck,
  Landmark,
  RefreshCw,
  Repeat,
  RotateCcw,
  Trash2,
  Undo2,
  Unlink,
} from 'lucide-react-native';

import { dayKeyOf, todayKey } from '@finnit/core/finance/dates';
import {
  deleteTransaction,
  deleteTransfer,
  transactionErrorMessage,
  updateTransaction,
} from '@finnit/core/transaction-detail/api';
import {
  TRANSACTION_DETAIL_QUERY,
  buildTransactionDetailData,
  type TransactionDetailResult,
} from '@finnit/core/transaction-detail/request';
import { runPaymentAction } from '@finnit/core/recurring/api';
import {
  cancelTransaction,
  cancellationNote,
  loadCancellationCheck,
  restoreTransaction,
} from '@finnit/core/transaction-detail/cancellation';
import {
  UNDO_TRANSFER_CONVERSION_MUTATION,
  type ConvertMode,
} from '@finnit/core/transfers/convert';
import { TwScrollView, TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { MergeDuplicateSheet } from '@/components/duplicates/merge-duplicate-sheet';
import { LinkLoanSheet } from '@/components/loan-links/link-loan-sheet';
import { UnlinkLoanSheet } from '@/components/loan-links/unlink-loan-sheet';
import { LinkRecurringSheet } from '@/components/recurring-links/link-recurring-sheet';
import { LinkCardInstallmentSheet } from '@/components/card-installments/link-card-installment-sheet';
import { ConvertTransferSheet } from '@/components/transfers/convert-transfer-sheet';
import {
  ActionsList,
  type DetailAction,
} from '@/components/transaction-detail/actions-list';
import { parseDetailAction } from '@/lib/transactions/detail-action';
import { recalculateBankDifference } from '@finnit/core/transaction-detail/bank-difference';
import {
  BodySkeleton,
  SummarySkeleton,
} from '@/components/transaction-detail/detail-skeleton';
import { AttachmentsSection } from '@/components/transaction-detail/attachments-section';
import { DirectionSheet } from '@/components/transaction-detail/direction-sheet';
import { TransactionEditSheet } from '@/components/transaction-detail/transaction-edit-sheet';
import { TransactionFacts } from '@/components/transaction-detail/transaction-facts';
import { TransactionSummary } from '@/components/transaction-detail/transaction-summary';
import { useGql } from '@/lib/graphql/runner';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import {
  emitTransactionsChanged,
  useOnTransactionsChanged,
} from '@/lib/transactions/events';

/** The screen's floating header (status bar aside), left visible above the sheet. */
const APP_HEADER_SPACE = 88;

/** How long the sheet takes to come up before a confirmation shows over it. */
const SHEET_SETTLE_MS = 350;

/**
 * One movement in a sheet rising from below (the web's drawer / modal): its
 * data, "Editar" and every other action listed under it. The list's "⋮"
 * menu opens it with `action` to run one right away.
 */
export function TransactionDetailScreen() {
  const { id, action: requested } = useLocalSearchParams<{
    id: string;
    action?: string;
  }>();
  const t = useTranslations('transaction');
  const tx = useTranslations('transfers');
  const th = useTranslations('history');
  const tc = useTranslations('common');
  const tl = useTranslations('debts.links');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const today = todayKey();
  const [editing, setEditing] = React.useState(false);
  const [cardSheet, setCardSheet] = React.useState(false);
  const [turning, setTurning] = React.useState(false);
  const [convertSheet, setConvertSheet] = React.useState<ConvertMode | null>(
    null,
  );
  const [loanSheet, setLoanSheet] = React.useState<'link' | 'unlink' | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  const [merging, setMerging] = React.useState(false);
  const [recurringSheet, setRecurringSheet] = React.useState(false);

  const {
    view: data,
    loading,
    error,
    refresh,
  } = useView({
    query: TRANSACTION_DETAIL_QUERY,
    variables: { id },
    build: (result: TransactionDetailResult, loc) =>
      buildTransactionDetailData(result, today, loc),
  });

  // Unlocked with the PIN (or changed elsewhere): reload.
  useOnTransactionsChanged((changedId) => {
    if (changedId === null) refresh();
  });

  const changed = () => {
    refresh();
    emitTransactionsChanged(id);
  };

  function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    action()
      .then(() => {
        toast.success(done);
        changed();
      })
      .catch((e: unknown) => toast.error(transactionErrorMessage(e, l.t)))
      .finally(() => setBusy(false));
  }

  /** "Recalcular con el saldo del banco": it may go (the balances match now). */
  function recalculate(accountId: string) {
    setBusy(true);
    recalculateBankDifference(accountId, gql)
      .then((linked) => {
        if (linked) toast.success(t('bankDifference.done'));
        else toast.error(t('bankDifference.notLinked'));
        emitTransactionsChanged(id);
        router.back();
      })
      .catch((e: unknown) => toast.error(transactionErrorMessage(e, l.t)))
      .finally(() => setBusy(false));
  }

  /** The statement's word on it, or the reminder to check it. */
  async function statementNote(movementId: string): Promise<string> {
    setBusy(true);
    const check = await loadCancellationCheck(movementId, gql);
    setBusy(false);
    return cancellationNote(check, l);
  }

  const cancelIt = (movementId: string) =>
    run(() => cancelTransaction(movementId, gql), t('cancel.done'));

  async function askCancel() {
    if (!data) return;
    const movementId = data.view.id;
    const note = await statementNote(movementId);
    Alert.alert(
      t('cancel.title'),
      [t('cancel.description'), note].join('\n\n'),
      [
        { text: tc('cancel'), style: 'cancel' },
        { text: t('cancel.confirm'), onPress: () => cancelIt(movementId) },
      ],
    );
  }

  async function askDelete() {
    if (!data) return;
    const view = data.view;
    // On a card, deleting also offers marking it cancelled (with what its
    // statement shows).
    const note = view.canCancel ? await statementNote(view.id) : null;
    const description = [
      t('deleteDescription', { account: view.accountLabel }),
      ...view.deleteNotes,
      ...(note ? [t('cancel.deleteSuggestion'), note] : []),
    ].join('\n\n');
    Alert.alert(t('deleteTitle'), description, [
      { text: tc('cancel'), style: 'cancel' },
      ...(view.canCancel
        ? [{ text: t('cancel.action'), onPress: () => cancelIt(view.id) }]
        : []),
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          deleteTransaction(data.view.id, gql)
            .then(() => {
              toast.success(t('toasts.deleted'));
              emitTransactionsChanged(id);
              router.back();
            })
            .catch((e: unknown) => {
              toast.error(transactionErrorMessage(e, l.t));
              setBusy(false);
            });
        },
      },
    ]);
  }

  /** The whole transfer: the sides made for it go, bank ones stay as expense or income. */
  function askDeleteTransfer(transferId: string) {
    Alert.alert(th('deleteTransferTitle'), th('deleteTransferDescription'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: th('deleteTransfer'),
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          deleteTransfer(transferId, gql)
            .then(() => {
              toast.success(th('transferDeleted'));
              emitTransactionsChanged(null);
              router.back();
            })
            .catch((e: unknown) => {
              toast.error(transactionErrorMessage(e, l.t));
              setBusy(false);
            });
        },
      },
    ]);
  }

  function askUndo(transferId: string) {
    Alert.alert(tx('undo.title'), tx('undo.description'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: tx('undo.confirm'),
        onPress: () =>
          run(
            () => gql(UNDO_TRANSFER_CONVERSION_MUTATION, { transferId }),
            tx('undo.done'),
          ),
      },
    ]);
  }

  function askUnlinkRecurring(occurrenceId: string) {
    Alert.alert(t('unlinkRecurring.title'), t('unlinkRecurring.description'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('unlinkRecurring.confirm'),
        onPress: () =>
          run(
            () => runPaymentAction('reopen', occurrenceId, gql),
            t('unlinkRecurring.done'),
          ),
      },
    ]);
  }

  const view = data?.view;
  const actions: DetailAction[] = view
    ? [
        {
          key: 'edit',
          label: t('edit'),
          icon: PencilLine,
          run: () => setEditing(true),
        },
        ...(view.inProcess
          ? [
              {
                key: 'applied',
                label: t('markApplied'),
                icon: CheckCheck,
                disabled: busy,
                run: () =>
                  run(
                    () => updateTransaction(view.id, { inProcess: false }, gql),
                    t('markedApplied'),
                  ),
              },
            ]
          : []),
        ...(view.convertSource
          ? [
              {
                key: 'convert',
                label: tx('convert.action'),
                icon: ArrowLeftRight,
                run: () => setConvertSheet('transfer'),
              },
            ]
          : []),
        ...(view.convertSource && view.canRecordCardPayment
          ? [
              {
                key: 'cardPayment',
                label: tx('cardPayment.action'),
                icon: CreditCardCheck,
                run: () => setConvertSheet('cardPayment'),
              },
            ]
          : []),
        ...(view.counterpart?.converted
          ? [
              {
                key: 'undo',
                label: tx('undo.action'),
                icon: Undo2,
                disabled: busy,
                run: () => askUndo(view.counterpart!.transferId),
              },
            ]
          : []),
        ...(view.canLinkRecurring
          ? [
              {
                key: 'linkRecurring',
                label: t('linkRecurring.action'),
                icon: Repeat,
                run: () => setRecurringSheet(true),
              },
            ]
          : []),
        ...(view.recurring
          ? [
              {
                key: 'unlinkRecurring',
                label: t('unlinkRecurring.action'),
                icon: Unlink,
                disabled: busy,
                run: () => askUnlinkRecurring(view.recurring!.occurrenceId),
              },
            ]
          : []),
        ...(view.canLinkCardInstallment
          ? [
              {
                key: 'linkCardInstallment',
                label: t('linkCardInstallment.action'),
                icon: CalendarClock,
                run: () => setCardSheet(true),
              },
            ]
          : []),
        ...(view.canLinkLoan
          ? [
              {
                key: 'linkLoan',
                label: tl('linkAction'),
                icon: Landmark,
                run: () => setLoanSheet('link'),
              },
            ]
          : []),
        ...(view.loan?.occurrenceId
          ? [
              {
                key: 'unlinkLoan',
                label: tl('unlink.action'),
                icon: Unlink,
                run: () => setLoanSheet('unlink'),
              },
            ]
          : []),
        ...(view.mergeable
          ? [
              {
                key: 'merge',
                label: t('markDuplicate'),
                icon: CopyCheck,
                run: () => setMerging(true),
              },
            ]
          : []),
        ...(view.bankDifference
          ? [
              {
                key: 'recalculate',
                label: t('bankDifference.recalculate'),
                icon: RefreshCw,
                disabled: busy,
                run: () => recalculate(view.bankDifference!.accountId),
              },
            ]
          : []),
        ...(view.turn
          ? [
              {
                key: 'direction',
                label: t(
                  view.turn.to === 'income'
                    ? 'direction.toIncome'
                    : 'direction.toExpense',
                ),
                icon: view.turn.to === 'income' ? ArrowDownLeft : ArrowUpRight,
                run: () => setTurning(true),
              },
            ]
          : []),
        ...(view.canCancel
          ? [
              {
                key: 'cancel',
                label: t('cancel.action'),
                icon: Ban,
                disabled: busy,
                run: () => void askCancel(),
              },
            ]
          : []),
        ...(view.cancelled
          ? [
              {
                key: 'restore',
                label: t('cancel.restore'),
                icon: RotateCcw,
                disabled: busy,
                run: () =>
                  run(
                    () => restoreTransaction(view.id, gql),
                    t('cancel.restored'),
                  ),
              },
            ]
          : []),
        ...(view.counterpart
          ? [
              {
                key: 'deleteTransfer',
                label: th('deleteTransfer'),
                icon: Trash2,
                disabled: busy,
                destructive: true,
                run: () => askDeleteTransfer(view.counterpart!.transferId),
              },
            ]
          : []),
        ...(view.deleteBlock === null
          ? [
              {
                key: 'delete',
                label: t('delete'),
                icon: Trash2,
                disabled: busy,
                destructive: true,
                run: () => void askDelete(),
              },
            ]
          : []),
      ]
    : [];
  // The sheet fits its content, up to where the screen's header still
  // shows above it (the sheet adds the home indicator's room below).
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [fixedHeight, setFixedHeight] = React.useState(0);
  const [contentHeight, setContentHeight] = React.useState(0);
  const maxHeight =
    windowHeight - insets.top - APP_HEADER_SPACE - insets.bottom;
  const sheetHeight =
    contentHeight > 0 ? Math.min(maxHeight, contentHeight) : maxHeight;

  // The "⋮" menu's choice, run once the movement has loaded: sheets open
  // right away (state set while rendering), confirmations after.
  const [wanted, setWanted] = React.useState(() =>
    parseDetailAction(requested),
  );
  if (
    wanted &&
    view &&
    (wanted === 'edit' || wanted === 'convert' || wanted === 'direction')
  ) {
    setWanted(null);
    if (wanted === 'edit') setEditing(true);
    else if (wanted === 'convert' && view.convertSource)
      setConvertSheet('transfer');
    else if (wanted === 'direction' && view.turn) setTurning(true);
  }
  const confirmed = React.useRef(false);
  React.useEffect(() => {
    if (!view || confirmed.current) return;
    const confirm =
      wanted === 'cancel' && view.canCancel
        ? askCancel
        : wanted === 'delete' && view.deleteBlock === null
          ? askDelete
          : null;
    if (!confirm) return;
    // After the sheet has come up, so the alert shows over it.
    const timer = setTimeout(() => {
      confirmed.current = true;
      void confirm();
    }, SHEET_SETTLE_MS);
    return () => clearTimeout(timer);
    // Runs when the movement arrives; the handlers read the latest state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, view]);

  return (
    <TwView className="bg-popover" style={{ height: sheetHeight }}>
      {/* react-native-screens looks for a sheet's ScrollView along the
          first-child path and stretches it over the whole sheet: this
          empty first child ends that search. The scroll fills the sheet
          anyway and starts under the fixed top, which covers it. */}
      <View collapsable={false} />
      <TwScrollView
        style={StyleSheet.absoluteFill}
        contentContainerClassName="gap-5 px-5"
        contentContainerStyle={{
          paddingTop: fixedHeight + 20,
          paddingBottom: 24,
        }}
        onContentSizeChange={(_, height) => setContentHeight(height)}
      >
        {loading && !data ? (
          <BodySkeleton />
        ) : error && !data ? (
          <TwView className="items-center gap-3 py-16">
            <Text className="text-center text-sm text-on-surface-variant">
              {tc('unreachable')}
            </Text>
            <Button variant="outline" label={tc('retry')} onPress={refresh} />
          </TwView>
        ) : null}
        {data && view ? (
          <TwView className="gap-5">
            {view.bankDifference ? (
              <TwView className="gap-1 rounded-card bg-track p-4">
                <Text weight="bold" className="text-sm">
                  {t('bankDifference.title')}
                </Text>
                <Text className="text-sm text-on-surface-variant">
                  {t('bankDifference.explain')}
                </Text>
              </TwView>
            ) : null}
            <TransactionFacts
              view={view}
              merchant={data.form.merchantName}
              description={data.form.description}
            />
            <ActionsList title={t('actionsTitle')} actions={actions} />
            {view.deleteBlock ? (
              <Text className="-mt-2 px-1 text-xs text-on-surface-variant">
                {t(`deleteBlocked.${view.deleteBlock}`)}
              </Text>
            ) : null}
            <AttachmentsSection
              transactionId={view.id}
              attachments={view.attachments}
              onChanged={changed}
            />
            {merging ? (
              <MergeDuplicateSheet
                transaction={data.transaction}
                onClose={() => setMerging(false)}
                onMerged={(keptId) => {
                  setMerging(false);
                  toast.success(l.t('duplicates.toasts.merged'));
                  emitTransactionsChanged(null);
                  // This one may be the copy that went: show the one that stays.
                  if (keptId === view.id) refresh();
                  else
                    router.replace({
                      pathname: '/transaction/[id]',
                      params: { id: keptId },
                    });
                }}
              />
            ) : null}
            {recurringSheet ? (
              <LinkRecurringSheet
                transaction={data.transaction}
                onClose={() => setRecurringSheet(false)}
                onLinked={(name) => {
                  setRecurringSheet(false);
                  toast.success(t('linkRecurring.done', { name }));
                  changed();
                }}
              />
            ) : null}
            {convertSheet && view.convertSource ? (
              <ConvertTransferSheet
                source={view.convertSource}
                mode={convertSheet}
                onClose={() => setConvertSheet(null)}
                onConverted={() => {
                  const mode = convertSheet;
                  setConvertSheet(null);
                  toast.success(
                    tx(
                      mode === 'cardPayment'
                        ? 'cardPayment.done'
                        : 'convert.done',
                    ),
                  );
                  changed();
                }}
              />
            ) : null}
            {turning && view?.turn ? (
              <DirectionSheet
                change={view.turn}
                account={view.accountLabel}
                onClose={() => setTurning(false)}
                onChanged={() => {
                  setTurning(false);
                  changed();
                }}
              />
            ) : null}
            {cardSheet ? (
              <LinkCardInstallmentSheet
                transaction={data.transaction}
                onClose={() => setCardSheet(false)}
                onChanged={(message) => {
                  setCardSheet(false);
                  toast.success(message);
                  changed();
                }}
                onCreate={() => {
                  setCardSheet(false);
                  router.push({
                    pathname: '/new-debt',
                    params: {
                      kind: 'card_installments',
                      account: data.transaction.accountId,
                      amount: data.transaction.amount.toFixed(2),
                      date: dayKeyOf(data.transaction.txnDate),
                      name: view.title,
                      tx: data.transaction.id,
                    },
                  });
                }}
              />
            ) : null}
            {loanSheet === 'link' ? (
              <LinkLoanSheet
                transactionId={view.id}
                amountLabel={view.amount}
                onClose={() => setLoanSheet(null)}
                onLinked={(name) => {
                  setLoanSheet(null);
                  toast.success(tl('done', { name }));
                  changed();
                }}
              />
            ) : null}
            {loanSheet === 'unlink' && view.loan?.occurrenceId ? (
              <UnlinkLoanSheet
                occurrenceId={view.loan.occurrenceId}
                onClose={() => setLoanSheet(null)}
                onUnlinked={() => {
                  setLoanSheet(null);
                  toast.success(tl('unlink.done'));
                  changed();
                }}
              />
            ) : null}
            {editing ? (
              <TransactionEditSheet
                open
                transactionId={view.id}
                initial={data.form}
                rules={view.rules}
                subject={view.name}
                currency={data.currency}
                accounts={data.accounts}
                categories={data.categories}
                categoryKind={data.categoryKind}
                isTransfer={view.counterpart !== null}
                imported={view.sourceKind !== 'manual'}
                today={today}
                onClose={() => setEditing(false)}
                onSaved={(didChange) => {
                  setEditing(false);
                  if (!didChange) {
                    toast.info(t('toasts.noChanges'));
                    return;
                  }
                  toast.success(t('toasts.saved'));
                  changed();
                }}
              />
            ) : null}
          </TwView>
        ) : null}
      </TwScrollView>
      {/* Fixed: the movement's card (type, name, amount and the X). */}
      <TwView
        onLayout={(event) => setFixedHeight(event.nativeEvent.layout.height)}
        className="bg-popover px-5 pt-6"
        style={{ position: 'absolute', left: 0, right: 0, top: 0 }}
      >
        {!view && loading ? <SummarySkeleton /> : null}
        {view ? (
          <TransactionSummary
            view={view}
            onUnlock={() => router.push('/privacy-unlock')}
            onClose={() => router.back()}
          />
        ) : null}
      </TwView>
    </TwView>
  );
}
