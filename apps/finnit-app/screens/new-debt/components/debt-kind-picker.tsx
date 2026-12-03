import { NEW_DEBT_KINDS, type NewDebtKind } from '@finnit/core/debts/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** Which kind of debt is being added, with a line on what it is. */
export function DebtKindPicker({ kind, onChange }: { kind: NewDebtKind; onChange: (kind: NewDebtKind) => void }) {
  const { t } = useLocalizer();
  return (
    <TwView className="gap-2">
      <Text weight="medium" className="px-1 text-sm">
        {t('debts.newKindLabel')}
      </Text>
      <ToggleGroup
        accessibilityLabel={t('debts.newKindLabel')}
        value={kind}
        options={NEW_DEBT_KINDS.map((value) => ({
          value,
          label: t(`debts.newKinds.${value}`),
        }))}
        onValueChange={onChange}
      />
      <Text className="px-1 text-xs text-on-surface-variant">{t(`debts.newKindHints.${kind}`)}</Text>
    </TwView>
  );
}
