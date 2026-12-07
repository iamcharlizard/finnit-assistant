import * as React from 'react';
import { useTranslations } from 'use-intl';

import { Plus } from 'lucide-react-native';

import { paidLentCount, visibleLent } from '@finnit/core/debts/detail-view';
import type { ApiDebtCharge } from '@finnit/core/debts/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { InfoHint } from '@finnit/ui-native/components/ui/info-hint';
import { Switch } from '@finnit/ui-native/components/ui/switch';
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
  // Paid ones stay out of the way until asked for.
  const [showPaid, setShowPaid] = React.useState(false);
  const paidCount = paidLentCount(view.lent);
  const rows = visibleLent(view.lent, showPaid);
  const showPaidLabel = t('lent.showPaid', { count: paidCount });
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
      {paidCount > 0 ? (
        <TwView className="flex-row items-center justify-end gap-3">
          <Text className="text-sm text-on-surface-variant">{showPaidLabel}</Text>
          <Switch checked={showPaid} onCheckedChange={setShowPaid} accessibilityLabel={showPaidLabel} />
        </TwView>
      ) : null}
      {rows.length === 0 && paidCount > 0 ? <Text className="text-sm text-on-surface-variant">{t(personal ? 'lent.allPaidHidden' : 'lent.allPaidHiddenPurchase')}</Text> : null}
      {rows.map((row) => {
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
