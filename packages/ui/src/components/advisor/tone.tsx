/** How a figure reads: good, bad, careful or plain. */
export type Tone = 'positive' | 'negative' | 'warning' | 'neutral';

/** Text color per tone (the app's income/expense tokens; amber for warnings). */
export const TONE_TEXT: Record<Tone, string> = {
  positive: 'text-income',
  negative: 'text-expense',
  warning: 'text-amber-700 dark:text-amber-300',
  neutral: 'text-on-background',
};

/** A soft background + text color per tone (badges, verdicts). */
export const TONE_SOFT: Record<Tone, string> = {
  positive: 'bg-income/10 text-income',
  negative: 'bg-expense/10 text-expense',
  warning:
    'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  neutral: 'bg-track text-on-surface-variant',
};
