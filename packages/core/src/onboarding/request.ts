/**
 * Queries of "Configura tu cuenta". The signals query uses only root fields
 * the offline copy answers on the device (accounts, debts,
 * recurringExpenses, transactions, categories, merchantAliases), so the
 * checklist ticks offline too. The progress is its own operation: the
 * device keeps the last answer (offlineExchange) and queues marks made
 * offline.
 */

export const ONBOARDING_SIGNALS_QUERY = `query OnboardingSignals {
  accounts(first: 100, archived: false) { edges { node { id type isDefaultCash creditCardTerms { statementDay } } } }
  debts(first: 1) { totalCount }
  recurringExpenses(first: 1, excludeCardInstallments: true) { totalCount }
  transactions(first: 1, filters: { types: [expense, income, transfer] }) { totalCount }
  categories(includeHidden: true) { id editable }
  merchantAliases { id }
}`;

export const ONBOARDING_PROGRESS_FIELDS =
  'guidesSeen guidesSkipped checklistHiddenAt welcomeSeenAt';

export const ONBOARDING_PROGRESS_QUERY = `query OnboardingProgress { onboardingProgress { ${ONBOARDING_PROGRESS_FIELDS} } }`;

export const MARK_ONBOARDING_GUIDE_MUTATION = `mutation MarkOnboardingGuide($guide: OnboardingGuide!, $state: OnboardingGuideState!) { markOnboardingGuide(guide: $guide, state: $state) { ${ONBOARDING_PROGRESS_FIELDS} } }`;

export const SET_ONBOARDING_CHECKLIST_HIDDEN_MUTATION = `mutation SetOnboardingChecklistHidden($hidden: Boolean!) { setOnboardingChecklistHidden(hidden: $hidden) { ${ONBOARDING_PROGRESS_FIELDS} } }`;

export const MARK_ONBOARDING_WELCOME_SEEN_MUTATION = `mutation MarkOnboardingWelcomeSeen { markOnboardingWelcomeSeen { ${ONBOARDING_PROGRESS_FIELDS} } }`;
