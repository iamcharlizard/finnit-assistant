import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { todayKey } from '@finnit/core/finance/dates';
import {
  TRANSACTION_DETAIL_QUERY,
  buildTransactionDetailData,
  type TransactionDetailResult,
} from '@finnit/core/transaction-detail/request';
import { maskTransactionDetailView } from '@finnit/core/transaction-detail/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsList } from '@/components/transaction-detail/actions-list';
import { AttachmentsSection } from '@/components/transaction-detail/attachments-section';
import {
  BodySkeleton,
  SummarySkeleton,
} from '@/components/transaction-detail/detail-skeleton';
import { InstallmentsLinkNote } from '@/components/transaction-detail/installments-link-note';
import { LoanPaymentsSection } from '@/components/transaction-detail/loan-payments-section';
import { TransactionFacts } from '@/components/transaction-detail/transaction-facts';
import { TransactionSummary } from '@/components/transaction-detail/transaction-summary';
import { useView } from '@/lib/graphql/use-view';
import { useMaskedView } from '@/lib/privacy/use-masked';
import {
  emitTransactionsChanged,
  useOnTransactionsChanged,
} from '@/lib/transactions/events';
import { parseDetailAction } from '@/lib/transactions/detail-action';
import { DetailFrame } from './components/detail-frame';
import { DetailSheets, type DetailSheet } from './components/detail-sheets';
import { useDetailActions } from './components/use-detail-actions';
import { useDetailCommands } from './components/use-detail-commands';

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
  const tc = useTranslations('common');
  const router = useRouter();
  const today = todayKey();
  const [sheet, setSheet] = React.useState<DetailSheet | null>(null);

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

  const view = data?.view;
  // "Ocultar montos": what the screen and its sheets show; the commands and
  // the edit form keep the movement's real values.
  const shown = useMaskedView(view, maskTransactionDetailView);
  const shownData = React.useMemo(
    () => (data && shown ? { ...data, view: shown } : null),
    [data, shown],
  );
  const commands = useDetailCommands({ id, view, changed });
  const actions = useDetailActions(view, commands, setSheet);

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
    if (wanted === 'edit') setSheet({ name: 'edit' });
    else if (wanted === 'convert' && view.convertSource)
      setSheet({ name: 'convert', mode: 'transfer' });
    else if (wanted === 'direction' && view.turn)
      setSheet({ name: 'direction' });
  }
  const confirmed = React.useRef(false);
  React.useEffect(() => {
    if (!view || confirmed.current) return;
    const confirm =
      wanted === 'cancel' && view.canCancel
        ? commands.askCancel
        : wanted === 'delete' && view.deleteBlock === null
          ? commands.askDelete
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

  const top = (
    <>
      {!view && loading ? <SummarySkeleton /> : null}
      {shown ? (
        <TransactionSummary
          view={shown}
          onUnlock={() => router.push('/privacy-unlock')}
          onClose={() => router.back()}
        />
      ) : null}
    </>
  );

  return (
    <DetailFrame top={top}>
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
      {shownData && shown ? (
        <TwView className="gap-5">
          {shown.bankDifference ? (
            <TwView className="gap-1 rounded-card bg-track p-4">
              <Text weight="bold" className="text-sm">
                {t('bankDifference.title')}
              </Text>
              <Text className="text-sm text-on-surface-variant">
                {t('bankDifference.explain')}
              </Text>
            </TwView>
          ) : null}
          {shown.installmentsReversal ? <InstallmentsLinkNote link={shown.installmentsReversal} /> : null}
          {shown.movedToInstallments ? <InstallmentsLinkNote link={shown.movedToInstallments} /> : null}
          <TransactionFacts
            view={shown}
            merchant={shownData.form.merchantName}
            description={shownData.form.description}
          />
          {shown.loanPayments ? <LoanPaymentsSection view={shown.loanPayments} /> : null}
          <ActionsList title={t('actionsTitle')} actions={actions} />
          {shown.deleteBlock ? (
            <Text className="-mt-2 px-1 text-xs text-on-surface-variant">
              {t(`deleteBlocked.${shown.deleteBlock}`)}
            </Text>
          ) : null}
          <AttachmentsSection
            transactionId={shown.id}
            attachments={shown.attachments}
            onChanged={changed}
          />
          <DetailSheets
            sheet={sheet}
            data={shownData}
            today={today}
            onClose={() => setSheet(null)}
            changed={changed}
            refresh={refresh}
            open={setSheet}
          />
        </TwView>
      ) : null}
    </DetailFrame>
  );
}
