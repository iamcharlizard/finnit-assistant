'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import type { ConfirmRequest } from '@/components/admin/confirm-dialog';
import {
  confirmStatement,
  deleteStatement,
  reprocessStatement,
  statementErrorMessage,
  updateLine,
  type LineChange,
  type ReprocessParser,
} from '@finnit/core/statements/api';
import type { ApiStatementDetail } from '@finnit/core/statements/types';
import { lineCounts } from '@finnit/core/statements/view';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * A statement's changes: a line's category, status or link, reading it
 * again, confirming and deleting it (these two after a confirmation).
 * `busy` is the line being saved or 'statement'.
 */
export function useStatementActions({
  statement,
  setStatement,
  onReprocessed,
}: {
  statement: ApiStatementDetail;
  setStatement: React.Dispatch<React.SetStateAction<ApiStatementDetail>>;
  /** Reading started again: polling restarts. */
  onReprocessed: () => void;
}) {
  const router = useRouter();
  const { t } = useLocalizer();
  const ts = useTranslations('statements');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);

  const fail = (error: unknown) => toast.error(statementErrorMessage(error, t));

  async function changeLine(id: string, change: LineChange) {
    setBusy(id);
    try {
      const updated = await updateLine(id, change, gql);
      setStatement((s) => ({
        ...s,
        lines: (s.lines ?? []).map((line) => (line.id === id ? updated : line)),
      }));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  }

  async function reprocess(parser: ReprocessParser) {
    setBusy('statement');
    try {
      setStatement(await reprocessStatement(statement.id, parser, gql));
      onReprocessed();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  }

  function askConfirm(pending: number, account: string) {
    setConfirm({
      title: ts('confirmTitle'),
      description: ts('confirmDescription', { count: pending, account }),
      confirmLabel: ts('confirm'),
      onConfirm: () => {
        setConfirm(null);
        setBusy('statement');
        confirmStatement(statement.id, gql)
          .then((confirmed) => {
            setStatement(confirmed);
            const counts = lineCounts(confirmed.lines ?? []);
            toast.success(
              ts('confirmed', {
                created: counts.created,
                matched: counts.matched,
              }),
            );
            router.refresh();
          })
          .catch(fail)
          .finally(() => setBusy(null));
      },
    });
  }

  function askDelete() {
    setConfirm({
      title: ts('deleteTitle'),
      description: ts('deleteDescription'),
      confirmLabel: ts('delete'),
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        setBusy('statement');
        deleteStatement(statement.id, gql)
          .then(() => {
            toast.success(ts('deleted'));
            router.replace('/statements');
            router.refresh();
          })
          .catch((error: unknown) => {
            fail(error);
            setBusy(null);
          });
      },
    });
  }

  return {
    busy,
    confirm,
    closeConfirm: () => setConfirm(null),
    changeLine,
    reprocess,
    askConfirm,
    askDelete,
  };
}
