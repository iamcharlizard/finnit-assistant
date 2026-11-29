/** Headers the app sends with uploads from its offline queue. */
type WithHeaders = { headers: Record<string, string | string[] | undefined> };

/** The upload comes from the app's offline queue (nobody waits on screen). */
export function isQueued(req: WithHeaders): boolean {
  return req.headers['x-finnit-queued'] === '1';
}

/** The device's id for what it uploads (a retry sends the same one), if it's a UUID. */
export function idempotencyKey(req: WithHeaders): string | undefined {
  const value = req.headers['idempotency-key'];
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
    ? value
    : undefined;
}
