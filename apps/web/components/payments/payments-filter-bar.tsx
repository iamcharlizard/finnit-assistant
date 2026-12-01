'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { CreditCard, Search, Shapes } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { DropdownMenuCheckboxItem } from '@finnit/ui/components/ui/dropdown-menu';
import { InputWithIcon } from '@finnit/ui/components/ui/input-with-icon';
import { Switch } from '@finnit/ui/components/ui/switch';

import { FilterMenu } from '@/components/filters/filter-menu';
import type { RecurringKind } from '@finnit/core/finance/types';
import {
  activePaymentFilters,
  DEFAULT_PAYMENT_FILTERS,
  type PaymentFilters,
} from '@finnit/core/recurring/payment-filters';

/**
 * The "Pagos" list's filter bar: search, "Mostrar pagados" (off: only what
 * is still to pay or to reconcile) and the type and account menus.
 */
export function PaymentsFilterBar({
  filters,
  onChange,
  kinds,
  accounts,
}: {
  filters: PaymentFilters;
  onChange: (next: PaymentFilters) => void;
  kinds: RecurringKind[];
  accounts: { value: string; label: string }[];
}) {
  const t = useTranslations();
  const tf = useTranslations('payments.filters');
  const switchId = React.useId();
  const set = (patch: Partial<PaymentFilters>) =>
    onChange({ ...filters, ...patch });
  const toggle = <T extends string>(list: T[], value: T, on: boolean) =>
    on ? [...list, value] : list.filter((v) => v !== value);
  const narrowed = activePaymentFilters(filters) > 0 || filters.q.trim() !== '';

  return (
    <div className="flex flex-col gap-2">
      <div role="search">
        <InputWithIcon
          iconLeft={Search}
          type="search"
          placeholder={tf('search')}
          aria-label={tf('searchLabel')}
          value={filters.q}
          onChange={(event) => set({ q: event.target.value })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor={switchId}
          className="mr-1 flex cursor-pointer items-center gap-2 text-sm text-on-background"
        >
          <Switch
            id={switchId}
            checked={filters.showPaid}
            onCheckedChange={(showPaid) => set({ showPaid })}
          />
          {tf('showPaid')}
        </label>
        {kinds.length > 1 ? (
          <FilterMenu
            icon={Shapes}
            label={tf('kinds')}
            count={filters.kinds.length}
          >
            {kinds.map((kind) => (
              <DropdownMenuCheckboxItem
                key={kind}
                checked={filters.kinds.includes(kind)}
                onCheckedChange={(on) =>
                  set({ kinds: toggle(filters.kinds, kind, on) })
                }
              >
                {t(`finance.recurringKinds.${kind}`)}
              </DropdownMenuCheckboxItem>
            ))}
          </FilterMenu>
        ) : null}
        {accounts.length > 1 ? (
          <FilterMenu
            icon={CreditCard}
            label={tf('accounts')}
            count={filters.accounts.length}
          >
            {accounts.map((account) => (
              <DropdownMenuCheckboxItem
                key={account.value}
                checked={filters.accounts.includes(account.value)}
                onCheckedChange={(on) =>
                  set({
                    accounts: toggle(filters.accounts, account.value, on),
                  })
                }
              >
                <span className="min-w-0 truncate">{account.label}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </FilterMenu>
        ) : null}
        {narrowed ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange({
                ...DEFAULT_PAYMENT_FILTERS,
                showPaid: filters.showPaid,
              })
            }
          >
            {tf('clear')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
