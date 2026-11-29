import * as React from 'react';
import { ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { CircleAlert, Pencil } from 'lucide-react-native';

import { todayKey } from '@finnit/core/finance/dates';
import {
  NEW_ENTRY_DATA_QUERY,
  type EntryCategory,
  type NewEntryData,
} from '@finnit/core/new-entry/graphql';
import { accountOptions, categoryOptions } from '@finnit/core/new-entry/options';
import {
  CONFIRM_SCREENSHOT_MUTATION,
  DISCARD_SCREENSHOT_MUTATION,
  SCREENSHOT_IMPORT_QUERY,
  SET_SCREENSHOT_ACCOUNT_MUTATION,
  UPDATE_SCREENSHOT_LINE_MUTATION,
  type ScreenshotImport,
  type ScreenshotLine,
  type ScreenshotLineChange,
} from '@finnit/core/screenshots/graphql';
import {
  buildScreenshotReview,
  lineChangeOf,
  lineDraftOf,
  validateLineDraft,
  type LineDraft,
  type ScreenshotRow,
} from '@finnit/core/screenshots/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { useToken } from '@finnit/ui-native/theme/theme-root';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Checkbox } from '@finnit/ui-native/components/ui/checkbox';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { FormSheetScreen } from '@/components/shell/form-sheet';
import { useGql } from '@/lib/graphql/runner';
import { useLocale, useLocalizer } from '@/lib/i18n/i18n-provider';
import { fileQueue } from '@/lib/offline/file-queue';
import { emitTransactionsChanged } from '@/lib/transactions/events';

/** Fields read poorly: the same amber as the expense form's checks. */
const CHECK_CLASS = 'border-amber-500';

const POLL_MS = 3_000;

/**
 * The movements read from a screenshot (the web's ScreenshotReview): the
 * account they belong to, each line with what to check, the ones already
 * registered (left out unless the user says otherwise), and saving them
 * all at once. Opened after reading one, or from its notification.
 */
export function ScreenshotReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTranslations('screenshots');
  const tc = useTranslations('common');
  const tf = useTranslations('newEntry.fields');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const tint = useToken('--brand-ink');
  const [{ data }] = useQuery<NewEntryData>({ query: NEW_ENTRY_DATA_QUERY, requestPolicy: 'cache-and-network' });
  const accounts = React.useMemo(() => (data?.accounts.edges ?? []).map((e) => e.node), [data]);
  const categories = data?.categories ?? [];
  const [shot, setShot] = React.useState<ScreenshotImport | null>(null);
  const [loadError, setLoadError] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    gql<{ screenshotImport: ScreenshotImport }>(SCREENSHOT_IMPORT_QUERY, { id })
      .then((result) => {
        setLoadError(false);
        setShot(result.screenshotImport);
      })
      .catch(() => setLoadError(true));
  }, [gql, id]);
  React.useEffect(load, [load]);

  // Opened while the server still reads it: ask again every few seconds.
  const reading = shot?.status === 'uploaded' || shot?.status === 'processing';
  React.useEffect(() => {
    if (!reading) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [reading, load]);

  async function run<T>(action: () => Promise<T>, failure: string): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch {
      setError(failure);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function chooseAccount(accountId: string) {
    if (!shot || shot.account?.id === accountId) return;
    const next = await run(
      async () => (await gql<{ setScreenshotAccount: ScreenshotImport }>(SET_SCREENSHOT_ACCOUNT_MUTATION, { id: shot.id, accountId })).setScreenshotAccount,
      t('errors.accountFailed'),
    );
    if (next) setShot(next);
  }

  async function changeLine(lineId: string, change: ScreenshotLineChange): Promise<boolean> {
    const next = await run(
      async () => (await gql<{ updateScreenshotLine: ScreenshotImport }>(UPDATE_SCREENSHOT_LINE_MUTATION, { lineId, input: change })).updateScreenshotLine,
      t('errors.lineFailed'),
    );
    if (next) setShot(next);
    return next !== null;
  }

  async function finish() {
    await fileQueue.reviewed(id).catch(() => undefined);
    emitTransactionsChanged();
    router.back();
  }

  async function save() {
    if (!shot) return;
    const count = shot.lines.filter((line) => line.status === 'pending').length;
    const saved = await run(() => gql(CONFIRM_SCREENSHOT_MUTATION, { id: shot.id }), t('errors.saveFailed'));
    if (saved === null) return;
    toast.success(count > 0 ? t('toasts.saved', { count }) : t('toasts.savedNone'));
    await finish();
  }

  async function discard() {
    if (!shot) return;
    const done = await run(() => gql(DISCARD_SCREENSHOT_MUTATION, { id: shot.id }), t('errors.discardFailed'));
    if (done === null) return;
    toast.success(t('toasts.discarded'));
    await finish();
  }

  const review = shot?.status === 'needs_review' ? buildScreenshotReview(shot, l) : null;
  const close = { kind: 'close' as const, label: t('actions.close'), onPress: () => router.back() };

  if (!review || !shot) {
    let body: React.ReactNode;
    if (loadError && !shot) {
      body = (
        <TwView className="items-center gap-3 py-16">
          <Text className="text-center text-sm text-on-surface-variant">{tc('unreachable')}</Text>
          <Button variant="outline" label={tc('retry')} onPress={load} />
        </TwView>
      );
    } else if (!shot || reading) {
      body = (
        <TwView className="items-center gap-3 py-16">
          <ActivityIndicator color={tint} />
          {shot ? <Text className="text-center text-sm text-on-surface-variant">{t('readingHint')}</Text> : null}
        </TwView>
      );
    } else {
      const reason = shot.status === 'confirmed' ? 'alreadyConfirmed' : shot.status === 'discarded' ? 'discarded' : 'readFailed';
      body = (
        <TwView className="gap-3 py-4">
          <Text className="text-sm text-on-surface-variant">{t(`failed.${reason}`)}</Text>
          <Button label={t('actions.close')} onPress={() => void finish()} className="w-full" />
        </TwView>
      );
    }
    const title = reading ? t('titles.reading') : shot && shot.status !== 'needs_review' ? t('titles.failed') : t('titles.review');
    return (
      <FormSheetScreen title={title} back={close}>
        {body}
      </FormSheetScreen>
    );
  }

  const accountItems = accountOptions(accounts).map(({ value, label }) => ({ value, label }));
  const lineById = new Map(shot.lines.map((line) => [line.id, line]));
  const editingLine = editing ? lineById.get(editing) : undefined;
  const editingRow = editing ? review.rows.find((row) => row.id === editing) : undefined;

  return (
    <FormSheetScreen
      title={t('titles.review')}
      back={close}
      footer={
        <TwView className="gap-2">
          {shot.account && review.toSave > 0 ? (
            <Text weight="bold" className="px-1 text-sm">
              {t('review.total', { amount: review.total })}
            </Text>
          ) : null}
          <Button
            label={t('review.save', { count: review.toSave })}
            disabled={busy || !shot.account || review.blocked || review.toSave === 0}
            onPress={() => void save()}
          />
          <Button variant="ghost" label={t('review.discard')} disabled={busy} onPress={() => void discard()} />
        </TwView>
      }
    >
      <TwView className="gap-1">
        <Select
          label={t('review.account')}
          options={accountItems}
          value={shot.account?.id ?? null}
          onValueChange={(accountId) => void chooseAccount(accountId)}
          placeholder={t('review.accountPlaceholder')}
          searchable={accountItems.length > 6}
          searchPlaceholder={tf('accountSearch')}
          emptyLabel={tf('accountEmpty')}
          closeLabel={tc('close')}
          disabled={busy}
          className={shot.account ? undefined : CHECK_CLASS}
        />
        <Text className="px-1 text-xs text-on-surface-variant">
          {shot.account
            ? shot.accountHint
              ? t('review.detected', { hint: shot.accountHint })
              : null
            : shot.accountHint
              ? t('review.noAccount', { hint: shot.accountHint })
              : t('review.noHint')}
        </Text>
      </TwView>

      <Text className="px-1 text-sm text-on-surface-variant">
        {t('review.read', { count: shot.movementsRead })}
        {review.toCheck > 0 ? ` · ${t('review.toCheck', { count: review.toCheck })}` : ''}
      </Text>

      {shot.account ? (
        <TwView className="gap-2">
          {review.rows.map((row) => (
            <LineRow
              key={row.id}
              row={row}
              busy={busy}
              onToggle={(include) => void changeLine(row.id, { include })}
              onEdit={() => setEditing(row.id)}
            />
          ))}
        </TwView>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-expense">
          {error}
        </Text>
      ) : null}
      {review.blocked ? (
        <TwView className="flex-row items-start gap-2">
          <Icon icon={CircleAlert} size={16} color="--on-surface-variant" />
          <Text className="flex-1 text-sm text-on-surface-variant">{t('review.blocked')}</Text>
        </TwView>
      ) : null}

      {editingLine && editingRow ? (
        <LineEditor
          key={editingLine.id}
          line={editingLine}
          row={editingRow}
          currency={shot.account?.currency ?? 'MXN'}
          categories={categories}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={async (change) => {
            if (await changeLine(editingLine.id, change)) setEditing(null);
          }}
        />
      ) : null}
    </FormSheetScreen>
  );
}

function LineRow({
  row,
  busy,
  onToggle,
  onEdit,
}: {
  row: ScreenshotRow;
  busy: boolean;
  onToggle: (include: boolean) => void;
  onEdit: () => void;
}) {
  const t = useTranslations('screenshots.review');
  const name = row.merchant || t('noName');
  return (
    <TwView
      className={cn(
        'flex-row items-start gap-3 rounded-xl border border-outline p-3',
        row.included && row.needsCheck && CHECK_CLASS,
        !row.included && 'opacity-70',
      )}
    >
      <TwView className="pt-0.5">
        <Checkbox
          checked={row.included}
          disabled={busy}
          onCheckedChange={onToggle}
          label={t('include', { merchant: name })}
          hideLabel
        />
      </TwView>
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={t('edit', { merchant: name })}
        disabled={busy}
        onPress={onEdit}
        className="min-w-0 flex-1 gap-1"
      >
        <TwView className="flex-row items-start justify-between gap-2">
          <Text weight="medium" numberOfLines={1} className="flex-1 text-sm">
            {name}
          </Text>
          <Text weight="bold" className={cn('text-sm', row.direction === 'in' ? 'text-income' : 'text-on-background')}>
            {row.amount}
          </Text>
        </TwView>
        <TwView className="flex-row flex-wrap items-center gap-2">
          <Text className="text-xs text-on-surface-variant">{row.date}</Text>
          {row.inProcess ? <Badge variant="highlight" label={t('inProcess')} /> : null}
          {row.included && row.needsCheck ? <Badge variant="outline" label={t('check')} /> : null}
        </TwView>
        {row.registered ? (
          <Text className="text-xs text-on-surface-variant">
            {t('registered', { name: row.registered.name || t('noName'), date: row.registered.date })}
          </Text>
        ) : null}
      </TwPressable>
      <TwView className="-mr-1 -mt-1">
        <Button variant="ghost" size="icon-xs" icon={Pencil} label={t('edit', { merchant: name })} disabled={busy} onPress={onEdit} />
      </TwView>
    </TwView>
  );
}

function LineEditor({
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
