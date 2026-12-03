import type {
  LoanErrorCode,
  LoanForm,
  LoanFormErrors,
} from '@finnit/core/debts/loan-form';
import { useLocalizer } from '@/lib/i18n/client';

/** What every section of the loan form gets. */
export interface LoanSectionProps {
  form: LoanForm;
  errors: LoanFormErrors;
  update: (patch: Partial<LoanForm>) => void;
}

/** A loan field's error code as text. */
export function useLoanErrorText() {
  const { t } = useLocalizer();
  return (code: LoanErrorCode | undefined) =>
    code ? t(`debts.loanValidation.${code}`) : undefined;
}
