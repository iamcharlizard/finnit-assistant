import * as React from 'react';
import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';
import { Unlink } from 'lucide-react-native';

import {
  installmentsReversalDescription,
  linkInstallmentsReversal,
  loadInstallmentsReversalOptions,
  toInstallmentsReversalView,
  unlinkInstallmentsReversal,
  type ApiInstallmentsReversalCandidate,
  type ApiInstallmentsReversalOptions,
} from '@finnit/core/debts/installments-reversal';
import { formatMoney } from '@finnit/core/finance/money';
import { transactionErrorMessage } from '@finnit/core/transaction-detail/api';
import { linkErrorMessage } from '@finnit/core/transaction-detail/link-errors';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ChoiceRow } from '@/components/loan-links/choice-row';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { requestWidgetSync } from '@/lib/widget/sync';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; options: ApiInstallmentsReversalOptions };

/**
 * "Es el paso a meses de…" (the web's LinkInstallmentsReversalDialog): a
 * credit on a credit card is the bank returning a purchase it moved to
 * installments. Pick that purchase (a purchase in installments, or an
 * expense to create one from) so the credit doesn't count as a card
 * payment; already linked, it says to what and unlinks after a
 * confirmation. Mounted while open.
 */
export function LinkInstallmentsReversalSheet({
  transaction,
  onClose,
  onChanged,
  onCreate,
}: {
  transaction: {
    id: string;
    amount: number;
    currency: string;
    txnDate: string;
  };
  onClose: () => void;
  onChanged: (message: string) => void;
  /** "Crear compra a meses" from an expense without a plan. */
  onCreate: (candidate: ApiInstallmentsReversalCandidate) => void;
}) {
  const t = useTranslations('transaction.installmentsReversal');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const gql = useGql();
  const [state, setState] = React.useState<State>({ status: 'loading' });
  const [picked, setPicked] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    loadInstallmentsReversalOptions(transaction.id, gql)
      .then((options) => {
        if (!live) return;
        setState({ status: 'ready', options });
        setPicked(
          options.suggestedKey &&
            options.candidates.some((c) => c.key === options.suggestedKey)
            ? options.suggestedKey
            : null,
        );
      })
      .catch(
        (e: unknown) =>
          live &&
          setState({
            status: 'error',
            message: linkErrorMessage(e, l.t, transactionErrorMessage),
          }),
      );
    return () => {
      live = false;
    };
  }, [transaction.id, gql, l]);

  const view =
    state.status === 'ready'
      ? toInstallmentsReversalView(state.options, transaction.currency, l)
      : null;
  const linked = state.status === 'ready' ? state.options.linked : null;
  const row = view?.rows.find((r) => r.key === picked) ?? null;

  async function run(action: () => Promise<unknown>, message: string) {
    setSaving(true);
    setError(null);
    try {
      await action();
      requestWidgetSync();
      onChanged(message);
    } catch (e) {
      setError(linkErrorMessage(e, l.t, transactionErrorMessage));
      setSaving(false);
    }
  }

  function askUnlink() {
    if (!linked) return;
    Alert.alert(t('unlink'), t('unlinkConfirm'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('unlink'),
        style: 'destructive',
        onPress: () =>
          void run(
            () => unlinkInstallmentsReversal(linked.debtId, gql),
            t('unlinked', { name: linked.debtName }),
          ),
      },
    ]);
  }

  function submit() {
    if (!row) return;
    const { candidate } = row;
    if (row.action === 'create' || !candidate.debtId) {
      onCreate(candidate);
      return;
    }
    const debtId = candidate.debtId;
    void run(
      () =>
        linkInstallmentsReversal(
          transaction.id,
          debtId,
          candidate.purchaseTransactionId,
          gql,
        ),
      t('done', { name: row.title }),
    );
  }

  const footer = linked ? null : (
    <Button
      label={row?.action === 'create' ? t('create') : t('submit')}
      onPress={submit}
      disabled={saving || !row}
      className="w-full"
    />
  );

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={t('title')}
      description={installmentsReversalDescription(transaction, l)}
      closeLabel={l.t('common.close')}
      footer={footer}
    >
      <SheetBody>
        {state.status === 'loading' ? (
          <Text className="text-sm text-on-surface-variant">
            {t('loading', {
              amount: formatMoney(
                Math.abs(transaction.amount),
                transaction.currency,
                l.locale,
              ),
            })}
          </Text>
        ) : null}
        {state.status === 'error' ? (
          <Text className="text-sm text-expense">{state.message}</Text>
        ) : null}

        {view?.linked && linked ? (
          <TwView className="gap-3 rounded-2xl bg-track p-3">
            <Text className="text-sm">{view.linked}</Text>
            <Button
              variant="outline"
              size="sm"
              icon={Unlink}
              label={t('unlink')}
              disabled={saving}
              onPress={askUnlink}
            />
          </TwView>
        ) : null}

        {view && !linked ? (
          <TwView className="gap-2 pb-2">
            {view.rows.length === 0 ? (
              <Text className="text-sm text-on-surface-variant">
                {view.empty}
              </Text>
            ) : null}
            {view.rows.map((r) => (
              <TwView key={r.key} className="gap-1">
                <ChoiceRow
                  selected={picked === r.key}
                  title={r.title}
                  meta={r.meta}
                  badges={
                    r.proposed ? (
                      <Badge label={t('proposed')} variant="brand" />
                    ) : null
                  }
                  onPress={() => setPicked(r.key)}
                />
                {r.hint && picked === r.key ? (
                  <Text className="px-1 text-xs text-on-surface-variant">
                    {r.hint}
                  </Text>
                ) : null}
              </TwView>
            ))}
          </TwView>
        ) : null}

        {error ? (
          <Text className="mt-2 text-sm text-expense">{error}</Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
