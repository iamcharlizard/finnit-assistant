import type { Localizer } from '../i18n/translator';
import type { AdvisorStatus } from './request';

/**
 * The consent screen shown before the first message (`advisor.consent.*`):
 * what is sent to the AI provider and what never is, that Finnit computes
 * the numbers and the AI only explains them, and the educational
 * disclaimer. "Aceptar" runs `acceptAdvisorConsent`.
 */

export const CONSENT_SENDS = [
  'amounts',
  'names',
  'debts',
  'questions',
] as const;
export const CONSENT_NEVER_SENDS = [
  'contacts',
  'accounts',
  'notes',
  'private',
] as const;
export const CONSENT_POINTS = [
  'computed',
  'provider',
  'history',
  'delete',
] as const;

export interface ConsentView {
  title: string;
  intro: string;
  sendsTitle: string;
  sends: string[];
  neverTitle: string;
  neverSends: string[];
  points: string[];
  disclaimer: string;
  accept: string;
  decline: string;
}

export function consentView({ t }: Localizer): ConsentView {
  return {
    title: t('advisor.consent.title'),
    intro: t('advisor.consent.intro'),
    sendsTitle: t('advisor.consent.sendsTitle'),
    sends: CONSENT_SENDS.map((k) => t(`advisor.consent.sends.${k}`)),
    neverTitle: t('advisor.consent.neverTitle'),
    neverSends: CONSENT_NEVER_SENDS.map((k) => t(`advisor.consent.never.${k}`)),
    points: CONSENT_POINTS.map((k) => t(`advisor.consent.points.${k}`)),
    disclaimer: t('advisor.disclaimer'),
    accept: t('advisor.consent.accept'),
    decline: t('advisor.consent.decline'),
  };
}

/** What the advisor screen shows instead of (or before) the chat. */
export type AdvisorGate = 'disabled' | 'consent' | 'ai_unavailable' | 'ready';

export function advisorGate(
  status: AdvisorStatus | null | undefined,
): AdvisorGate {
  if (!status?.enabled) return 'disabled';
  if (!status.consented) return 'consent';
  if (!status.aiAvailable) return 'ai_unavailable';
  return 'ready';
}

/** The consent screen must show before the first message. */
export function needsConsent(
  status: AdvisorStatus | null | undefined,
): boolean {
  return advisorGate(status) === 'consent';
}
