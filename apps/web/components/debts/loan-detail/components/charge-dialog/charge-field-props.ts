import type {
  ChargeErrorCode,
  ChargeForm,
  ChargeFormErrors,
} from '@finnit/core/debts/charge-form';
import type { ApiDebt } from '@finnit/core/debts/types';
import { useLocalizer } from '@/lib/i18n/client';

/** What every part of the amount's form gets. */
export interface ChargeFieldProps {
  debt: ApiDebt;
  form: ChargeForm;
  errors: ChargeFormErrors;
  update: (patch: Partial<ChargeForm>) => void;
}

/** An amount field's error code as text. */
export function useChargeErrorText() {
  const { t } = useLocalizer();
  return (code: ChargeErrorCode | undefined) =>
    code ? t(`debts.chargeValidation.${code}`) : undefined;
}
