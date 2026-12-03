import type {
  ErrorCode,
  FormErrors,
  ManualAccountForm,
} from '@finnit/core/accounts/form';

/** What the manual account form's sections get from the sheet. */
export interface AccountFieldsProps {
  form: ManualAccountForm;
  errors: FormErrors;
  update: (patch: Partial<ManualAccountForm>) => void;
  err: (code: ErrorCode | undefined) => string | undefined;
}
