import type { Localizer } from '../i18n/translator';

/**
 * Starter prompts on an empty chat (`advisor.suggestions.<id>`: `label` is
 * the chip, `prompt` what is sent). `prefill` ones fill the composer
 * instead of sending ("¿Puedo comprar algo de $…" needs the amount).
 */
export const ADVISOR_SUGGESTIONS = [
  { id: 'health', prefill: false },
  { id: 'spendingPlan', prefill: false },
  { id: 'savingsGoal', prefill: false },
  { id: 'debts', prefill: false },
  { id: 'afford', prefill: true },
  { id: 'recurring', prefill: false },
  { id: 'card', prefill: false },
  { id: 'month', prefill: false },
  { id: 'appHelp', prefill: false },
] as const;

export type AdvisorSuggestionId = (typeof ADVISOR_SUGGESTIONS)[number]['id'];

export interface AdvisorSuggestionView {
  id: AdvisorSuggestionId;
  label: string;
  /** The text to send, or to put in the composer when `prefill`. */
  text: string;
  prefill: boolean;
}

export function suggestionsView({ t }: Localizer): AdvisorSuggestionView[] {
  return ADVISOR_SUGGESTIONS.map(({ id, prefill }) => ({
    id,
    label: t(`advisor.suggestions.${id}.label`),
    text: t(`advisor.suggestions.${id}.prompt`),
    prefill,
  }));
}
