import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { CircleAlert } from 'lucide-react-native';

import {
  NEW_ENTRY_DATA_QUERY,
  type NewEntryData,
} from '@finnit/core/new-entry/graphql';
import { accountOptions } from '@finnit/core/new-entry/options';
import { buildScreenshotReview, maskScreenshotReview } from '@finnit/core/screenshots/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { FormSheetScreen } from '@/components/shell/form-sheet';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { CHECK_CLASS } from './components/check-class';
import { LineEditor } from './components/line-editor';
import { LineRow } from './components/line-row';
import { ScreenshotStatus } from './components/screenshot-status';
import { useScreenshotImport } from './components/use-screenshot-import';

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
  const router = useRouter();
  const [{ data }] = useQuery<NewEntryData>({ query: NEW_ENTRY_DATA_QUERY, requestPolicy: 'cache-and-network' });
  const accounts = React.useMemo(() => (data?.accounts.edges ?? []).map((e) => e.node), [data]);
  const categories = data?.categories ?? [];
  const [editing, setEditing] = React.useState<string | null>(null);
  const { shot, loadError, reading, busy, error, load, chooseAccount, changeLine, finish, save, discard } =
    useScreenshotImport(id);

  const { hidden } = useAmountsVisibility();
  const built = shot?.status === 'needs_review' ? buildScreenshotReview(shot, l) : null;
  // "Ocultar montos": the rows and the total as shown (the editor's fields keep the read values).
  const review = built && hidden ? maskScreenshotReview(built) : built;
  const close = { kind: 'close' as const, label: t('actions.close'), onPress: () => router.back() };

  if (!review || !shot) {
    return (
      <ScreenshotStatus
        shot={shot}
        loadError={loadError}
        reading={reading}
        onRetry={load}
        onClose={close.onPress}
        onFinish={() => void finish()}
      />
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
