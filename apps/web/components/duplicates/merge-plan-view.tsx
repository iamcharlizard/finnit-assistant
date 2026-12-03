'use client';

import { useTranslations } from 'next-intl';
import { ArrowRight } from 'lucide-react';

import { RadioOption } from '@finnit/ui/components/ui/radio-option';

import type { MergeNameFrom } from '@finnit/core/duplicates/request';
import type { MergePlan } from '@finnit/core/duplicates/view';
import { MergeSideCard } from './merge-side-card';

/** "Marcar como duplicado", second step: what stays, what goes, which name. */
export function MergePlanView({
  plan,
  chosenName,
  onName,
}: {
  plan: MergePlan;
  chosenName: MergeNameFrom;
  onName: (name: MergeNameFrom) => void;
}) {
  const td = useTranslations('duplicates.dialog');
  return (
    <>
      <div className="grid items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <MergeSideCard side={plan.drop} label={td('drop')} tone="drop" />
        <ArrowRight
          aria-hidden
          className="hidden size-5 self-center text-on-surface-variant sm:block"
        />
        <MergeSideCard side={plan.keep} label={td('keep')} tone="keep" />
      </div>
      {plan.blocked ? (
        <p role="alert" className="text-sm text-expense">
          {td('bothBank')}
        </p>
      ) : (
        <>
          {plan.names.length > 1 ? (
            <div
              role="radiogroup"
              aria-label={td('name')}
              className="flex flex-col gap-2"
            >
              <p className="text-sm font-medium text-on-background">
                {td('name')}
              </p>
              {plan.names.map((name) => (
                <RadioOption
                  key={name.value}
                  selected={chosenName === name.value}
                  title={name.label}
                  meta={
                    name.value === 'keep' ? plan.keep.origin : plan.drop.origin
                  }
                  onSelect={() => onName(name.value)}
                />
              ))}
            </div>
          ) : null}
          <p className="text-sm text-on-surface-variant">
            {td('outcome', {
              name: plan.drop.title,
              amount: plan.drop.amount,
              account: plan.drop.account,
            })}
          </p>
        </>
      )}
    </>
  );
}
