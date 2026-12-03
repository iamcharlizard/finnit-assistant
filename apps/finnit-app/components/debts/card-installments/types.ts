import type {
  CardInstallmentErrorCode,
  CardInstallmentErrors,
  CardInstallmentForm,
} from '@finnit/core/debts/card-installments';

/** What every part of the card installment fields gets from `CardInstallmentFields`. */
export interface CardInstallmentSectionProps {
  form: CardInstallmentForm;
  errors: CardInstallmentErrors;
  update: (patch: Partial<CardInstallmentForm>) => void;
  errorText: (code: CardInstallmentErrorCode | undefined) => string | undefined;
  /** The card's currency. */
  currency: string;
}
