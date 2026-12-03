import type { ChargeErrorCode, ChargeForm, ChargeFormErrors } from '@finnit/core/debts/charge-form';

/** What every part of the charge sheet gets from `ChargeSheet`. */
export interface ChargeSectionProps {
  form: ChargeForm;
  errors: ChargeFormErrors;
  update: (patch: Partial<ChargeForm>) => void;
  errorText: (code: ChargeErrorCode | undefined) => string | undefined;
}
