'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';

import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import { loanAccounts } from '@finnit/core/debts/detail-view';
import { startsEmpty } from '@finnit/core/debts/loan-form';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { accountOptions } from '@finnit/core/new-entry/options';
import type { MergeState } from '../use-merge-candidates';
import { LoanAccountsSection } from './loan-accounts-section';
import { LoanBasicsSection } from './loan-basics-section';
import { LoanDestinationSection } from './loan-destination-section';
import { LoanDueSection } from './loan-due-section';
import { LoanPaidSection } from './loan-paid-section';
import type { LoanSectionProps } from './loan-section-props';
import { LoanTermsSection } from './loan-terms-section';

/**
 * A loan's fields, top to bottom: what it is and from whom, its terms,
 * what was already paid, where the money went (when some was lent), when
 * a personal loan's amount is due, and the accounts and categories its
 * payments use.
 */
export function LoanFields({
  merge,
  accounts,
  categories,
  today,
  ...props
}: LoanSectionProps & {
  merge: MergeState;
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  today: DayKey;
}) {
  const locale = useLocale();
  const usable = React.useMemo(() => loanAccounts(accounts), [accounts]);
  const accountItems = React.useMemo(() => accountOptions(usable), [usable]);
  const categoryItems = React.useMemo(
    () => budgetCategoryOptions(categories, locale),
    [categories, locale],
  );

  return (
    <>
      <LoanBasicsSection {...props} merge={merge} today={today} />
      <LoanTermsSection {...props} />
      <LoanPaidSection {...props} accountItems={accountItems} today={today} />
      {startsEmpty(props.form) ? null : (
        <LoanDestinationSection {...props} accountItems={accountItems} />
      )}
      <LoanDueSection {...props} today={today} />
      <LoanAccountsSection
        {...props}
        accountItems={accountItems}
        categoryItems={categoryItems}
      />
    </>
  );
}
