import { useTranslations } from 'use-intl';

import type { StoredLabel } from '@finnit/core/offline/labels';
import type { Conflict, OutboxOp } from '@finnit/core/offline/types';

/** A pending change's label in the app's language (older copies kept plain text). */
export function useOpLabel() {
  const t = useTranslations('offline');
  return (label: StoredLabel): string => {
    if (typeof label === 'string') return label;
    const key = `ops.${label.key}` as never;
    const text = t.has(key) ? t(key, (label.values ?? {}) as never) : t('ops.unknown');
    return label.later ? `${text} · ${t('ops.completesOnSync')}` : text;
  };
}

/** Why the server refused a change, in words (its own message otherwise). */
export function useRefusal() {
  const t = useTranslations('offline');
  return (op: OutboxOp): string => {
    if (op.status === 'blocked') return t('blocked');
    const key = `errors.${op.errorCode ?? ''}` as never;
    if (op.errorCode && t.has(key)) return t(key);
    return op.error ?? op.errorCode ?? '';
  };
}

/** A conflict's label: its change's, among the ones the device keeps. */
export function useConflictLabel() {
  const t = useTranslations('offline');
  const labelText = useOpLabel();
  return (ops: OutboxOp[], conflict: Conflict): string => {
    const op = ops.find((o) => o.opId === conflict.opId);
    return op ? labelText(op.label) : t('ops.unknown');
  };
}
