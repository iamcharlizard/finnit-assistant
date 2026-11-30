'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { conflictRows } from '@finnit/core/sync/conflict-diff';
import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';

/** What happened: an edit or a delete met a newer version, or the row is gone. */
export interface ConflictQuestion {
  /** What the user tried to save (the mutation's input); null for a delete. */
  mine: Record<string, unknown> | null;
  /** The row as it is now (syncRow), null when deleted elsewhere. */
  current: Record<string, unknown> | null;
}

export type ConflictChoice = 'mine' | 'theirs';

type Ask = (question: ConflictQuestion) => Promise<ConflictChoice>;

const ConflictContext = React.createContext<Ask | null>(null);

/** Asks what to do when a save meets a newer version (the dialog lives in the app shell). */
export function useConflictAsk(): Ask {
  const ask = React.useContext(ConflictContext);
  if (!ask) throw new Error('useConflictAsk needs ConflictProvider');
  return ask;
}

export function ConflictProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = React.useState<{
    question: ConflictQuestion;
    resolve: (choice: ConflictChoice) => void;
  } | null>(null);
  const ask = React.useCallback<Ask>(
    (question) => new Promise((resolve) => setPending({ question, resolve })),
    [],
  );
  const answer = (choice: ConflictChoice) => {
    pending?.resolve(choice);
    setPending(null);
  };
  return (
    <ConflictContext.Provider value={ask}>
      {children}
      {pending ? (
        <ConflictDialog question={pending.question} onAnswer={answer} />
      ) : null}
    </ConflictContext.Provider>
  );
}

function ConflictDialog({
  question,
  onAnswer,
}: {
  question: ConflictQuestion;
  onAnswer: (choice: ConflictChoice) => void;
}) {
  const t = useTranslations('offline');
  const { mine, current } = question;
  const gone = current === null;
  const deleting = mine === null;
  const rows = mine ? conflictRows(mine, current) : [];
  const label = (field: string) =>
    t.has(`fields.${field}` as never) ? t(`fields.${field}` as never) : field;
  const show = (field: string, value: unknown): string => {
    if (value === null || value === undefined || value === '')
      return t('noValue');
    // Ids (account, category…) say nothing to the user: only that it changed.
    if (field.endsWith('Id')) return t('webConflict.other');
    if (typeof value === 'boolean') return value ? t('yes') : t('no');
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value))
      return value.slice(0, 10);
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onAnswer('theirs')}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {gone
              ? t('webConflict.goneTitle')
              : deleting
                ? t('webConflict.editedTitle')
                : t('webConflict.title')}
          </DialogTitle>
          <DialogDescription>
            {gone
              ? t('webConflict.goneHint')
              : deleting
                ? t('webConflict.editedHint')
                : t('webConflict.hint')}
          </DialogDescription>
        </DialogHeader>
        {!gone && rows.length > 0 ? (
          <DialogBody>
            <div className="grid grid-cols-[auto_1fr_1fr] gap-x-4 gap-y-2 text-sm">
              <span />
              <span className="text-xs font-medium uppercase text-on-surface-variant">
                {t('webConflict.mine')}
              </span>
              <span className="text-xs font-medium uppercase text-on-surface-variant">
                {t('webConflict.current')}
              </span>
              {rows.map((row) => (
                <React.Fragment key={row.field}>
                  <span className="text-on-surface-variant">
                    {label(row.field)}
                  </span>
                  <span className="break-words">
                    {show(row.field, row.mine)}
                  </span>
                  <span className="break-words font-medium">
                    {show(row.field, row.current)}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </DialogBody>
        ) : null}
        <DialogFooter>
          {gone ? (
            <Button onClick={() => onAnswer('theirs')}>
              {t('webConflict.close')}
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onAnswer('theirs')}>
                {deleting ? t('webConflict.keep') : t('webConflict.useCurrent')}
              </Button>
              <Button
                variant={deleting ? 'destructive' : 'primary'}
                onClick={() => onAnswer('mine')}
              >
                {deleting
                  ? t('webConflict.deleteAnyway')
                  : t('webConflict.keepMine')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
