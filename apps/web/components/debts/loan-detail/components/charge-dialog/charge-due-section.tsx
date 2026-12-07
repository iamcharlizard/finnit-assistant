'use client';

import { ChargeDueFields } from '@/components/debts/charge-due-fields';
import { chargeDueDates } from '@finnit/core/debts/charge-due';
import { chargePreview } from '@finnit/core/debts/charge-form';
import { isDayKey } from '@finnit/core/finance/dates';
import {
  useChargeErrorText,
  type ChargeFieldProps,
} from './charge-field-props';
import { ChargeTermsFields } from './charge-terms-fields';

/**
 * A personal loan's amount: "¿Cuándo hay que pagarlo?" and its terms (at
 * months the installments and interest; otherwise only the total).
 */
export function ChargeDueSection(props: ChargeFieldProps) {
  const { form, errors, update } = props;
  const errorText = useChargeErrorText();
  if (!form.when) return null;
  const count = /^\d+$/.test(form.installments.trim())
    ? Number(form.installments.trim())
    : null;
  const preview =
    form.when === 'months' ? chargePreview(form, 'monthly') : null;

  return (
    <>
      <ChargeDueFields
        value={{ ...form, when: form.when }}
        method={form.lendingMethod}
        startDate={isDayKey(form.date) ? form.date : ''}
        errors={{
          when: errorText(errors.when),
          dueDate: errorText(errors.dueDate),
          paymentDay: errorText(errors.paymentDay),
          firstMonth: errorText(errors.firstMonth),
        }}
        onChange={update}
        dates={chargeDueDates({ ...form, when: form.when }, count)}
        installmentAmount={preview?.installmentAmount ?? null}
      >
        <ChargeTermsFields {...props} />
      </ChargeDueFields>
      {form.when !== 'months' ? <ChargeTermsFields {...props} /> : null}
    </>
  );
}
