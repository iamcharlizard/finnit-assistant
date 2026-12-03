import type {
  FormErrorCode,
  FormErrors,
  RecurringForm,
} from '@finnit/core/recurring/form';

/** What every section of the recurring expense form gets. */
export interface ExpenseFieldsProps {
  form: RecurringForm;
  errors: FormErrors;
  update: (patch: Partial<RecurringForm>) => void;
  errorText: (code: FormErrorCode | undefined) => string | undefined;
}
