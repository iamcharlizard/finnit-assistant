/** `/login?passwordChanged=1`: the password was just reset (shows a notice). */
export const PASSWORD_CHANGED_PARAM = 'passwordChanged';

export function passwordJustChanged(value: unknown): boolean {
  return (Array.isArray(value) ? value[0] : value) === '1';
}
