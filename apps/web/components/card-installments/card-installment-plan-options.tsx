'use client';

import { useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';

import { ChoiceOption } from '@/components/loan-links/choice-option';
import type {
  CardInstallmentChoice,
  CardInstallmentPlanView,
} from '@finnit/core/debts/card-installment-links';

/**
 * The card's purchases in installments an expense can be linked to: each
 * one's name and detail, and its options (the whole purchase or one
 * installment; the one that fits is marked "Propuesta").
 */
export function CardInstallmentPlanOptions({
  plans,
  pickedKey,
  onPick,
}: {
  plans: CardInstallmentPlanView[];
  pickedKey: string | null;
  onPick: (choice: CardInstallmentChoice) => void;
}) {
  const t = useTranslations('transaction.linkCardInstallment');
  return (
    <>
      {plans.map((plan) => (
        <section key={plan.debtId} className="flex flex-col gap-2">
          <div className="px-1">
            <h3 className="text-sm font-semibold text-on-background">
              {plan.name}
            </h3>
            <p className="text-xs text-on-surface-variant">{plan.detail}</p>
          </div>
          {plan.note ? (
            <p className="px-1 text-xs text-on-surface-variant">{plan.note}</p>
          ) : null}
          {plan.rows.length > 0 ? (
            <div
              role="radiogroup"
              aria-label={plan.name}
              className="flex flex-col gap-2"
            >
              {plan.rows.map((row) => (
                <ChoiceOption
                  key={row.key}
                  selected={pickedKey === row.key}
                  title={row.title}
                  meta={row.meta}
                  badges={
                    row.proposed ? (
                      <Badge variant="brand">{t('proposed')}</Badge>
                    ) : null
                  }
                  onSelect={() => onPick(row.choice)}
                />
              ))}
            </div>
          ) : null}
        </section>
      ))}
    </>
  );
}
