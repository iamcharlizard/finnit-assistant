/** A minimum app version an admin types: 1 to 3 dot-separated numbers ("2", "2.4", "2.4.1"). */
export const MIN_APP_VERSION = /^\d{1,5}(\.\d{1,5}){0,2}$/;

/**
 * The numeric parts of a version ("2.4.1" → [2, 4, 1]; "2.4.1-beta.3" and
 * "2.4.1 (77)" → [2, 4, 1]); null when it doesn't start with a number.
 */
function partsOf(version: string): number[] | null {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(version.trim());
  if (!match) return null;
  return [match[1], match[2] ?? '0', match[3] ?? '0'].map(Number);
}

/** Whether `version` is `min` or newer; an unreadable version is not. */
export function isAtLeastVersion(version: string, min: string): boolean {
  const have = partsOf(version);
  const need = partsOf(min);
  if (!have || !need) return false;
  for (let i = 0; i < 3; i += 1) {
    if (have[i] !== need[i]) return have[i] > need[i];
  }
  return true;
}
