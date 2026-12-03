import type { LoanErrorCode, LoanForm, LoanFormErrors } from '@finnit/core/debts/loan-form';

/** What every part of the loan fields gets from `LoanFields`. */
export interface LoanSectionProps {
  form: LoanForm;
  errors: LoanFormErrors;
  update: (patch: Partial<LoanForm>) => void;
  errorText: (code: LoanErrorCode | undefined) => string | undefined;
}
