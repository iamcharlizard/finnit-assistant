/** The offline-sync columns every synced row has (database triggers keep them). */
export const syncFields = {
  updatedAt: new Date(0),
  version: 1,
  syncTxid: BigInt(0),
  clientUpdatedAt: null,
};
