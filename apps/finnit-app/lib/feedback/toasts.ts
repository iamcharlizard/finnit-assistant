import { requestErrorMessage } from '@finnit/core/graphql/request';
import type { Translate } from '@finnit/core/i18n/translator';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { offlineSync } from '@/lib/offline/sync-service';

/**
 * The app's toast conventions (on top of ui-native's `toast`):
 * - an error says WHAT failed as its title and WHY as its description;
 * - a saved change made without a connection says it uploads later;
 * - "Deshacer" only where the reverse operation leaves everything exactly
 *   as it was (`toastUndoable`); never on deletes, merges or dismissals.
 */

/**
 * "No se pudo X" + the cause. `describe` turns the error into text (an
 * area's helper such as `transactionErrorMessage`); by default
 * `requestErrorMessage` (network, session, the API's message).
 */
export function toastError(
  title: string,
  error: unknown,
  t: Translate,
  describe: (error: unknown, t: Translate) => string = requestErrorMessage,
): string {
  return toast.error(title, { description: describe(error, t) });
}

/**
 * A saved change. Offline (the write stays on the phone until the next
 * sync) the description says so; a description passed in comes first.
 */
export function toastSaved(title: string, t: Translate, options: { description?: string } = {}): string {
  const offline = offlineSync.getStatus().online === false;
  const description = [options.description, offline ? t('offline.savedOnDevice') : null].filter(Boolean).join(' ');
  return toast.success(title, description ? { description } : undefined);
}

/**
 * A success toast with "Deshacer". Use it ONLY when `undo` puts everything
 * back exactly as it was (pause ↔ resume, archive ↔ unarchive, a payment
 * marked paid without a movement ↔ reopen). `after` runs once the undo
 * succeeded (reload lists, the widget).
 */
export function toastUndoable(
  title: string,
  undo: () => Promise<unknown>,
  t: Translate,
  options: { description?: string; after?: () => void } = {},
): string {
  const offline = offlineSync.getStatus().online === false;
  const description = [options.description, offline ? t('offline.savedOnDevice') : null].filter(Boolean).join(' ');
  return toast.success(title, {
    ...(description ? { description } : {}),
    duration: 6000,
    actions: [
      {
        label: t('common.undo'),
        onPress: () => {
          undo().then(
            () => {
              options.after?.();
              toast.success(t('common.undone'));
            },
            (error: unknown) => toastError(t('common.undoFailed'), error, t),
          );
        },
      },
    ],
  });
}
