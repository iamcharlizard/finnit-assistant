/** A figure's meaning, as the advisor's blocks mark it. */
export type Tone = 'positive' | 'negative' | 'warning' | 'neutral';

/** Text color class per tone (income green, expense red, highlight amber). */
export const TONE_TEXT: Record<Tone, string> = {
  positive: 'text-income',
  negative: 'text-expense',
  warning: 'text-highlight',
  neutral: 'text-on-background',
};
