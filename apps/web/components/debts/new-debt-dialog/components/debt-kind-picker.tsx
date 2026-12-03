'use client';

import { Label } from '@finnit/ui/components/ui/label';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import {
  LOAN_TYPES,
  NEW_DEBT_KINDS,
  type NewDebtKind,
} from '@finnit/core/debts/types';
import { useLocalizer } from '@/lib/i18n/client';

/** What kind of debt it is, with a hint for the one picked. */
export function DebtKindPicker({
  kind,
  onPick,
  loansOnly,
  disabled,
}: {
  kind: NewDebtKind;
  onPick: (kind: NewDebtKind) => void;
  /** A recurring suggestion only becomes a loan. */
  loansOnly: boolean;
  disabled: boolean;
}) {
  const { t } = useLocalizer();
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <Label className="px-1">{t('debts.newKindLabel')}</Label>
      <ToggleGroup
        type="single"
        value={kind}
        onValueChange={(value) => value && onPick(value as NewDebtKind)}
        className="flex-wrap"
      >
        {(loansOnly ? LOAN_TYPES : NEW_DEBT_KINDS).map((type) => (
          <ToggleGroupItem key={type} value={type}>
            {t(`debts.newKinds.${type}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="px-1 text-xs text-on-surface-variant">
        {t(`debts.newKindHints.${kind}`)}
      </p>
    </fieldset>
  );
}
