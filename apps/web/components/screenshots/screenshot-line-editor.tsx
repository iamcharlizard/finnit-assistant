'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { Input } from '@finnit/ui/components/ui/input';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { Textarea } from '@finnit/ui/components/ui/textarea';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import { SwitchField } from '@/components/finance/switch-field';
import { todayKey } from '@finnit/core/finance/dates';
import type { EntryCategory } from '@finnit/core/new-entry/graphql';
import { categoryOptions } from '@finnit/core/new-entry/options';
import type { PayableOption } from '@finnit/core/recurring/pay';
import type {
  ScreenshotLine,
  ScreenshotLineChange,
} from '@finnit/core/screenshots/graphql';
import { withLinePayment } from '@finnit/core/screenshots/payments';
import {
  lineChangeOf,
  lineDraftOf,
  validateLineDraft,
  type LineDraft,
  type ScreenshotRow,
} from '@finnit/core/screenshots/view';
import { CHECK_CLASS } from './check-class';
import { ScreenshotPaysField } from './screenshot-pays-field';

/**
 * Fixing one movement read from the screenshot, in place of its row; also
 * its notes and, for an expense, the payment it pays ("Avanzado").
 */
export function ScreenshotLineEditor({
  line,
  row,
  currency,
  categories,
  payOptions,
  busy,
  onCancel,
  onSave,
}: {
  line: ScreenshotLine;
  row: ScreenshotRow;
  currency: string;
  categories: EntryCategory[];
  /** The payments it can pay (see `linePayableOptions`). */
  payOptions: PayableOption[];
  busy: boolean;
  onCancel: () => void;
  onSave: (change: ScreenshotLineChange) => void;
}) {
  const t = useTranslations('screenshots.review');
  const tf = useTranslations('newEntry.fields');
  const locale = useLocale();
  const today = todayKey();
  const [draft, setDraft] = React.useState<LineDraft>(() => lineDraftOf(line));
  const [tried, setTried] = React.useState(false);
  const errors = tried ? validateLineDraft(draft, today) : {};
  const set = (patch: Partial<LineDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const categoryItems = React.useMemo(
    () =>
      categoryOptions(
        categories,
        draft.direction === 'in' ? 'income' : 'expense',
        locale,
      ),
    [categories, draft.direction, locale],
  );

  function save() {
    setTried(true);
    if (Object.keys(validateLineDraft(draft, today)).length > 0) return;
    const change = lineChangeOf(line, draft);
    if (change) onSave(change as ScreenshotLineChange);
    else onCancel();
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-brand p-3">
      {row.needsCheck ? (
        <p className="rounded-input border border-amber-500 px-3 py-2 text-xs text-on-surface-variant">
          {t('checkEditHint')}
        </p>
      ) : null}
      <Input
        label={t('merchant')}
        value={draft.merchant}
        maxLength={120}
        autoComplete="off"
        onChange={(e) => set({ merchant: e.target.value })}
        error={errors.merchant && t(`errors.${errors.merchant}`)}
        className={row.checkMerchant ? CHECK_CLASS : undefined}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput
          label={t('amount')}
          value={draft.amount}
          currency={currency}
          onValueChange={(amount) => set({ amount })}
          error={errors.amount && t(`errors.${errors.amount}`)}
          className={row.checkAmount ? CHECK_CLASS : undefined}
        />
        <DatePicker
          label={t('date')}
          value={draft.date}
          max={today}
          locale={locale}
          onChange={(date) => date && set({ date })}
          error={errors.date && t(`errors.${errors.date}`)}
          className={row.checkDate ? CHECK_CLASS : undefined}
        />
      </div>
      <ToggleGroup
        type="single"
        value={draft.direction}
        onValueChange={(value) =>
          value && set({ direction: value as LineDraft['direction'] })
        }
        className="flex-wrap"
      >
        <ToggleGroupItem value="out">{t('directionOut')}</ToggleGroupItem>
        <ToggleGroupItem value="in">{t('directionIn')}</ToggleGroupItem>
      </ToggleGroup>
      <Combobox
        label={t('category')}
        options={categoryItems}
        value={draft.categoryId || undefined}
        onChange={(categoryId) => set({ categoryId: categoryId ?? '' })}
        placeholder={t('categoryPlaceholder')}
        searchPlaceholder={tf('categorySearch')}
        emptyText={tf('categoryEmpty')}
        clearable
      />
      <SwitchField
        label={t('inProcessLabel')}
        hint={t('inProcessHint')}
        checked={draft.inProcess}
        onCheckedChange={(inProcess) => set({ inProcess })}
      />
      <Textarea
        label={tf('note')}
        placeholder={tf('notePlaceholder')}
        value={draft.notes}
        onChange={(e) => set({ notes: e.target.value })}
        rows={2}
        maxLength={1000}
      />
      {draft.direction === 'out' && payOptions.length > 0 ? (
        <ScreenshotPaysField
          value={draft.pays}
          options={payOptions}
          onChange={(option) =>
            setDraft((current) => withLinePayment(current, option))
          }
        />
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('cancelEdit')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={save}
        >
          {t('done')}
        </Button>
      </div>
    </div>
  );
}
