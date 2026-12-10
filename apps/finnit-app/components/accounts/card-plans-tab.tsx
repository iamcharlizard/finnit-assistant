import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CalendarClock, Plus } from 'lucide-react-native';

import {
  CARD_PLANS_QUERY,
  bankLinkedAccountIds,
  cardPlansOf,
  cardPlansVariables,
  needsBalanceAnswer,
  type CardPlansResult,
} from '@finnit/core/debts/card-plans';
import { buildDebtsView, maskDebtsView } from '@finnit/core/debts/view';
import { todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Text } from '@finnit/ui-native/components/ui/text';

import { DebtCard } from '@/components/debts/debt-card';
import { CardPlanBalanceBanner } from '@/components/accounts/card-plan-balance-banner';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

/** A card's "Pagos a meses": its purchases in installments as in Deudas, and a new one with the card chosen. */
export function CardPlansTab({ accountId }: { accountId: string }) {
  const t = useTranslations('accounts.cardPlans');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const [data, setData] = React.useState<CardPlansResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [version, setVersion] = React.useState(0);
  const { hidden } = useAmountsVisibility();
  useOnTransactionsChanged(() => setVersion((n) => n + 1));

  React.useEffect(() => {
    let live = true;
    gql<CardPlansResult>(CARD_PLANS_QUERY, cardPlansVariables())
      .then((result) => live && setData(result))
      .catch((e: unknown) => live && setError(requestErrorMessage(e, l.t)));
    return () => {
      live = false;
    };
  }, [gql, l, version]);

  if (error) return <Text className="text-sm text-expense">{error}</Text>;
  if (!data) return <Text className="text-sm text-on-surface-variant">{t('loading')}</Text>;

  const accounts = data.accounts.edges.map((e) => e.node);
  const plans = cardPlansOf(
    data.debts.edges.map((e) => e.node),
    accountId,
  );
  // Manual card, never answered: ask whether what's left is in its balance.
  const linkedIds = bankLinkedAccountIds(data.bankConnections);
  const asking = new Set(plans.filter((debt) => needsBalanceAnswer(debt, linkedIds)).map((debt) => debt.id));
  const built = buildDebtsView({ debts: plans, accounts }, { today: todayKey() }, l);
  const view = hidden ? maskDebtsView(built) : built;
  const create = () => router.push({ pathname: '/new-debt', params: { kind: 'card_installments', account: accountId } });

  return (
    <TwView className="gap-4">
      <TwView className="flex-row items-center justify-between gap-3">
        <Text className="px-1 text-sm text-on-surface-variant">{t('count', { count: plans.length })}</Text>
        <Button variant="secondary" size="sm" icon={Plus} label={t('new')} onPress={create} />
      </TwView>
      {plans.length === 0 ? (
        <EmptyState icon={CalendarClock} title={t('emptyTitle')} description={t('emptyDescription')} />
      ) : (
        view.debts.map((item) => (
          <TwView key={item.id} className="gap-2">
            {asking.has(item.id) ? <CardPlanBalanceBanner debtId={item.id} /> : null}
            <DebtCard item={item} onOpen={() => router.push({ pathname: '/planning/debts/[id]', params: { id: item.id } })} />
          </TwView>
        ))
      )}
    </TwView>
  );
}
