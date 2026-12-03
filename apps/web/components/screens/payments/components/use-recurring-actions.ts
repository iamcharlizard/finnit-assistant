'use client';

import * as React from 'react';

import { toast } from '@finnit/ui/components/ui/toaster';

import type { ConfirmRequest } from '@/components/admin/confirm-dialog';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import {
  deleteRecurring,
  recurringErrorMessage,
  setRecurringActive,
} from '@finnit/core/recurring/api';
import type { ExpenseItem } from '@finnit/core/recurring/view';

/** "Recurrentes": pause/resume and delete (after confirming) an expense. */
export function useRecurringActions(refresh: () => void) {
  const { t } = useLocalizer();
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  const fail = (error: unknown) => toast.error(recurringErrorMessage(error, t));

  async function toggleActive(item: ExpenseItem) {
    setBusyKey(item.id);
    try {
      await setRecurringActive(item.id, !item.active, gql);
      toast.success(
        t(
          item.active ? 'recurring.toasts.paused' : 'recurring.toasts.resumed',
          { name: item.name },
        ),
      );
      refresh();
    } catch (error) {
      fail(error);
    } finally {
      setBusyKey(null);
    }
  }

  function askDelete(item: ExpenseItem) {
    setConfirm({
      title: t('recurring.delete.title', { name: item.name }),
      description: t('recurring.delete.description'),
      confirmLabel: t('recurring.delete.confirm'),
      destructive: true,
      onConfirm: async () => {
        setConfirm(null);
        setBusyKey(item.id);
        try {
          await deleteRecurring(item.id, gql);
          toast.success(t('recurring.toasts.deleted', { name: item.name }));
          refresh();
        } catch (error) {
          fail(error);
        } finally {
          setBusyKey(null);
        }
      },
    });
  }

  return {
    busyKey,
    confirm,
    closeConfirm: () => setConfirm(null),
    toggleActive,
    askDelete,
  };
}
