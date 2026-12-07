import { useTranslations } from 'use-intl';

import type { AccountEditForm } from '@finnit/core/accounts/form';
import { TwView } from '@finnit/ui-native/lib/tw';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';

type Errors = Partial<Record<'statementDay' | 'paymentDueDay' | 'interestRate', string>>;

/** A credit card's cut-off and payment days and optional rate, or none (the web's terms section). */
export function CreditTermsFields({
  form,
  errors,
  onChange,
}: {
  form: AccountEditForm;
  errors: Errors;
  onChange: (patch: Partial<AccountEditForm>) => void;
}) {
  const t = useTranslations('accounts');
  const tw = useTranslations('accounts.wizard');
  return (
    <TwView className="gap-3">
      <SwitchField
        label={t('editDialog.hasTerms')}
        hint={t('editDialog.hasTermsHint')}
        checked={form.hasTerms}
        onCheckedChange={(hasTerms) => onChange({ hasTerms })}
      />
      {form.hasTerms ? (
        <>
          <TwView className="flex-row gap-3">
            <NumberInput
              className="flex-1"
              label={tw('statementDay')}
              placeholder={tw('dayPlaceholder')}
              value={form.statementDay}
              maxDigits={2}
              onValueChange={(statementDay) => onChange({ statementDay })}
              error={errors.statementDay}
            />
            <NumberInput
              className="flex-1"
              label={tw('paymentDueDay')}
              placeholder={tw('dayPlaceholder')}
              value={form.paymentDueDay}
              maxDigits={2}
              onValueChange={(paymentDueDay) => onChange({ paymentDueDay })}
              error={errors.paymentDueDay}
            />
          </TwView>
          <NumberInput
            label={tw('interestRate')}
            placeholder={tw('interestRatePlaceholder')}
            value={form.interestRate}
            onValueChange={(interestRate) => onChange({ interestRate })}
            decimals={4}
            suffix="%"
            error={errors.interestRate}
          />
        </>
      ) : null}
    </TwView>
  );
}
