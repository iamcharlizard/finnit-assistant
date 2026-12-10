import * as React from 'react';
import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  deleteRecurring,
  dismissSuggestion,
  recurringErrorMessage,
  saveRecurring,
  setRecurringActive,
} from '@finnit/core/recurring/api';
import { formOfSuggestion } from '@finnit/core/recurring/form';
import type { ApiRecurringSuggestion } from '@finnit/core/recurring/types';
import type { ExpenseItem } from '@finnit/core/recurring/view';

import { toastError, toastSaved, toastUndoable } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * Recurrentes and Sugeridos' actions: pause/resume and delete a recurring
 * expense, add or dismiss a suggestion. `changed` runs after a change that
 * moves the upcoming payments.
 */
export function useRecurringActions(changed: () => void) {
  const t = useTranslations();
  const tp = useTranslations('payments');
  const l = useLocalizer();
  const gql = useGql();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  // Suggestions taken off the list (added or dismissed) until the next load.
  const [gone, setGone] = React.useState<ReadonlySet<string>>(new Set());

  async function toggleActive(item: ExpenseItem) {
    setBusyKey(item.id);
    try {
      await setRecurringActive(item.id, !item.active, gql);
      // Exact reversal: the same switch back to what it was.
      toastUndoable(
        t(item.active ? 'recurring.toasts.paused' : 'recurring.toasts.resumed', { name: item.name }),
        () => setRecurringActive(item.id, item.active, gql),
        l.t,
        { after: changed },
      );
      changed();
    } catch (e) {
      toastError(t(item.active ? 'recurring.toasts.pauseFailed' : 'recurring.toasts.resumeFailed'), e, l.t, recurringErrorMessage);
    } finally {
      setBusyKey(null);
    }
  }

  function confirmDelete(item: ExpenseItem) {
    Alert.alert(tp('delete.title', { name: item.name }), tp('delete.description'), [
      { text: tp('delete.cancel'), style: 'cancel' },
      {
        text: tp('delete.confirm'),
        style: 'destructive',
        onPress: async () => {
          setBusyKey(item.id);
          try {
            await deleteRecurring(item.id, gql);
            toastSaved(t('recurring.toasts.deleted', { name: item.name }), l.t);
            changed();
          } catch (e) {
            toastError(t('recurring.toasts.deleteFailed'), e, l.t, recurringErrorMessage);
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  }

  async function addSuggestion(suggestion: ApiRecurringSuggestion) {
    setBusyKey(suggestion.fingerprint);
    try {
      const suggested = formOfSuggestion(suggestion);
      await saveRecurring(suggested, { mode: 'suggestion', fingerprint: suggestion.fingerprint, initial: suggested }, gql);
      setGone((current) => new Set(current).add(suggestion.fingerprint));
      toastSaved(t('recurring.toasts.accepted', { name: suggestion.suggestedName }), l.t);
      changed();
    } catch (e) {
      toastError(t('recurring.toasts.acceptFailed'), e, l.t);
    } finally {
      setBusyKey(null);
    }
  }

  async function dismiss(suggestion: ApiRecurringSuggestion) {
    setGone((current) => new Set(current).add(suggestion.fingerprint));
    try {
      await dismissSuggestion(suggestion.fingerprint, gql);
      toastSaved(t('recurring.toasts.dismissed', { name: suggestion.suggestedName }), l.t);
    } catch (e) {
      setGone((current) => {
        const next = new Set(current);
        next.delete(suggestion.fingerprint);
        return next;
      });
      toastError(t('recurring.toasts.dismissFailed'), e, l.t);
    }
  }

  return {
    busyKey,
    gone,
    resetGone: () => setGone(new Set()),
    toggleActive,
    confirmDelete,
    addSuggestion,
    dismiss,
  };
}

export type RecurringActions = ReturnType<typeof useRecurringActions>;
