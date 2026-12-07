import * as React from 'react';

import { lenderPaymentErrorMessage, loadLenderReopenOptions, reopenLenderPayment } from '@finnit/core/debts/api';
import {
  lenderReopenView,
  pickReceiver,
  previewLenderReopen,
  reopenLenderPaymentInput,
  type ApiLenderReopenOptions,
} from '@finnit/core/debts/lender-payment';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

/**
 * "Reabrir pago" of a personal loan's payment (`itemId`: the scheduled
 * payment or the installment): what it frees, the lender's other open
 * items that can receive it (ticked ones, then a receiver; none = oldest
 * first), the preview with core's rules, and `reopenLenderPayment`
 * (offline too).
 */
export function useLenderReopen({ itemId, onSaved }: { itemId: string; onSaved: () => void }) {
  const l = useLocalizer();
  const gql = useGql();
  const [data, setData] = React.useState<ApiLenderReopenOptions | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [receiverId, setReceiverId] = React.useState<string | null>(null);
  const [receiverMissing, setReceiverMissing] = React.useState(0);
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    loadLenderReopenOptions(itemId, gql)
      .then((options) => live && setData(options))
      .catch((error: unknown) => live && setLoadError(lenderPaymentErrorMessage(error, l.t)));
    return () => {
      live = false;
    };
  }, [itemId, gql, l]);

  const view = React.useMemo(() => (data ? lenderReopenView(data, l) : null), [data, l]);
  const preview = view ? previewLenderReopen(view, { picked, receiverId }, l) : null;
  /** Who can take what the ticked ones leave. */
  const receiverIds = view ? view.receivers.items.filter((item) => !picked.includes(item.id) && item.due > 0).map((item) => item.id) : [];

  function toggle(id: string, on: boolean) {
    const ids = on ? [...picked, id] : picked.filter((other) => other !== id);
    setPicked(ids);
    if (id === receiverId || ids.length === 0) setReceiverId(null);
    setSubmitError(null);
  }

  function chooseReceiver(id: string) {
    // The last receiver couldn't take it all: it stays ticked, this one takes the rest.
    if (preview?.error === 'receiverOverflow' && receiverId && receiverId !== id) {
      setPicked(pickReceiver(picked, receiverId).picked);
    }
    setReceiverId(id);
    setReceiverMissing(0);
    setSubmitError(null);
  }

  async function save() {
    if (!view || !preview) return;
    if (!preview.canSave) {
      if (preview.needsReceiver) setReceiverMissing((n) => n + 1);
      else if (preview.error) setSubmitError(l.t(`debts.lenderPayment.errors.${preview.error}`));
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      await reopenLenderPayment(
        reopenLenderPaymentInput(itemId, view.nothingToMove ? { picked: [] } : { picked, receiverId }),
        gql,
      );
      // Both payments (and the widget's) changed.
      emitTransactionsChanged();
      requestWidgetSync();
      onSaved();
    } catch (error) {
      setSubmitError(lenderPaymentErrorMessage(error, l.t));
      setSaving(false);
    }
  }

  return {
    view,
    loadError,
    preview,
    picked,
    receiverId,
    receiverIds,
    receiverMissing,
    saving,
    submitError,
    toggle,
    chooseReceiver,
    save,
  };
}
