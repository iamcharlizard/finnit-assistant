'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Label } from '@finnit/ui/components/ui/label';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import { SwitchField } from '@/components/finance/switch-field';
import { SelectField } from '@/components/recurring/select-field';
import {
  cardInstallmentPreview,
  cardInstallmentSpan,
  cardTermsOf,
  type CardInstallmentErrorCode,
  type CardInstallmentErrors,
  type CardInstallmentForm,
} from '@finnit/core/debts/card-installments';
import { LOAN_INTEREST_MODES } from '@finnit/core/debts/types';
import { shortDate } from '@finnit/core/finance/dates';
import { formatMoney } from '@finnit/core/finance/money';
import type { ApiAccount } from '@finnit/core/finance/types';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * With or without interest (given as in loans) and what each installment,
 * the total and the interest come to, with the months it spans.
 */
export function CardInstallmentInterest({
  form,
  errors,
  update,
  accounts,
  card,
  currency,
}: {
  form: CardInstallmentForm;
  errors: CardInstallmentErrors;
  update: (patch: Partial<CardInstallmentForm>) => void;
  accounts: ApiAccount[];
  card: ApiAccount | undefined;
  currency: string;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.cardInstallments');
  const locale = useLocale();
  const money = (n: number) => formatMoney(n, currency, locale);
  const errorText = (code: CardInstallmentErrorCode | undefined) =>
    code ? t(`debts.cardInstallmentValidation.${code}`) : undefined;
  const preview = cardInstallmentPreview(form);
  const span = cardInstallmentSpan(form, accounts);
  const hasTerms = Boolean(cardTermsOf(card));

  return (
    <section className="flex flex-col gap-4 rounded-card border border-outline p-4">
      <fieldset className="flex flex-col gap-2">
        <Label className="px-1">{tf('interest')}</Label>
        <ToggleGroup
          type="single"
          value={form.withInterest ? 'with' : 'without'}
          onValueChange={(value) =>
            value && update({ withInterest: value === 'with' })
          }
          className="flex-wrap"
        >
          <ToggleGroupItem value="without">{tf('noInterest')}</ToggleGroupItem>
          <ToggleGroupItem value="with">{tf('withInterest')}</ToggleGroupItem>
        </ToggleGroup>
      </fieldset>

      {form.withInterest ? (
        <>
          <SelectField
            label={t('debts.loan.interestMode')}
            value={form.interestMode}
            options={LOAN_INTEREST_MODES.map((mode) => ({
              value: mode,
              label: t(`debts.interestModes.${mode}`),
            }))}
            onChange={(interestMode) => update({ interestMode })}
            hint={t(`debts.interestModeHints.${form.interestMode}`)}
          />
          {form.interestMode === 'rate' ? (
            <>
              <NumberInput
                decimals={4}
                suffix="%"
                label={t('debts.loan.rate')}
                placeholder={t('debts.loan.ratePlaceholder')}
                value={form.rate}
                onValueChange={(value) => update({ rate: value })}
                error={errorText(errors.rate)}
              />
              <SwitchField
                label={t('debts.loan.vat')}
                hint={t('debts.loan.vatHint')}
                checked={form.includesVat}
                onCheckedChange={(includesVat) => update({ includesVat })}
              />
            </>
          ) : null}
          {form.interestMode === 'total_amount' ? (
            <MoneyInput
              label={t('debts.loan.totalToRepay')}
              value={form.totalToRepay}
              currency={currency}
              onValueChange={(value) => update({ totalToRepay: value })}
              error={errorText(errors.totalToRepay)}
            />
          ) : null}
          {form.interestMode === 'installment_amount' ? (
            <MoneyInput
              label={t('debts.loan.installmentAmount')}
              value={form.installmentAmount}
              currency={currency}
              onValueChange={(value) => update({ installmentAmount: value })}
              error={errorText(errors.installmentAmount)}
            />
          ) : null}
        </>
      ) : null}

      {preview ? (
        <div
          aria-live="polite"
          className="flex flex-col gap-1 rounded-input bg-income/10 p-3 text-sm text-on-background"
        >
          <p>
            {tf('preview', {
              count: Number(form.months),
              amount: money(preview.installmentAmount),
              total: money(preview.totalToRepay),
            })}
            {preview.interest > 0
              ? ` · ${tf('previewInterest', { interest: money(preview.interest) })}`
              : null}
          </p>
          {span ? (
            <p className="text-xs text-on-surface-variant">
              {tf(hasTerms ? 'span' : 'spanNoTerms', {
                first: shortDate(span.first, locale),
                last: shortDate(span.last, locale),
              })}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
