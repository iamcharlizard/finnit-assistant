'use client';

import { useTranslations } from 'next-intl';
import { FileUp, Maximize2, Minimize2, Pencil, RefreshCw } from 'lucide-react';

import type { AccountAction } from '@/components/accounts/account-actions';
import { accountsHref } from '@finnit/core/accounts/href';
import type { AccountSummary } from '@finnit/core/accounts/view';
import type { DayKey } from '@finnit/core/finance/dates';

/**
 * The selected account's actions: card statement, balance update, edit and
 * its own page (or back to the list from it). A hook so the screen calls
 * it before its early returns.
 */
export function useAccountActions({
  account,
  day,
  focused,
  listHref,
  onUpdateBalance,
  onEdit,
}: {
  /** None (all accounts together): no actions. */
  account: AccountSummary | null;
  day: DayKey | null;
  focused: boolean;
  listHref: string;
  onUpdateBalance: () => void;
  onEdit: () => void;
}): AccountAction[] {
  const t = useTranslations();
  if (!account) return [];
  return [
    ...(account.type === 'credit'
      ? [
          {
            key: 'statement',
            icon: FileUp,
            label: t('statements.uploadFromAccount'),
            href: `/statements?account=${encodeURIComponent(account.id)}`,
          },
        ]
      : []),
    ...(account.archived
      ? []
      : [
          {
            key: 'balance',
            icon: RefreshCw,
            label: t('accounts.balanceUpdate.action'),
            onSelect: onUpdateBalance,
          },
        ]),
    {
      key: 'edit',
      icon: Pencil,
      label: t('accounts.edit'),
      onSelect: onEdit,
    },
    focused
      ? {
          key: 'collapse',
          icon: Minimize2,
          label: t('accounts.focus.collapse'),
          href: listHref,
        }
      : {
          key: 'expand',
          icon: Maximize2,
          label: t('accounts.focus.expand'),
          href: accountsHref({
            account: account.id,
            archived: false,
            day,
            focused: true,
          }),
        },
  ];
}
