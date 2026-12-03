import { useTranslations } from 'use-intl';

import { Plus } from 'lucide-react-native';

import type { ApiDebtCharge } from '@finnit/core/debts/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { InfoHint } from '@finnit/ui-native/components/ui/info-hint';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PurchaseCard } from '@/components/debts/purchase-card';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

import type { ChargeScheduleView, DebtDetailView } from '../use-debt-detail';

/** Each purchase or amount lent as a card: its payments, edit, remove. */
export function LentTab({
  view,
  personal,
  chargeViews,
  onAdd,
  onPayments,
  onEdit,
  onDelete,
}: {
  view: DebtDetailView;
  personal: boolean;
  chargeViews: Map<string, ChargeScheduleView>;
  onAdd: () => void;
  onPayments: (chargeId: string) => void;
  onEdit: (charge: ApiDebtCharge | undefined) => void;
  onDelete: (chargeId: string) => void;
}) {
  const t = useTranslations('debts.detail');
  const l = useLocalizer();
  return (
    <TwView className="gap-3">
      <TwView className="flex-row items-center justify-between gap-3">
        <TwView className="flex-row items-center gap-2">
          <Text accessibilityRole="header" weight="bold" className="text-base">
            {t(personal ? 'lent.titlePersonal' : 'lent.titlePurchase')}
          </Text>
          {personal ? <InfoHint label={t('lent.titlePersonal')} text={t('lent.hintPersonal')} closeLabel={l.t('common.close')} /> : null}
        </TwView>
        <Button size="sm" variant="outline" icon={Plus} label={t(personal ? 'lent.addPersonal' : 'lent.addPurchase')} onPress={onAdd} />
      </TwView>
      {view.lent.map((row) => {
        const chargeId = row.chargeId;
        const schedule = chargeId ? (chargeViews.get(chargeId) ?? null) : null;
        return (
          <PurchaseCard
            key={row.key}
            row={row}
            schedule={schedule}
            personal={personal}
            onPayments={chargeId && schedule ? () => onPayments(chargeId) : undefined}
            onEdit={chargeId ? () => onEdit(view.debt.charges.find((c) => c.id === chargeId)) : undefined}
            onDelete={chargeId ? () => onDelete(chargeId) : undefined}
          />
        );
      })}
    </TwView>
  );
}
