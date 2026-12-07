import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { Pencil, Receipt } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Card } from '@finnit/ui-native/components/ui/card';
import { Text } from '@finnit/ui-native/components/ui/text';

import type { DebtDetailView } from '../use-debt-detail';

/** The debt's details (editable for a loan) and, for a card purchase, its expense. */
export function DetailsTab({
  view,
  cardPurchase,
  onEdit,
}: {
  view: DebtDetailView;
  cardPurchase: boolean;
  /** Missing when the debt isn't a loan. */
  onEdit?: () => void;
}) {
  const t = useTranslations('debts.detail');
  const router = useRouter();
  const { debt } = view;
  return (
    <TwView className="gap-4">
      {cardPurchase ? (
        <Card className="gap-2">
          <Text className="text-sm">
            {view.cardPurchase?.note ?? (debt.purchaseTransactionId ? t('cardPurchase.linked') : t('cardPurchase.unlinked'))}
          </Text>
          {debt.purchaseTransactionId ? (
            <Button
              size="sm"
              variant="outline"
              icon={Receipt}
              label={t('cardPurchase.open')}
              onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: debt.purchaseTransactionId! } })}
            />
          ) : null}
          {view.cardPurchase?.reversalTransactionId ? (
            <Button
              size="sm"
              variant="outline"
              icon={Receipt}
              label={t('cardPurchase.openReversal')}
              onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: view.cardPurchase!.reversalTransactionId! } })}
            />
          ) : null}
        </Card>
      ) : null}
      <Card className="gap-1">
        <TwView className="flex-row items-center justify-between gap-3 pb-1">
          <Text accessibilityRole="header" weight="bold" className="text-base">
            {t('detailsTitle')}
          </Text>
          {onEdit ? <Button size="sm" variant="outline" icon={Pencil} label={t('edit')} onPress={onEdit} /> : null}
        </TwView>
        {view.facts.map((fact, index) => (
          <TwView key={fact.key} className={cn('flex-row justify-between gap-3 py-2', index > 0 && 'border-t border-glass-border')}>
            <Text className="text-sm text-on-surface-variant">{fact.label}</Text>
            <Text weight="medium" className="shrink text-right text-sm">
              {fact.value}
            </Text>
          </TwView>
        ))}
      </Card>
    </TwView>
  );
}
