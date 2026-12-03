import type {
  FormErrorCode,
  FormErrors,
  RecurringForm,
} from '@finnit/core/recurring/form';

/** Value for "no choice" in the form's selects. */
export const NONE = 'none';

/** What every section of the recurring expense form gets from the sheet. */
export interface ExpenseFormSectionProps {
  form: RecurringForm;
  errors: FormErrors;
  update: (patch: Partial<RecurringForm>) => void;
  errorText: (code: FormErrorCode | undefined) => string | undefined;
}
