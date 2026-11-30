'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { SlidersHorizontal } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@finnit/ui/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';
import { Switch } from '@finnit/ui/components/ui/switch';
import { cn } from '@finnit/ui/lib/utils';

import {
  activeScheduleFilters,
  DEFAULT_SCHEDULE_FILTERS,
  SCHEDULE_STATUS_FILTERS,
  type ScheduleFilters,
} from '@finnit/core/debts/charge-schedule-view';

const ALL = 'all';

/**
 * The payment table's toolbar: "Ocultar pagados" right there, and
 * "Filtros" (with how many are in use) with the status, the purchase and
 * the dates; how many payments show when some are left out.
 */
export function ScheduleFilterBar({
  filters,
  purchases,
  shown,
  total,
  onChange,
}: {
  filters: ScheduleFilters;
  /** The purchases it can be narrowed to (one or none: no purchase filter). */
  purchases: { value: string; label: string }[];
  shown: number;
  total: number;
  onChange: (filters: ScheduleFilters) => void;
}) {
  const tf = useTranslations('debts.scheduleFilters');
  const locale = useLocale();
  const switchId = React.useId();
  const purchaseId = React.useId();
  const count = activeScheduleFilters(filters) - (filters.hidePaid ? 0 : 1);
  const set = (patch: Partial<ScheduleFilters>) =>
    onChange({ ...filters, ...patch });

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <label
        htmlFor={switchId}
        className="flex cursor-pointer items-center gap-2 text-sm text-on-background"
      >
        <Switch
          id={switchId}
          checked={filters.hidePaid}
          onCheckedChange={(hidePaid) => set({ hidePaid })}
        />
        {tf('hidePaid')}
      </label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="relative"
          >
            <SlidersHorizontal aria-hidden /> {tf('button')}
            {count > 0 ? (
              <span className="ml-1 rounded-full bg-brand px-1.5 text-[10px] font-bold text-brand-foreground">
                {count}
              </span>
            ) : null}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="flex w-80 flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{tf('status')}</legend>
            <div className="flex flex-wrap gap-2">
              {SCHEDULE_STATUS_FILTERS.map((status) => {
                const selected = filters.statuses.includes(status);
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      set({
                        statuses: selected
                          ? filters.statuses.filter((s) => s !== status)
                          : [...filters.statuses, status],
                      })
                    }
                    className={cn(
                      'rounded-full border px-3 py-1 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-brand/30 bg-brand/10 font-medium'
                        : 'border-outline hover:bg-accent',
                    )}
                  >
                    {tf(`statuses.${status}`)}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {purchases.length > 1 ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={purchaseId} className="text-sm font-medium">
                {tf('purchase')}
              </label>
              <Select
                value={filters.chargeId ?? ALL}
                onValueChange={(value) =>
                  set({ chargeId: value === ALL ? null : value })
                }
              >
                <SelectTrigger id={purchaseId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{tf('allPurchases')}</SelectItem>
                  {purchases.map((purchase) => (
                    <SelectItem key={purchase.value} value={purchase.value}>
                      {purchase.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <DatePicker
              label={tf('from')}
              value={filters.from ?? undefined}
              max={filters.to ?? undefined}
              onChange={(from) => set({ from: from ?? null })}
              locale={locale}
              displayFormat="d MMM yy"
              clearable
              clearLabel={tf('clear')}
            />
            <DatePicker
              label={tf('to')}
              value={filters.to ?? undefined}
              min={filters.from ?? undefined}
              onChange={(to) => set({ to: to ?? null })}
              locale={locale}
              displayFormat="d MMM yy"
              clearable
              clearLabel={tf('clear')}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-end"
            onClick={() => onChange(DEFAULT_SCHEDULE_FILTERS)}
          >
            {tf('clear')}
          </Button>
        </PopoverContent>
      </Popover>
      {shown !== total ? (
        <span className="text-xs text-on-surface-variant">
          {tf('showing', { shown, count: total })}
        </span>
      ) : null}
    </div>
  );
}
