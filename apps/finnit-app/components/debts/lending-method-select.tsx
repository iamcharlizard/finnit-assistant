import { LENDING_METHODS, type LendingMethod } from '@finnit/core/debts/types';
import { Select } from '@finnit/ui-native/components/ui/select';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

const NONE = 'none';

/** "¿Cómo te prestó?" (the web's LendingMethodField): cash, transfer, their card… or not said. */
export function LendingMethodSelect({
  value,
  onChange,
}: {
  value: LendingMethod | '';
  onChange: (method: LendingMethod | '') => void;
}) {
  const { t } = useLocalizer();
  return (
    <Select<LendingMethod | typeof NONE>
      label={t('debts.lending.label')}
      title={t('debts.lending.label')}
      options={[
        { value: NONE, label: t('debts.lending.none') },
        ...LENDING_METHODS.map((method) => ({ value: method, label: t(`debts.lending.methods.${method}`) })),
      ]}
      value={value || NONE}
      onValueChange={(next) => onChange(next === NONE ? '' : next)}
      closeLabel={t('common.close')}
    />
  );
}
