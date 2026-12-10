import * as React from 'react';
import { useTranslations } from 'use-intl';
import { CircleHelp } from 'lucide-react-native';

import {
  CARD_PLAN_BALANCE_NOT_ALLOWED,
  setCardPlanBalance,
} from '@finnit/core/debts/api';
import type { CardPlanBalance } from '@finnit/core/debts/card-installments';
import { GraphqlRequestError, requestErrorMessage } from '@finnit/core/graphql/request';
import type { Translate } from '@finnit/core/i18n/translator';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { toastError, toastSaved } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';

/** The cause of a refused answer: the purchase can't take it, else the request's. */
function describe(error: unknown, t: Translate): string {
  const notAllowed = error instanceof GraphqlRequestError && error.reason === CARD_PLAN_BALANCE_NOT_ALLOWED;
  return notAllowed ? t('debts.cardBalance.errors.notAllowed') : requestErrorMessage(error, t);
}

/**
 * "¿Ya está en el saldo?" over a running purchase in installments on a
 * manual card that was never answered, so what's left isn't counted twice.
 */
export function CardPlanBalanceBanner({ debtId }: { debtId: string }) {
  const t = useTranslations('debts.cardBalance');
  const l = useLocalizer();
  const gql = useGql();
  const [busy, setBusy] = React.useState<CardPlanBalance | null>(null);

  const answer = async (mode: CardPlanBalance) => {
    setBusy(mode);
    try {
      await setCardPlanBalance(debtId, mode, gql);
      toastSaved(t(mode === 'included' ? 'bannerIncluded' : 'bannerAdd'), l.t);
      // The tab, the card's balance and its cycles reload.
      emitTransactionsChanged();
    } catch (error) {
      toastError(t('toasts.saveFailed'), error, l.t, describe);
    } finally {
      setBusy(null);
    }
  };

  return (
    <TwView className="gap-3 rounded-2xl border border-highlight-30 bg-highlight-10 p-4">
      <TwView className="flex-row items-start gap-3">
        <Icon icon={CircleHelp} size={20} color="--highlight" />
        <TwView className="min-w-0 flex-1 gap-1">
          <Text weight="medium" className="text-sm">
            {t('banner')}
          </Text>
          <Text className="text-xs text-on-surface-variant">{t('bannerBody')}</Text>
        </TwView>
      </TwView>
      <TwView className="flex-row flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          label={t('included')}
          disabled={busy !== null}
          onPress={() => void answer('included')}
        />
        <Button
          size="sm"
          variant="outline"
          label={t('add')}
          disabled={busy !== null}
          onPress={() => void answer('add')}
        />
      </TwView>
    </TwView>
  );
}
