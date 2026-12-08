import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import type { CreditUsageView } from '@finnit/core/accounts/credit-usage';
import type { AccountDetail, AccountSummary } from '@finnit/core/accounts/view';
import { CARD_TABS, type CardTab } from '@finnit/core/recurring/tabs';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';

import { AccountStats } from '@/components/accounts/account-stats';
import { CardPeriodSpending } from '@/components/accounts/card-period-spending';
import { CardPeriods } from '@/components/accounts/card-periods';
import { CardPlansTab } from '@/components/accounts/card-plans-tab';
import { CreditUsageCard } from '@/components/accounts/credit-usage-card';
import { InTotalSwitch } from '@/components/accounts/in-total-switch';
import { StickyGroup } from '@/components/shell/sticky';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

/**
 * A credit card's tabs (Resumen, Periodos, Pagos a meses, `?tab=`), which
 * stick under the header while the card scrolls away.
 */
export function CardTabs({
  card,
  detail,
  usage,
  tab,
}: {
  card: AccountSummary;
  detail: AccountDetail;
  usage: CreditUsageView | null;
  tab: CardTab;
}) {
  const t = useTranslations('accounts');
  const router = useRouter();
  // "Ocultar montos": the bars would tell what each cycle billed.
  const { hidden } = useAmountsVisibility();
  return (
    <StickyGroup
      className="gap-4"
      heading={
        <TwView className="rounded-full bg-popover">
          <Segmented
            accessibilityLabel={t('cardTabs.summary')}
            // Movimientos is now the cycles ("Periodos"); each opens its own page.
            options={CARD_TABS.map((value) => ({ value, label: t(value === 'movements' ? 'cardTabs.periods' : `cardTabs.${value}`) }))}
            value={tab}
            onValueChange={(next: CardTab) => router.setParams({ tab: next === 'summary' ? undefined : next })}
          />
        </TwView>
      }
    >
      {tab === 'summary' ? (
        <>
          <AccountStats detail={detail} usage={usage} />
          {usage ? <CreditUsageCard usage={usage} /> : null}
          {hidden ? null : <CardPeriodSpending key={`${card.id}:${card.amount}`} accountId={card.id} />}
          {card.archived ? null : <InTotalSwitch key={String(card.includedInTotal)} accountId={card.id} included={card.includedInTotal} />}
        </>
      ) : tab === 'movements' ? (
        <CardPeriods
          key={`${card.id}:${card.amount}:${card.statementDay}:${card.paymentDueDay}`}
          accountId={card.id}
          terms={{
            statementDay: card.statementDay,
            paymentDueDay: card.paymentDueDay,
            interestRateAnnual: card.interestRateAnnual,
          }}
        />
      ) : (
        <CardPlansTab accountId={card.id} />
      )}
    </StickyGroup>
  );
}
