/**
 * Message keys the API puts in `AdvisorLabel`s (`{ key, values? }`): block
 * titles and notes, table columns, KPI and comparison rows, chart series and
 * markers, verdicts, action cards. The apps translate them from
 * `packages/core/messages/{es,en}.json`; a key this build doesn't know
 * renders as nothing, so the API must only emit keys listed here (a test
 * checks every one exists in both languages).
 *
 * Values (`values`) are only names or plain counts, never amounts: amounts
 * travel as `AdvisorValue`s so "Ocultar montos" can hide them.
 *
 * The API can mirror these objects (or import this file's constants) when
 * building blocks: `{ key: ADVISOR_TITLE_KEYS.debts }`.
 */

const prefixed = <const T extends readonly string[]>(
  prefix: string,
  names: T,
) =>
  Object.fromEntries(names.map((n) => [n, `${prefix}.${n}`])) as {
    [K in T[number]]: string;
  };

/** Block titles: `advisor.blocks.titles.<name>`. */
export const ADVISOR_TITLE_KEYS = prefixed('advisor.blocks.titles', [
  'health',
  'factors',
  'cashFlow',
  'monthToDate',
  'spendingByCategory',
  'spendingAnomalies',
  'debts',
  'debtProjection',
  'payoffStrategies',
  'cardStatus',
  'recurring',
  'recurringSavings',
  'periodPayments',
  'priceIncreases',
  'essentialsQuestionnaire',
  'affordability',
  'balanceProjection',
  'msiVsCash',
  'emergencyFund',
  'cashCrunch',
  'budgets',
  'goals',
  'movementsSummary',
  'movements',
  'spendingPlan',
  'cardBudget',
  'exchangeRate',
  'incomeScenario',
  'incomeChanges',
] as const);

/** Notes under a block: `advisor.blocks.notes.<name>`. */
export const ADVISOR_NOTE_KEYS = prefixed('advisor.blocks.notes', [
  /** values: { currencies } (e.g. "USD, EUR") */
  'excludedCurrencies',
  'privateGrouped',
  'lowConfidence',
  'estimate',
  'primaryCurrency',
  'noDeadline',
  /** values: { categories } (names the user said, e.g. "Transferencias") */
  'excludedCategories',
  'spendingPlanEstimate',
  'rateDof',
  'rateFix',
  'incomeScenario',
  'scenarioRateDof',
] as const);

/** Table column labels: `advisor.blocks.columns.<name>`. */
export const ADVISOR_COLUMN_KEYS = prefixed('advisor.blocks.columns', [
  'name',
  'category',
  'account',
  'card',
  'lender',
  'kind',
  'amount',
  'monthly',
  'yearly',
  'balance',
  'rate',
  'minimumPayment',
  'payment',
  'nextPayment',
  'dueDate',
  'payoffDate',
  'months',
  'interest',
  'totalPaid',
  'totalCost',
  'status',
  'essentialLevel',
  'previousAmount',
  'newAmount',
  'change',
  'budget',
  'spent',
  'left',
  'progress',
  'target',
  'saved',
  'eta',
  'statementDate',
  'owed',
  'noInterestPayment',
  'utilization',
  'average',
  'current',
  'strategy',
  'order',
  'installments',
  'factor',
  'value',
  'score',
  'weight',
  'share',
  'date',
  'month',
  'type',
  'source',
  'count',
  'moneyIn',
  'moneyOut',
  'fixedPayments',
  'recommended',
  'maxMonthly',
  'incomeSource',
  'simulated',
] as const);

/** KPI labels and comparison row labels: `advisor.blocks.metrics.<name>`. */
export const ADVISOR_METRIC_KEYS = prefixed('advisor.blocks.metrics', [
  'income',
  'expenses',
  'net',
  'savingsRate',
  'monthlyFree',
  'monthsCovered',
  'emergencyTarget',
  'emergencySaved',
  'lowestBalance',
  'lowestBalanceDate',
  'daysUntilIncome',
  'nextIncome',
  'totalDebt',
  'monthlyPayments',
  'debtToIncome',
  'interestSaved',
  'monthsSaved',
  'debtFreeDate',
  'totalInterest',
  'totalCost',
  'monthlyPayment',
  'availableCredit',
  'utilization',
  'healthScore',
  'emergencyMonths',
  'recurringTotal',
  'potentialSavings',
  'yearlySavings',
  'spentSoFar',
  'sameDaysLastMonth',
  'budgetLeft',
  'goalProgress',
  'plannedSavings',
  'fixedPayments',
  'everydaySpending',
  'savingsTarget',
  'exchangeRate',
  'rateDate',
  'amountToConvert',
  'convertedAmount',
] as const);

/** Chart series: `advisor.blocks.series.<name>`. */
export const ADVISOR_SERIES_KEYS = prefixed('advisor.blocks.series', [
  'income',
  'expenses',
  'balance',
  'projected',
  'debt',
  'avalanche',
  'snowball',
  'current',
  'withExtra',
  'before',
  'after',
  'budget',
  'spent',
  'saved',
  'target',
  'average',
  'thisMonth',
  'lastMonth',
] as const);

/** Comparison column headings (`beforeLabel` / `afterLabel`): `advisor.blocks.compare.<name>`. */
export const ADVISOR_COMPARE_KEYS = prefixed('advisor.blocks.compare', [
  'before',
  'after',
  'now',
  'withPurchase',
  'cash',
  'msi',
  'avalanche',
  'snowball',
  'current',
  'withExtra',
  'plan',
  'simulated',
] as const);

/** Line chart markers: `advisor.blocks.markers.<name>`. */
export const ADVISOR_MARKER_KEYS = prefixed('advisor.blocks.markers', [
  'today',
  'income',
  'debtFree',
  'belowZero',
  'cutoff',
  'dueDate',
] as const);

/** Values shown as text (`{ kind: 'text', label }`): `advisor.values.<name>`. */
export const ADVISOR_VALUE_KEYS = prefixed('advisor.values', [
  'privateMovements',
  'other',
  'noDate',
  'none',
  'yes',
  'no',
  'essential',
  'reducible',
  'dispensable',
  'unclassified',
  'onTrack',
  'behind',
  'done',
  'over',
  'warning',
  'ok',
  'paid',
  'pending',
  'overdue',
  'oneOff',
  'recurring',
  'msi',
  'loan',
  'debit',
  'credit',
  'cash',
  'savings',
  'ewallet',
  'income',
  'expense',
  'transfer',
  'adjustment',
  'confirmed',
  'inProcess',
  'cancelled',
  'manual',
  'bank',
  'receipt',
  'sms',
  'statement',
  'unnamed',
] as const);

/** Affordability verdicts: `advisor.verdicts.<level>` (the API sends the level; label optional). */
export const ADVISOR_VERDICT_KEYS = prefixed('advisor.verdicts', [
  'comfortable',
  'tight',
  'risky',
  'not_affordable',
] as const);

/** Action card summaries: `advisor.actions.summaries.<type>`, values { name } / { category } / { goal }. */
export const ADVISOR_ACTION_SUMMARY_KEYS = prefixed(
  'advisor.actions.summaries',
  [
    'pause_recurring',
    'resume_recurring',
    'end_recurring',
    'create_budget',
    'add_goal_contribution',
    'save_essentials_answers',
    'set_savings_target',
    'clear_savings_target',
  ] as const,
);

/** Action card detail labels: `advisor.actions.details.<name>`. */
export const ADVISOR_ACTION_DETAIL_KEYS = prefixed('advisor.actions.details', [
  'name',
  'amount',
  'monthlySaving',
  'yearlySaving',
  'endDate',
  'startDate',
  'period',
  'category',
  'goal',
  'account',
  'answers',
  'nextPayment',
  'savingsTarget',
  'previousTarget',
] as const);

/** Every key above, for the messages test. */
export const ADVISOR_LABEL_KEYS: readonly string[] = [
  ADVISOR_TITLE_KEYS,
  ADVISOR_NOTE_KEYS,
  ADVISOR_COLUMN_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_SERIES_KEYS,
  ADVISOR_COMPARE_KEYS,
  ADVISOR_MARKER_KEYS,
  ADVISOR_VALUE_KEYS,
  ADVISOR_VERDICT_KEYS,
  ADVISOR_ACTION_SUMMARY_KEYS,
  ADVISOR_ACTION_DETAIL_KEYS,
].flatMap((group) => Object.values(group) as string[]);

/** Topics of the `app_help` tool: `advisor.help.<topic>` (a few sentences each). */
export const ADVISOR_HELP_TOPICS = [
  'accounts',
  'movements',
  'recurring',
  'debts',
  'cards',
  'budgets',
  'goals',
  'bankSync',
  'privacy',
  'offline',
] as const;
export type AdvisorHelpTopic = (typeof ADVISOR_HELP_TOPICS)[number];

export const ADVISOR_HELP_KEYS = prefixed('advisor.help', ADVISOR_HELP_TOPICS);
