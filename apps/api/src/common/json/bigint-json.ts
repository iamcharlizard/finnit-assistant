/**
 * Synced rows carry "syncTxid" (a Postgres BigInt). Anything that turns a
 * whole row into JSON (logs, stored results) writes it as a string instead
 * of throwing. Imported once by the app's entry and by the test setup, so
 * both behave the same.
 */
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function (
  this: bigint,
) {
  return this.toString();
};

export {};
