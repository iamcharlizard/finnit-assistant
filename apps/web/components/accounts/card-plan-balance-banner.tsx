'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { CircleHelp } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { toast } from '@finnit/ui/components/ui/toaster';

import {
  CARD_PLAN_BALANCE_NOT_ALLOWED,
  setCardPlanBalance,
} from '@finnit/core/debts/api';
import type { CardPlanBalance } from '@finnit/core/debts/card-installments';
import { GraphqlRequestError } from '@finnit/core/graphql/request';
import { gql, requestErrorMessage } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * "¿Ya está en el saldo?" over a running purchase in installments on a
 * manual card that was never answered, so what's left isn't counted twice.
 */
export function CardPlanBalanceBanner({
  debtId,
  name,
  onAnswered,
}: {
  debtId: string;
  /** The plan's name, since the notice sits above the list. */
  name: string;
  onAnswered: () => void;
}) {
  const t = useTranslations('debts.cardBalance');
  const l = useLocalizer();
  const [busy, setBusy] = React.useState(false);

  const answer = async (mode: CardPlanBalance) => {
    setBusy(true);
    try {
      await setCardPlanBalance(debtId, mode, gql);
      toast.success(t(mode === 'included' ? 'bannerIncluded' : 'bannerAdd'));
      onAnswered();
    } catch (error) {
      const notAllowed =
        error instanceof GraphqlRequestError &&
        error.reason === CARD_PLAN_BALANCE_NOT_ALLOWED;
      toast.error(
        notAllowed ? t('errors.notAllowed') : requestErrorMessage(error, l.t),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="group"
      aria-label={`${t('banner')} ${name}`}
      className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface p-4"
    >
      <div className="flex items-start gap-3">
        <CircleHelp
          aria-hidden
          className="mt-0.5 size-5 shrink-0 text-highlight"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium text-on-background">
            {name} · {t('banner')}
          </p>
          <p className="text-xs text-on-surface-variant">{t('bannerBody')}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void answer('included')}
        >
          {t('included')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void answer('add')}
        >
          {t('add')}
        </Button>
      </div>
    </div>
  );
}
