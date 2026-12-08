'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { CircleAlert } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';

import type {
  EntryAccount,
  EntryCategory,
} from '@finnit/core/new-entry/graphql';
import { accountOptions } from '@finnit/core/new-entry/options';
import { todayKey } from '@finnit/core/finance/dates';
import { usePayable } from '@/components/new-entry/new-entry-flow/use-payable';
import { useLocalizer } from '@/lib/i18n/client';
import type {
  ScreenshotImport,
  ScreenshotLineChange,
} from '@finnit/core/screenshots/graphql';
import { linePayableOptions } from '@finnit/core/screenshots/payments';
import { buildScreenshotReview } from '@finnit/core/screenshots/view';
import { CHECK_CLASS } from './check-class';
import { ScreenshotLineEditor } from './screenshot-line-editor';
import { ScreenshotLineRow } from './screenshot-line-row';

/**
 * The movements read from a screenshot: the account they belong to, each
 * line with what to check, the ones already registered (left out unless the
 * user says otherwise), and saving them all at once.
 */
export function ScreenshotReview({
  shot,
  accounts,
  categories,
  busy,
  error,
  onAccount,
  onLine,
  onSave,
  onDiscard,
}: {
  shot: ScreenshotImport;
  accounts: EntryAccount[];
  categories: EntryCategory[];
  /** Something is being saved: the controls wait. */
  busy: boolean;
  error: string | null;
  onAccount: (accountId: string) => void;
  /** Resolves when saved (true) or failed (false). */
  onLine: (lineId: string, change: ScreenshotLineChange) => Promise<boolean>;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const t = useTranslations('screenshots.review');
  const tf = useTranslations('newEntry.fields');
  const l = useLocalizer();
  const review = buildScreenshotReview(shot, l);
  const [editing, setEditing] = React.useState<string | null>(null);
  const accountItems = React.useMemo(
    () => accountOptions(accounts),
    [accounts],
  );
  const lineById = new Map(shot.lines.map((line) => [line.id, line]));
  // "Es el pago de…": the payments the movements can pay, reaching the oldest one.
  const payable = usePayable(
    shot.lines.map((line) => line.date.slice(0, 10)).sort()[0],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Combobox
          label={t('account')}
          options={accountItems}
          value={shot.account?.id}
          onChange={(accountId) => accountId && onAccount(accountId)}
          placeholder={t('accountPlaceholder')}
          searchPlaceholder={tf('accountSearch')}
          emptyText={tf('accountEmpty')}
          disabled={busy}
          className={shot.account ? undefined : CHECK_CLASS}
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {shot.account
            ? shot.accountHint
              ? t('detected', { hint: shot.accountHint })
              : null
            : shot.accountHint
              ? t('noAccount', { hint: shot.accountHint })
              : t('noHint')}
        </p>
      </div>

      <p className="px-1 text-sm text-on-surface-variant">
        {t('read', { count: shot.movementsRead })}
        {review.toCheck > 0
          ? ` · ${t('toCheck', { count: review.toCheck })}`
          : null}
      </p>
      {review.toCheck > 0 ? (
        <p className="-mt-1 px-1 text-xs text-on-surface-variant">
          {t('checkHint')}
        </p>
      ) : null}

      {shot.account ? (
        <ul className="flex flex-col gap-2">
          {review.rows.map((row) => {
            const line = lineById.get(row.id)!;
            return (
              <li key={row.id}>
                {editing === row.id ? (
                  <ScreenshotLineEditor
                    line={line}
                    row={row}
                    currency={shot.account?.currency ?? 'MXN'}
                    categories={categories}
                    payOptions={linePayableOptions(
                      shot,
                      line,
                      payable ?? [],
                      todayKey(),
                      l,
                    )}
                    busy={busy}
                    onCancel={() => setEditing(null)}
                    onSave={async (change) => {
                      if (await onLine(line.id, change)) setEditing(null);
                    }}
                  />
                ) : (
                  <ScreenshotLineRow
                    row={row}
                    busy={busy}
                    onToggle={(include) => void onLine(line.id, { include })}
                    onEdit={() => setEditing(row.id)}
                    onUndoPayment={() => void onLine(line.id, { pays: null })}
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="text-[13px] text-expense">
          {error}
        </p>
      ) : null}
      {review.blocked ? (
        <p className="flex items-start gap-2 text-sm text-on-surface-variant">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t('blocked')}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        {shot.account && review.toSave > 0 ? (
          <p className="px-1 text-sm font-semibold text-on-background tabular-nums">
            {t('total', { amount: review.total })}
          </p>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          disabled={
            busy ||
            !shot.account ||
            review.blocked ||
            editing !== null ||
            review.toSave === 0
          }
          onClick={onSave}
        >
          {t('save', { count: review.toSave })}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={onDiscard}
        >
          {t('discard')}
        </Button>
      </div>
    </div>
  );
}
