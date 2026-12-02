'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { cn } from '@finnit/ui/lib/utils';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { todayKey } from '@finnit/core/finance/dates';
import {
  buildRecurringDetail,
  RECURRING_DETAIL_QUERY,
  recurringDetailVariables,
  type RecurringDetailResult,
  type RecurringDetailView,
} from '@finnit/core/recurring/detail';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; view: RecurringDetailView };

/**
 * A recurring expense's detail: its data, what it charged each month over
 * the last year (grey: only expected, paid without an expense) and its next
 * payments. Loads in the browser; mounted while open.
 */
export function RecurringDetailDialog({
  expenseId,
  name,
  onClose,
}: {
  expenseId: string;
  name: string;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const l = useLocalizer();
  const { t } = l;
  const td = useTranslations('payments.detail');
  const [state, setState] = React.useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let live = true;
    const today = todayKey();
    gql<RecurringDetailResult>(
      RECURRING_DETAIL_QUERY,
      recurringDetailVariables(expenseId, today),
    )
      .then(
        (data) =>
          live &&
          setState({
            status: 'ready',
            view: buildRecurringDetail(data, today, l),
          }),
      )
      .catch(() => live && setState({ status: 'error' }));
    return () => {
      live = false;
    };
  }, [expenseId, l, attempt]);

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>{td('title')}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {state.status === 'loading' ? (
            <p className="py-8 text-center text-sm text-on-surface-variant">
              {t('common.loading')}
            </p>
          ) : state.status === 'error' ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <p role="alert" className="text-sm text-expense">
                {t('errors.loadFailedTitle')}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setState({ status: 'loading' });
                  setAttempt((n) => n + 1);
                }}
              >
                {t('common.retry')}
              </Button>
            </div>
          ) : (
            <DetailBody view={state.view} />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function DetailBody({ view }: { view: RecurringDetailView }) {
  const t = useTranslations();
  const td = useTranslations('payments.detail');
  const { item } = view;
  const none = td('none');
  const facts: [string, string][] = [
    [td('facts.amount'), item.amountLabel],
    [td('facts.frequency'), item.frequencyLabel],
    [td('facts.account'), item.accountLabel ?? none],
    [td('facts.category'), item.categoryLabel ?? none],
    [td('facts.next'), item.nextDueLabel ?? none],
    [
      td('facts.tracking'),
      t(`recurring.trackingModes.${item.trackingMode}.label`),
    ],
  ];
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-xs text-on-surface-variant">{label}</dt>
            <dd className="font-medium text-on-background">{value}</dd>
          </div>
        ))}
      </dl>
      {view.originalLabel ? (
        <p className="rounded-input bg-muted/60 px-3 py-2 text-sm">
          {view.originalLabel}
        </p>
      ) : null}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-on-background">
          {td('monthsTitle')}
        </h3>
        <div
          role="list"
          className="flex h-36 items-end gap-1"
          aria-label={td('monthsTitle')}
        >
          {view.months.map((month) => (
            <div
              key={month.key}
              role="listitem"
              aria-label={`${month.label}: ${month.amountLabel}`}
              title={`${month.label}: ${month.amountLabel}`}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            >
              <div
                className={cn(
                  'w-full rounded-t-sm',
                  month.amount === 0 && 'bg-outline',
                  month.amount > 0 &&
                    !month.charged &&
                    'bg-on-surface-variant/40',
                )}
                style={{
                  height: `${Math.max(month.share * 100, month.amount > 0 ? 4 : 2)}%`,
                  ...(month.amount > 0 && month.charged
                    ? { backgroundColor: 'var(--chart-1)' }
                    : {}),
                }}
              />
              <span className="text-[10px] text-on-surface-variant">
                {month.label}
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-on-surface-variant">{td('monthsHint')}</p>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-on-surface-variant">
              {td('yearTotal')}
            </dt>
            <dd className="font-semibold tabular-nums">
              {view.yearTotalLabel}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-on-surface-variant">{td('average')}</dt>
            <dd className="font-semibold tabular-nums">
              {view.averageLabel ?? none}
            </dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-on-background">
          {td('upcoming')}
        </h3>
        {view.upcoming.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{td('noUpcoming')}</p>
        ) : (
          <ul className="divide-y divide-outline rounded-card border border-outline">
            {view.upcoming.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between px-3 py-2 text-sm"
              >
                <span>{p.dateLabel}</span>
                <span className="font-semibold tabular-nums">
                  {p.amountLabel}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
