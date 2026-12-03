/**
 * A form's errors once some fields changed: the changed fields' errors go
 * away (the user is fixing them), the rest stay. `also` drops more keys
 * that depend on the changed ones.
 */
export function clearFieldErrors<E extends object>(
  errors: E,
  patch: object,
  also: readonly (keyof E)[] = [],
): E {
  const next = { ...errors };
  for (const key of Object.keys(patch)) delete next[key as keyof E];
  for (const key of also) delete next[key];
  return next;
}
