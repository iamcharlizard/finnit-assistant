import * as React from 'react';
import { useTranslations } from 'use-intl';

import { todayKey } from '@finnit/core/finance/dates';
import type { EntryCategory } from '@finnit/core/new-entry/graphql';
import { categoryOptions } from '@finnit/core/new-entry/options';
import type {
  ScreenshotLine,
  ScreenshotLineChange,
} from '@finnit/core/screenshots/graphql';
import {
  lineChangeOf,
  lineDraftOf,
  validateLineDraft,
  type LineDraft,
  type ScreenshotRow,
} from '@finnit/core/screenshots/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocale } from '@/lib/i18n/i18n-provider';
import { CHECK_CLASS } from './check-class';

/** Fixing one read movement: name, amount, date, direction, category and "En proceso". */
export function LineEditor({
  line,
  row,
  currency,
  categories,
  busy,
  onCancel,
  onSave,
}: {
  line: ScreenshotLine;
  row: ScreenshotRow;
  currency: string;
  categories: EntryCategory[];
  busy: boolean;
  onCancel: () => void;
  onSave: (change: ScreenshotLineChange) => void;
}) {
  const t = useTranslations('screenshots');
  const tc = useTranslations('common');
  const tf = useTranslations('newEntry.fields');
  const { locale } = useLocale();
  const today = todayKey();
  const [draft, setDraft] = React.useState<LineDraft>(() => lineDraftOf(line));
  const [tried, setTried] = React.useState(false);
  const errors = tried ? validateLineDraft(draft, today) : {};
  const set = (patch: Partial<LineDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const categoryItems = React.useMemo(
    () => [
      { value: '', label: t('review.categoryPlaceholder') },
      ...categoryOptions(categories, draft.direction === 'in' ? 'income' : 'expense', locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    ],
    [categories, draft.direction, locale, t],
  );

  function save() {
    setTried(true);
    if (Object.keys(validateLineDraft(draft, today)).length > 0) return;
    const change = lineChangeOf(line, draft);
    if (change) onSave(change as ScreenshotLineChange);
    else onCancel();
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onCancel()}
      title={t('mobile.editTitle')}
      closeLabel={tc('close')}
      footer={
        <TwView className="flex-row gap-2">
          <Button variant="outline" label={t('review.cancelEdit')} onPress={onCancel} className="flex-1" />
          <Button label={t('review.done')} disabled={busy} onPress={save} className="flex-1" />
        </TwView>
      }
    >
      <SheetBody>
        <Input
          label={t('review.merchant')}
          value={draft.merchant}
          maxLength={120}
          autoCorrect={false}
          onChangeText={(merchant) => set({ merchant })}
          error={errors.merchant && t(`review.errors.${errors.merchant}`)}
          className={row.checkMerchant ? CHECK_CLASS : undefined}
        />
        <MoneyInput
          label={t('review.amount')}
          value={draft.amount}
          currency={currency}
          onValueChange={(amount) => set({ amount })}
          error={errors.amount && t(`review.errors.${errors.amount}`)}
          className={row.checkAmount ? CHECK_CLASS : undefined}
        />
        <DatePicker
          label={t('review.date')}
          value={draft.date}
          max={today}
          locale={locale}
          onChange={(date) => date && set({ date })}
          error={errors.date && t(`review.errors.${errors.date}`)}
          closeLabel={tc('close')}
          className={row.checkDate ? CHECK_CLASS : undefined}
        />
        <Segmented
          options={[
            { value: 'out', label: t('review.directionOut') },
            { value: 'in', label: t('review.directionIn') },
          ]}
          value={draft.direction}
          onValueChange={(direction) => set({ direction })}
        />
        <Select
          label={t('review.category')}
          options={categoryItems}
          value={draft.categoryId}
          onValueChange={(categoryId) => set({ categoryId })}
          placeholder={t('review.categoryPlaceholder')}
          searchable
          searchPlaceholder={tf('categorySearch')}
          emptyLabel={tf('categoryEmpty')}
          closeLabel={tc('close')}
        />
        <TwView className="flex-row items-center gap-3">
          <TwView className="flex-1 gap-0.5">
            <Text weight="medium" className="text-sm">
              {t('review.inProcessLabel')}
            </Text>
            <Text className="text-xs text-on-surface-variant">{t('review.inProcessHint')}</Text>
          </TwView>
          <Switch
            checked={draft.inProcess}
            onCheckedChange={(inProcess) => set({ inProcess })}
            accessibilityLabel={t('review.inProcessLabel')}
          />
        </TwView>
      </SheetBody>
    </Sheet>
  );
}
