/**
 * "Configura tu cuenta" on Inicio: one step per guide, ticked from the
 * user's data (signals the offline copy can answer) and their progress on
 * the server (guides seen or skipped, the checklist hidden).
 *
 * Rules:
 * - accounts: an open account besides "Efectivo", and every card has its
 *   cut-off and payment days.
 * - movements: at least one expense, income or transfer.
 * - recurring: at least one, or skipped ("Lo haré después").
 * - debts: at least one, or skipped ("No tengo deudas").
 * - categories: the guide seen, or an own category or automatic name.
 * - settings / advisor: the guide seen (the advisor's only with its flag).
 *
 * Users who already set things up (2+ steps done by their data) see it
 * collapsed.
 */
import type { Translate } from '../i18n/translator';
import {
  availableGuides,
  isGuideKey,
  type GuideContext,
  type GuideKey,
  type MessageKey,
} from './guides';

/** What the user's data says, from `ONBOARDING_SIGNALS_QUERY` (`signalsOf`). */
export interface OnboardingSignals {
  /** Open accounts other than the default cash one ("Efectivo"). */
  accounts: number;
  /** Open credit cards without cut-off and payment days. */
  cardsWithoutTerms: number;
  hasCreditCard: boolean;
  debts: number;
  /** Recurring expenses (card purchases in installments left out). */
  recurring: number;
  /** Expenses, incomes and transfers (not opening balances or adjustments). */
  movements: number;
  /** Categories the user made. */
  ownCategories: number;
  /** Automatic names. */
  aliases: number;
}

/** The server's `onboardingProgress`. */
export interface OnboardingProgress {
  guidesSeen: GuideKey[];
  guidesSkipped: GuideKey[];
  /** ISO date-time; set: the user hid the checklist. */
  checklistHiddenAt: string | null;
  /** ISO date-time; set: the welcome slides were seen (on any device). */
  welcomeSeenAt: string | null;
}

export const EMPTY_PROGRESS: OnboardingProgress = {
  guidesSeen: [],
  guidesSkipped: [],
  checklistHiddenAt: null,
  welcomeSeenAt: null,
};

/** The API's answer, keeping only guides this client knows. */
export function progressOf(
  raw:
    | {
        guidesSeen?: ReadonlyArray<string> | null;
        guidesSkipped?: ReadonlyArray<string> | null;
        checklistHiddenAt?: string | null;
        welcomeSeenAt?: string | null;
      }
    | null
    | undefined,
): OnboardingProgress {
  if (!raw) return EMPTY_PROGRESS;
  return {
    guidesSeen: (raw.guidesSeen ?? []).filter(isGuideKey),
    guidesSkipped: (raw.guidesSkipped ?? []).filter(isGuideKey),
    checklistHiddenAt: raw.checklistHiddenAt ?? null,
    welcomeSeenAt: raw.welcomeSeenAt ?? null,
  };
}

/** The answer of `ONBOARDING_SIGNALS_QUERY`. */
export interface OnboardingSignalsResult {
  accounts: {
    edges: {
      node: {
        id: string;
        type: string;
        isDefaultCash?: boolean | null;
        creditCardTerms: { statementDay: number } | null;
      };
    }[];
  };
  debts: { totalCount: number };
  recurringExpenses: { totalCount: number };
  transactions: { totalCount: number };
  categories: { id: string; editable: boolean }[];
  merchantAliases: { id: string }[];
}

export function signalsOf(data: OnboardingSignalsResult): OnboardingSignals {
  const accounts = data.accounts.edges.map((e) => e.node);
  const cards = accounts.filter((a) => a.type === 'credit');
  return {
    accounts: accounts.filter((a) => !a.isDefaultCash).length,
    cardsWithoutTerms: cards.filter((a) => !a.creditCardTerms).length,
    hasCreditCard: cards.length > 0,
    debts: data.debts.totalCount,
    recurring: data.recurringExpenses.totalCount,
    movements: data.transactions.totalCount,
    ownCategories: data.categories.filter((c) => c.editable).length,
    aliases: data.merchantAliases.length,
  };
}

/** Steps that can be skipped, with the label of their skip button. */
const SKIP_LABELS: Partial<Record<GuideKey, MessageKey>> = {
  debts: 'onboarding.checklist.skipDebts' as MessageKey,
  recurring: 'onboarding.checklist.skipRecurring' as MessageKey,
};

export interface ChecklistStep {
  /** The step's guide (open it with `/guide/<key>`). */
  key: GuideKey;
  title: string;
  hint: string;
  /** Done by the data, the guide seen or skipped. */
  done: boolean;
  /** Done because the user skipped it (no data). */
  skipped: boolean;
  /** Shows a skip button (not done yet and the step allows it). */
  skippable: boolean;
  /** The skip button's text, when skippable. */
  skipLabel: string | null;
}

export interface ChecklistView {
  /** False once the user hid it ("Ocultar"). */
  visible: boolean;
  /** Start collapsed: an existing user (2+ steps done by their data). */
  collapsedByDefault: boolean;
  done: number;
  total: number;
  allDone: boolean;
  /** "3 de 7". */
  progressLabel: string;
  steps: ChecklistStep[];
}

/** Whether the data alone completes a step (null: steps done by reading the guide). */
function doneByData(key: GuideKey, s: OnboardingSignals): boolean | null {
  switch (key) {
    case 'accounts':
      return s.accounts >= 1 && s.cardsWithoutTerms === 0;
    case 'movements':
      return s.movements >= 1;
    case 'recurring':
      return s.recurring >= 1;
    case 'debts':
      return s.debts >= 1;
    case 'categories':
      return s.ownCategories + s.aliases >= 1;
    case 'settings':
    case 'advisor':
      return null;
  }
}

export function buildChecklistView(
  signals: OnboardingSignals,
  progress: OnboardingProgress,
  ctx: GuideContext,
  t: Translate,
): ChecklistView {
  const seen = new Set(progress.guidesSeen);
  const skippedSet = new Set(progress.guidesSkipped);
  let byData = 0;
  const steps = availableGuides(ctx).map(({ key }): ChecklistStep => {
    const data = doneByData(key, signals);
    if (data) byData++;
    const skipLabel = SKIP_LABELS[key] ?? null;
    const skipped = !data && skipLabel !== null && skippedSet.has(key);
    const done =
      Boolean(data) ||
      skipped ||
      // Steps without data, and categories (reading it is enough).
      ((data === null || key === 'categories') && seen.has(key));
    return {
      key,
      title: t(`onboarding.checklist.steps.${key}.title` as MessageKey),
      hint: t(`onboarding.checklist.steps.${key}.hint` as MessageKey),
      done,
      skipped,
      skippable: !done && skipLabel !== null,
      skipLabel: !done && skipLabel ? t(skipLabel) : null,
    };
  });
  const done = steps.filter((s) => s.done).length;
  return {
    visible: !progress.checklistHiddenAt,
    collapsedByDefault: byData >= 2,
    done,
    total: steps.length,
    allDone: done === steps.length,
    progressLabel: t('onboarding.checklist.progress', {
      done,
      total: steps.length,
    }),
    steps,
  };
}
