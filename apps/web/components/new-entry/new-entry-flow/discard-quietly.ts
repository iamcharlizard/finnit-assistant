import {
  DISCARD_RECEIPT_MUTATION,
  RECEIPT_STATUS_QUERY,
  type ReceiptStatus,
} from '@finnit/core/receipts/graphql';
import { gql } from '@/lib/graphql/client';
import { discardWhenSettled } from '@/lib/receipts/discard';

/**
 * Fire and forget: an import nobody will review (failed, cancelled). Waits
 * for the read to end if needed; on failure it only shows up again as
 * pending.
 */
export function discardQuietly(receiptId: string) {
  void discardWhenSettled(receiptId, {
    fetchStatus: async (id) =>
      (
        await gql<{ receiptImport: { status: ReceiptStatus } }>(
          RECEIPT_STATUS_QUERY,
          { id },
        )
      ).receiptImport.status,
    discard: (id) => gql(DISCARD_RECEIPT_MUTATION, { id }),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
}
