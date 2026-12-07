import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Percent, Wallet } from 'lucide-react-native';

import type {
  CardPeriodTone,
  CardPeriodView,
} from '@finnit/core/accounts/card-period';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Text } from '@finnit/ui-native/components/ui/text';

import { TextLink } from '@/components/finance/text-link';

const BADGE: Record<
  CardPeriodTone,
  'muted' | 'highlight' | 'success' | 'expense'
> = {
  neutral: 'muted',
  warning: 'highlight',
  success: 'success',
  danger: 'expense',
};

/**
 * A credit card's billing cycle (the web's CardPeriodSummary): status, what
 * to pay and by when, the figures and "Registrar intereses", which opens
 * Nuevo movimiento filled in. Full (Periodos) it links to the cycle's page,
 * where its installments are; compact (the history's card, the cycle's
 * page) it also pays the cycle ("Pagar tarjeta" of the card is at the top
 * of its page).
 */
export function CardPeriodSummary({
  period,
  compact = false,
  payLabel,
}: {
  period: CardPeriodView;
  compact?: boolean;
  /** The pay button's text (compact; default "Pagar tarjeta"). */
  payLabel?: string;
}) {
  const t = useTranslations('cards.period');
  const router = useRouter();
  const { interest } = period;
  const pay = compact ? period.pay : null;
  const figures = [
    { label: period.balanceLabel, value: period.balance },
    ...(period.status === 'open'
      ? []
      : [
          { label: t('noInterest'), value: period.noInterestPayment },
          { label: t('paid'), value: period.paid },
          { label: t('remaining'), value: period.remaining },
        ]),
    ...(period.minimumPayment
      ? [{ label: t('minimum'), value: period.minimumPayment }]
      : []),
  ];

  return (
    <TwView className="gap-3 rounded-2xl border border-glass-border bg-surface p-3.5">
      <TwView className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="text-xs text-on-surface-variant">
          {t('cycle', { range: period.range })}
        </Text>
        <Badge label={period.statusLabel} variant={BADGE[period.tone]} />
      </TwView>
      <Text weight="medium" className="text-sm">
        {period.headline}
      </Text>
      {period.progress != null ? (
        <Progress
          value={period.progress}
          accessibilityLabel={t('progress', { percent: period.progress })}
        />
      ) : null}
      {!compact ? (
        <TwView className="flex-row flex-wrap gap-y-2">
          {figures.map((f) => (
            <TwView key={f.label} className="w-1/2 pr-2">
              <Text className="text-xs text-on-surface-variant">{f.label}</Text>
              <Text weight="bold" className="text-sm">
                {f.value}
              </Text>
            </TwView>
          ))}
        </TwView>
      ) : null}
      {period.split ? (
        <TwView className="gap-2 rounded-2xl bg-track p-3">
          <TwView className="flex-row gap-2">
            {[
              { label: t('cash'), value: period.split.cash },
              {
                label: t('installmentsInCycle'),
                value: period.split.installments,
              },
              { label: t('installmentBalance'), value: period.split.balance },
            ].map((f) => (
              <TwView key={f.label} className="flex-1">
                <Text className="text-xs text-on-surface-variant">
                  {f.label}
                </Text>
                <Text weight="bold" className="text-sm">
                  {f.value}
                </Text>
              </TwView>
            ))}
          </TwView>
        </TwView>
      ) : null}
      {!compact && period.pendingInstallments ? (
        <Text className="text-xs text-on-surface-variant">
          {t('pendingInstallments', { amount: period.pendingInstallments })}
        </Text>
      ) : null}
      {!compact && period.fromStatement ? (
        <Text className="text-xs text-on-surface-variant">
          {t('fromStatement')}
        </Text>
      ) : null}
      {interest ? (
        <Text className="text-xs text-on-surface-variant">
          {interest.estimate
            ? t('interestHint', { amount: interest.estimate })
            : t('interestNoRate')}
        </Text>
      ) : null}
      <TwView className="flex-row flex-wrap items-center gap-2">
        {pay ? (
          <Button
            size="sm"
            icon={Wallet}
            label={payLabel ?? t('pay')}
            onPress={() =>
              router.push({
                pathname: '/new-entry',
                params: {
                  action: 'transfer',
                  to: pay.accountId,
                  amount: pay.amount,
                  due: pay.dueDate,
                },
              })
            }
          />
        ) : null}
        {interest ? (
          <Button
            size="sm"
            variant="outline"
            icon={Percent}
            label={t('recordInterest')}
            onPress={() =>
              router.push({
                pathname: '/new-entry',
                params: {
                  action: 'expense',
                  account: interest.accountId,
                  amount: interest.amount,
                  merchant: t('interestName'),
                  ...(interest.categoryId
                    ? { category: interest.categoryId }
                    : {}),
                },
              })
            }
          />
        ) : null}
        {!compact ? (
          <TextLink href={period.detailHref} label={t('details')} />
        ) : null}
      </TwView>
    </TwView>
  );
}
