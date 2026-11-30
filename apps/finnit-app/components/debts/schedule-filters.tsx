import * as React from 'react';
import { useTranslations } from 'use-intl';
import { SlidersHorizontal } from 'lucide-react-native';

import {
  activeScheduleFilters,
  DEFAULT_SCHEDULE_FILTERS,
  SCHEDULE_STATUS_FILTERS,
  type ScheduleFilters,
  type ScheduleStatusFilter,
} from '@finnit/core/debts/charge-schedule-view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

const ALL = '';

/**
 * The payment table's toolbar: "Ocultar pagados" right there, and a
 * filters button (with how many are in use) that opens a sheet with the
 * status, the purchase and the dates.
 */
export function ScheduleFilterBar({
  filters,
  purchases,
  shown,
  total,
  onChange,
}: {
  filters: ScheduleFilters;
  /** The purchases it can be narrowed to (none: no purchase filter). */
  purchases: { value: string; label: string }[];
  shown: number;
  total: number;
  onChange: (filters: ScheduleFilters) => void;
}) {
  const tf = useTranslations('debts.scheduleFilters');
  const { t, locale } = useLocalizer();
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(filters);
  const count = activeScheduleFilters(filters) - (filters.hidePaid ? 0 : 1);

  const toggleStatus = (status: ScheduleStatusFilter) =>
    setDraft((current) => ({
      ...current,
      statuses: current.statuses.includes(status) ? current.statuses.filter((s) => s !== status) : [...current.statuses, status],
    }));

  return (
    <TwView className="gap-1">
      <TwView className="flex-row items-center gap-3">
        <TwPressable
          accessibilityRole="switch"
          accessibilityState={{ checked: filters.hidePaid }}
          onPress={() => onChange({ ...filters, hidePaid: !filters.hidePaid })}
          className="flex-1 flex-row items-center gap-3"
        >
          <Switch checked={filters.hidePaid} onCheckedChange={(hidePaid) => onChange({ ...filters, hidePaid })} accessibilityLabel={tf('hidePaid')} />
          <Text className="text-sm">{tf('hidePaid')}</Text>
        </TwPressable>
        <TwView>
          <Button
            size="sm"
            variant="outline"
            icon={SlidersHorizontal}
            label={tf('button')}
            onPress={() => {
              setDraft(filters);
              setOpen(true);
            }}
          />
          {count > 0 ? (
            <TwView
              pointerEvents="none"
              className="absolute -right-1.5 -top-1.5 size-5 items-center justify-center rounded-full border-2 border-surface bg-brand"
            >
              <Text weight="bold" className="text-[10px] text-brand-foreground">
                {String(count)}
              </Text>
            </TwView>
          ) : null}
        </TwView>
      </TwView>
      {shown !== total ? <Text className="text-xs text-on-surface-variant">{tf('showing', { shown, count: total })}</Text> : null}

      {open ? (
        <Sheet
          open
          onOpenChange={setOpen}
          title={tf('title')}
          closeLabel={t('common.close')}
          footer={
            <TwView className="flex-row gap-2">
              <Button
                variant="outline"
                label={tf('clear')}
                className="flex-1"
                onPress={() => {
                  onChange(DEFAULT_SCHEDULE_FILTERS);
                  setOpen(false);
                }}
              />
              <Button
                label={tf('apply')}
                className="flex-1"
                onPress={() => {
                  onChange(draft);
                  setOpen(false);
                }}
              />
            </TwView>
          }
        >
          <SheetBody>
            <TwView className="flex-row items-center gap-3">
              <Text className="flex-1 text-sm">{tf('hidePaid')}</Text>
              <Switch checked={draft.hidePaid} onCheckedChange={(hidePaid) => setDraft({ ...draft, hidePaid })} accessibilityLabel={tf('hidePaid')} />
            </TwView>
            <TwView className="gap-2">
              <Text weight="medium" className="text-sm">
                {tf('status')}
              </Text>
              <TwView className="flex-row flex-wrap gap-2">
                {SCHEDULE_STATUS_FILTERS.map((status) => {
                  const selected = draft.statuses.includes(status);
                  return (
                    <TwPressable
                      key={status}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      onPress={() => toggleStatus(status)}
                      className={cn(
                        'rounded-full border px-3 py-1.5',
                        selected ? 'border-brand-30 bg-brand-10' : 'border-outline active:bg-accent',
                      )}
                    >
                      <Text weight={selected ? 'medium' : undefined} className="text-sm">
                        {tf(`statuses.${status}`)}
                      </Text>
                    </TwPressable>
                  );
                })}
              </TwView>
            </TwView>
            {purchases.length > 1 ? (
              <Select
                label={tf('purchase')}
                title={tf('purchase')}
                options={[{ value: ALL, label: tf('allPurchases') }, ...purchases]}
                value={draft.chargeId ?? ALL}
                onValueChange={(value) => setDraft({ ...draft, chargeId: value || null })}
                closeLabel={t('common.close')}
              />
            ) : null}
            <TwView className="flex-row gap-3">
              <TwView className="flex-1">
                <DatePicker
                  label={tf('from')}
                  value={draft.from ?? undefined}
                  onChange={(day) => setDraft({ ...draft, from: day ?? null })}
                  locale={locale}
                  clearable
                  clearLabel={tf('clear')}
                  closeLabel={t('common.close')}
                />
              </TwView>
              <TwView className="flex-1">
                <DatePicker
                  label={tf('to')}
                  value={draft.to ?? undefined}
                  onChange={(day) => setDraft({ ...draft, to: day ?? null })}
                  locale={locale}
                  clearable
                  clearLabel={tf('clear')}
                  closeLabel={t('common.close')}
                />
              </TwView>
            </TwView>
          </SheetBody>
        </Sheet>
      ) : null}
    </TwView>
  );
}
