'use client';

import * as React from 'react';

import {
  debtErrorMessage,
  lenderPaymentErrorMessage,
  loadLenderReopenOptions,
  reopenLenderPayment,
} from '@finnit/core/debts/api';
import {
  lenderReopenView,
  pickReceiver,
  previewLenderReopen,
  reopenLenderPaymentInput,
  type ApiLenderReopenOptions,
} from '@finnit/core/debts/lender-payment';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * "Reabrir pago" of a personal loan: loads what reopening `itemId` frees
 * and the person's other open items, keeps the ticked ones and the
 * receiver of what is left, and previews where the money goes
 * (`previewLenderReopen`), exactly as `reopenLenderPayment` will put it.
 */
export function useLenderReopen(itemId: string) {
  const l = useLocalizer();
  const [data, setData] = React.useState<ApiLenderReopenOptions | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [receiverId, setReceiverId] = React.useState<string | null>(null);
  const [receiverAsk, setReceiverAsk] = React.useState(0);
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    loadLenderReopenOptions(itemId, gql)
      .then((options) => live && setData(options))
      .catch((error) => live && setLoadError(debtErrorMessage(error, l.t)));
    return () => {
      live = false;
    };
  }, [itemId, l]);

  const view = React.useMemo(
    () => (data ? lenderReopenView(data, l) : null),
    [data, l],
  );
  const previewOf = (ids: string[], receiver: string | null) =>
    view
      ? previewLenderReopen(view, { picked: ids, receiverId: receiver }, l)
      : null;
  const preview = previewOf(picked, receiverId);
  // Who can take what is left: the open items not ticked.
  const receiverIds = React.useMemo(
    () =>
      view
        ? view.receivers.items
            .filter((item) => item.due > 0 && !picked.includes(item.id))
            .map((item) => item.id)
        : [],
    [view, picked],
  );

  function toggle(id: string, on: boolean) {
    const next = on ? [...picked, id] : picked.filter((other) => other !== id);
    setPicked(next);
    if (receiverId && next.includes(receiverId)) setReceiverId(null);
    setSubmitError(null);
  }

  /** As in "Pagar a …": a receiver that can't take it all stays ticked. */
  function chooseReceiver(id: string) {
    let ids = picked;
    if (receiverId && preview?.error === 'receiverOverflow')
      ids = pickReceiver(ids, receiverId).picked;
    if (previewOf(ids, id)?.error === 'receiverOverflow') {
      setPicked(pickReceiver(ids, id).picked);
      setReceiverId(null);
    } else {
      setPicked(ids);
      setReceiverId(id);
    }
    setSubmitError(null);
  }

  async function save(onSaved: () => void) {
    if (!view || !preview) return;
    if (preview.needsReceiver) {
      setReceiverAsk((n) => n + 1);
      return;
    }
    if (!preview.canSave) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await reopenLenderPayment(
        reopenLenderPaymentInput(itemId, { picked, receiverId }),
        gql,
      );
      onSaved();
    } catch (error) {
      setSubmitError(lenderPaymentErrorMessage(error, l.t));
      setSaving(false);
    }
  }

  return {
    view,
    loadError,
    picked,
    toggle,
    receiverId,
    receiverIds,
    chooseReceiver,
    receiverAsk,
    preview,
    saving,
    submitError,
    save,
  };
}

export type LenderReopenState = ReturnType<typeof useLenderReopen>;
