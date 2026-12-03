import { useTranslations } from 'use-intl';

import { monthOf, type DayKey } from '@finnit/core/finance/dates';
import {
  hasRange,
  withPeriod,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocale } from '@/lib/i18n/i18n-provider';

/** How the history's dates are narrowed. */
export function dateModeOf(filters: Filters): 'range' | 'all' | 'month' {
  return hasRange(filters) ? 'range' : filters.period === 'all' ? 'all' : 'month';
}

/** The filters' "Fechas" tab: this month or all of it, or a range of days. */
export function DatesFilterTab({
  filters,
  today,
  onChange,
}: {
  filters: Filters;
  today: DayKey;
  onChange: (next: Filters) => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const tc = useTranslations('common');
  const { locale } = useLocale();
  const dateMode = dateModeOf(filters);
  return (
    <TwView className="gap-1 pt-2">
      <TwView accessibilityRole="radiogroup" className="flex-row gap-1 rounded-full bg-track p-1">
        {(['month', 'all'] as const).map((option) => (
          <TwPressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected: dateMode === option }}
            onPress={() => onChange(withPeriod(filters, option === 'all' ? 'all' : monthOf(today)))}
            className={cn(
              'min-h-10 flex-1 items-center justify-center rounded-full px-3',
              dateMode === option ? 'bg-surface' : '',
            )}
          >
            <Text
              weight="medium"
              className={cn('text-sm', dateMode === option ? 'text-on-background' : 'text-on-surface-variant')}
            >
              {option === 'all' ? tf('allTime') : tf('month')}
            </Text>
          </TwPressable>
        ))}
      </TwView>
      <Text weight="medium" className="px-1 pt-2 text-xs text-on-surface-variant">
        {t('range')}
      </Text>
      <TwView className="flex-row gap-2">
        <TwView className="flex-1">
          <DatePicker
            locale={locale}
            placeholder={t('from')}
            value={filters.from}
            max={filters.to ?? today}
            clearable
            clearLabel={t('clearDate')}
            onChange={(from) => onChange({ ...filters, from })}
            closeLabel={tc('close')}
          />
        </TwView>
        <TwView className="flex-1">
          <DatePicker
            locale={locale}
            placeholder={t('to')}
            value={filters.to}
            min={filters.from}
            max={today}
            clearable
            clearLabel={t('clearDate')}
            onChange={(to) => onChange({ ...filters, to })}
            closeLabel={tc('close')}
          />
        </TwView>
      </TwView>
    </TwView>
  );
}
