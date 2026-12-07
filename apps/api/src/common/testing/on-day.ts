/**
 * Runs `fn` as if today were `day` (Mexico City noon): only `Date` is faked,
 * so Prisma's timers keep working. For tests whose expectations depend on
 * today (suggestion detection, the 60-day occurrence horizon).
 */
export async function on<T>(day: string, fn: () => Promise<T>): Promise<T> {
  jest.useFakeTimers({
    now: new Date(`${day}T18:00:00.000Z`),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
  try {
    return await fn();
  } finally {
    jest.useRealTimers();
  }
}
