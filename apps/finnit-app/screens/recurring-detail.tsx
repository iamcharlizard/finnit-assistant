import * as React from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Pause, Pencil, Play, Trash2 } from 'lucide-react-native';

import { todayKey } from '@finnit/core/finance/dates';
import { deleteRecurring, recurringErrorMessage, setRecurringActive } from '@finnit/core/recurring/api';
import {
  buildRecurringDetail,
  maskRecurringDetail,
  RECURRING_DETAIL_QUERY,
  recurringDetailVariables,
  type RecurringDetailResult,
} from '@finnit/core/recurring/detail';
import { DEFAULT_CURRENCY } from '@finnit/core/finance/money';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { SectionHeading } from '@finnit/ui-native/components/ui/section-heading';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { ExpenseFormSheet } from '@/components/recurring/expense-form-sheet';
import { KindIcon } from '@/components/recurring/kind-icon';
import { Screen } from '@/components/shell/screen';
import { toastError, toastSaved, toastUndoable } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { emitTransactionsChanged, useOnTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';
import { useColor } from '@finnit/ui-native/theme/theme-root';

const tabular = { fontVariant: ['tabular-nums' as const] };
const CHART_HEIGHT = 120;

/**
 * A recurring payment's own page (from "Pagos" → Recurrentes): its data,
 * what it charged each month over the last year and its next payments,
 * with edit, pause or resume and delete.
 */
export function RecurringDetailScreen() {
  const t = useTranslations();
  const td = useTranslations('payments.detail');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const { expenseId } = useLocalSearchParams<{ expenseId: string }>();
  const today = todayKey();
  const [editing, setEditing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const color = useColor();
  const charged = color('var(--chart-1)');
  const expected = color('var(--track)');

  const { view, loading, error, refreshing, refresh } = useView({
    query: RECURRING_DETAIL_QUERY,
    variables: recurringDetailVariables(expenseId, today),
    build: (data: RecurringDetailResult, loc) => ({ detail: buildRecurringDetail(data, today, loc), data }),
  });
  useOnTransactionsChanged(() => void refresh());
  const { hidden } = useAmountsVisibility();
  const detail = view && hidden ? maskRecurringDetail(view.detail) : view?.detail;
  const item = detail?.item;

  async function toggleActive() {
    if (!item) return;
    setBusy(true);
    try {
      await setRecurringActive(item.id, !item.active, gql);
      const reload = () => {
        emitTransactionsChanged();
        requestWidgetSync();
      };
      // Exact reversal: the same switch back to what it was.
      toastUndoable(
        t(item.active ? 'recurring.toasts.paused' : 'recurring.toasts.resumed', { name: item.name }),
        () => setRecurringActive(item.id, item.active, gql),
        l.t,
        { after: reload },
      );
      reload();
    } catch (e) {
      toastError(t(item.active ? 'recurring.toasts.pauseFailed' : 'recurring.toasts.resumeFailed'), e, l.t, recurringErrorMessage);
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    if (!item) return;
    Alert.alert(t('payments.delete.title', { name: item.name }), t('payments.delete.description'), [
      { text: t('payments.delete.cancel'), style: 'cancel' },
      {
        text: t('payments.delete.confirm'),
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await deleteRecurring(item.id, gql);
            toastSaved(t('recurring.toasts.deleted', { name: item.name }), l.t);
            emitTransactionsChanged();
            requestWidgetSync();
            router.back();
          } catch (e) {
            toastError(t('recurring.toasts.deleteFailed'), e, l.t, recurringErrorMessage);
            setBusy(false);
          }
        },
      },
    ]);
  }

  const facts: [string, string | null][] = item
    ? [
        [td('facts.amount'), item.amountLabel],
        [td('facts.frequency'), item.frequencyLabel],
        [td('facts.next'), item.nextDueLabel],
        [td('facts.account'), item.accountLabel],
        [td('facts.category'), item.categoryLabel],
        [td('facts.tracking'), t(`recurring.trackingModes.${item.trackingMode}.label`)],
      ]
    : [];

  return (
    <Screen
      title={item?.name ?? td('title')}
      back
      withBottomNav={false}
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      {detail && item ? (
        <TwView className="gap-6">
          <TwView className="gap-3 rounded-2xl border border-outline bg-surface p-4">
            <TwView className="flex-row items-center gap-3">
              <KindIcon kind={item.kind} />
              <TwView className="flex-1">
                <Text weight="bold" className="text-xl" style={tabular}>
                  {item.amountLabel}
                </Text>
                <Text className="text-xs text-on-surface-variant">{item.monthlyLabel}</Text>
              </TwView>
              {!item.active ? <Badge variant="muted" label={t('recurring.list.paused')} /> : null}
            </TwView>
            {detail.originalLabel ? <Text className="text-xs text-on-surface-variant">{detail.originalLabel}</Text> : null}
            <TwView className="gap-2 border-t border-outline pt-3">
              {facts.map(([label, value]) => (
                <TwView key={label} className="flex-row justify-between gap-3">
                  <Text className="text-sm text-on-surface-variant">{label}</Text>
                  <Text className="flex-1 text-right text-sm" numberOfLines={2}>
                    {value ?? td('none')}
                  </Text>
                </TwView>
              ))}
            </TwView>
            <TwView className="flex-row flex-wrap gap-2 pt-1">
              <Button size="sm" variant="secondary" icon={Pencil} label={t('payments.actions.edit')} onPress={() => setEditing(true)} disabled={busy} />
              <Button
                size="sm"
                variant="outline"
                icon={item.active ? Pause : Play}
                label={item.active ? t('payments.actions.pause') : t('payments.actions.resume')}
                onPress={() => void toggleActive()}
                disabled={busy}
              />
              <Button size="sm" variant="ghost" icon={Trash2} label={t('payments.actions.delete')} onPress={confirmDelete} disabled={busy} />
            </TwView>
          </TwView>

          <TwView>
            <SectionHeading title={td('monthsTitle')} />
            <TwView className="gap-3 rounded-2xl border border-outline bg-surface p-4">
              {/* "Ocultar montos": the bars would tell the months apart. */}
              {hidden ? null : (<>
              <TwView className="flex-row items-end gap-1" style={{ height: CHART_HEIGHT }}>
                {detail.months.map((month) => (
                  <TwView key={month.key} className="flex-1 items-center justify-end" accessible accessibilityLabel={`${month.label}: ${month.amountLabel}`}>
                    <TwView
                      style={{
                        width: '70%',
                        height: Math.max(month.amount > 0 ? 4 : 2, month.share * (CHART_HEIGHT - 4)),
                        borderRadius: 4,
                        backgroundColor: month.amount > 0 && month.charged ? charged : expected,
                      }}
                    />
                  </TwView>
                ))}
              </TwView>
              <TwView className="flex-row gap-1">
                {detail.months.map((month) => (
                  <Text key={month.key} className="flex-1 text-center text-[10px] text-on-surface-variant">
                    {month.label}
                  </Text>
                ))}
              </TwView>
              </>)}
              <TwView className="flex-row justify-between gap-3 border-t border-outline pt-3">
                <TwView>
                  <Text className="text-xs text-on-surface-variant">{td('yearTotal')}</Text>
                  <Text weight="bold" className="text-base" style={tabular}>
                    {detail.yearTotalLabel}
                  </Text>
                </TwView>
                {detail.averageLabel ? (
                  <TwView className="items-end">
                    <Text className="text-xs text-on-surface-variant">{td('average')}</Text>
                    <Text weight="bold" className="text-base" style={tabular}>
                      {detail.averageLabel}
                    </Text>
                  </TwView>
                ) : null}
              </TwView>
              <Text className="text-xs text-on-surface-variant">{td('monthsHint')}</Text>
            </TwView>
          </TwView>

          <TwView>
            <SectionHeading title={td('upcoming')} />
            {detail.upcoming.length === 0 ? (
              <Text className="px-1 text-sm text-on-surface-variant">{td('noUpcoming')}</Text>
            ) : (
              <TwView className="rounded-2xl border border-outline bg-surface">
                {detail.upcoming.map((payment, index) => (
                  <TwView key={payment.id} className={index > 0 ? 'flex-row justify-between border-t border-outline px-4 py-3' : 'flex-row justify-between px-4 py-3'}>
                    <Text className="text-sm">{payment.dateLabel}</Text>
                    <Text weight="medium" className="text-sm" style={tabular}>
                      {payment.amountLabel}
                    </Text>
                  </TwView>
                ))}
              </TwView>
            )}
          </TwView>
        </TwView>
      ) : null}
      {editing && view ? (
        <ExpenseFormSheet
          subject={{ mode: 'edit', expense: view.data.recurringExpense }}
          accounts={view.data.accounts.edges.map((e) => e.node)}
          categories={view.data.categories}
          defaultCurrency={view.data.recurringExpense.currency ?? DEFAULT_CURRENCY}
          onClose={() => setEditing(false)}
          onSaved={(changed, name) => {
            setEditing(false);
            if (!changed) return toast.info(t('recurring.toasts.noChanges'));
            toastSaved(t('recurring.toasts.updated', { name }), l.t);
            emitTransactionsChanged();
            requestWidgetSync();
          }}
        />
      ) : null}
    </Screen>
  );
}
