'use client';

import { AlertTriangle, Info } from 'lucide-react';

import { cn } from '@finnit/ui/lib/utils';

import type { LenderPaymentState } from '../use-lender-payment';
import { LenderReceiverField } from './lender-receiver-field';

/** The receiver picker's trigger: focused when saving needs one. */
const RECEIVER_FIELD_ID = 'lender-payment-receiver';

/**
 * Under the list: "Cubre $X", what happens with the difference (abono,
 * shortfall, more than owed) and, when money is left over, "¿A qué pago lo
 * aplicamos?" with the payments that can receive it.
 */
export function LenderPaymentSummary({ state }: { state: LenderPaymentState }) {
  const { view, preview, receiverId } = state;
  if (!view || !preview) return null;
  const warning = preview.error !== null && preview.error !== 'amountRequired';
  const asksReceiver = preview.needsReceiver || receiverId !== null;

  return (
    <div className="flex flex-col gap-2">
      {preview.mode === 'items' ? (
        <p className="px-1 text-xs text-on-surface-variant tabular-nums">
          {preview.coversLabel}
        </p>
      ) : null}
      <LenderNote note={preview.note} warning={warning} />
      {asksReceiver ? (
        <LenderReceiverField
          id={RECEIVER_FIELD_ID}
          view={view}
          receiverIds={preview.receiverIds}
          receiverId={receiverId}
          onChoose={state.chooseReceiver}
          ask={state.receiverAsk}
        />
      ) : null}
    </div>
  );
}

/** What the preview says about the split, with an info or warning icon. */
export function LenderNote({
  note,
  warning,
}: {
  note: string | null;
  warning: boolean;
}) {
  if (!note) return null;
  return (
    <p
      aria-live="polite"
      className={cn(
        'flex items-start gap-2 rounded-input p-3 text-xs',
        warning
          ? 'bg-highlight/10 text-on-background'
          : 'bg-track/60 text-on-background',
      )}
    >
      {warning ? (
        <AlertTriangle aria-hidden className="size-4 shrink-0" />
      ) : (
        <Info aria-hidden className="size-4 shrink-0" />
      )}
      {note}
    </p>
  );
}
