import * as React from 'react';

import type { LenderDialogPrefill, LenderTarget } from '@finnit/core/debts/lender-payment';
import { todayKey } from '@finnit/core/finance/dates';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { LenderPaymentSheet } from './lender-payment-sheet';
import type { LenderPaymentOrigin } from './use-lender-payment';

/** What "Pagar a …" opens with when a route sheet asks for it. */
export interface LenderPaymentRequest {
  target: LenderTarget;
  /** For the toast: the lender or the payment. */
  name: string;
  from?: LenderPaymentOrigin;
  /** An expense the new-entry form didn't save (its data, the payment ticked). */
  prefill?: LenderDialogPrefill;
  /** An expense already recorded that is the payment ("Ligar gasto"). */
  movementId?: string;
}

/** How long a route sheet takes to go away before another sheet can rise. */
const SHEET_DISMISS_MS = 450;

const listeners = new Set<(request: LenderPaymentRequest) => void>();

/**
 * Opens "Pagar a …" from a route sheet (the new-entry form) that closes
 * itself first: the form calls `router.back()` and then this; the sheet
 * rises from `LenderPaymentHost` once the form has gone (a modal can't
 * present while the form sheet is still dismissing).
 */
export function openLenderPaymentAfterClose(request: LenderPaymentRequest) {
  setTimeout(() => listeners.forEach((listener) => listener(request)), SHEET_DISMISS_MS);
}

/** Mounted once behind the session (`(app)/_layout`): shows the requested "Pagar a …". */
export function LenderPaymentHost() {
  const l = useLocalizer();
  const [request, setRequest] = React.useState<LenderPaymentRequest | null>(null);

  React.useEffect(() => {
    const listener = (next: LenderPaymentRequest) => setRequest(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (!request) return null;
  return (
    <LenderPaymentSheet
      // A new request starts a fresh sheet.
      key={`${request.prefill?.amount ?? ''}:${request.movementId ?? ''}:${request.from?.occurrenceId ?? ''}`}
      target={request.target}
      from={request.from}
      prefill={request.prefill}
      movementId={request.movementId}
      today={todayKey()}
      onClose={() => setRequest(null)}
      onSaved={() => {
        // The sheet already reloaded lists and the widget.
        toast.success(l.t('debts.toasts.paid', { name: request.name }));
        setRequest(null);
      }}
    />
  );
}
