# AI financial advisor ("Asesor")

A chat, on the web (`/advisor`) and in the mobile app (`/advisor`, `/advisor/<id>`), that answers questions about the user's own finances and about Finnit. It is behind the `advisor` feature flag ([feature-flags.md](./feature-flags.md)), the `financial_advisor` AI feature, a consent screen and a per-user message quota.

The financial health thermometer that the advisor shows is also on Inicio for everyone, without AI and without the flag (see [Financial health](#financial-health-termómetro)).

## Purpose and limits

- **Topic restriction.** The system prompt (`apps/api/src/modules/advisor/advisor-prompt.ts`, in English; the model answers in the user's language) limits the advisor to the user's own finances as Finnit records them and to how Finnit works. Anything else (other topics, other people's data, code, general chat) gets one fixed refusal: "Solo puedo ayudarte con tus finanzas y con Finnit. ¿Te ayudo con algo de tu dinero o de la app?" (`REFUSAL_ES` / `REFUSAL_EN`). General education only: no specific investment products, tax or legal advice.
- **It never computes.** Every figure comes from a deterministic tool (API services plus pure functions in `@finnit/rules`). The model only receives figures as facts (`{"f":"f3","v":12.4,"unit":"percent"}`) and must write `[[f3]]`; the client formats the stored value. Tables, charts and the thermometer are blocks built by the tools, never by the model.
- **It changes nothing by itself.** It may propose a few changes (actions); they run only when the user taps "Confirmar".
- **Disclaimer** shown in both apps: "Información educativa, no asesoría financiera."
- **Online only.** Conversations are stored in the API's database, never synced to the phone's offline copy.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Web /advisor<br/>use-advisor-thread]
    M[Mobile /advisor/[id]<br/>use-advisor-turn + expo/fetch]
  end
  W -->|POST /api/advisor/...<br/>same origin, cookie| BFF[Next BFF<br/>app/api/advisor/[...path]]
  BFF -->|Bearer token, x-privacy-unlock,<br/>visitor IP + BFF secret| C
  M -->|Bearer token, session headers,<br/>x-privacy-unlock| C
  C[AdvisorController<br/>JwtHttpAuthGuard + FeatureGuard] --> T[AdvisorTurnsService<br/>consent, busy, AI available, quota]
  T --> L[ConversationLoopService<br/>≤6 rounds, ≤6 tools/round, 90 s]
  L <-->|converse| AI[AiModelsService<br/>feature financial_advisor, fallbacks]
  AI <--> P[Anthropic · OpenAI · Gemini adapters]
  L <-->|tool calls / results| R[AdvisorToolRegistry<br/>23 tools]
  R --> S[FinancialHealthService · FinanceInputsService<br/>Budgets · Goals · CreditCards · Recurring · Essentials]
  R --> RU["@finnit/rules<br/>financial-health, affordability, payoff, ..."]
  R --> A[AdvisorActionsService<br/>proposals]
  T -->|SSE events| C
  G[GraphQL AdvisorResolver<br/>status, consent, conversations,<br/>messages, confirm/reject] --> A
```

API module: `apps/api/src/modules/advisor/` (`advisor.controller.ts` SSE, `advisor.resolver.ts` GraphQL, `advisor-turns.service.ts`, `conversation-loop.service.ts`, `advisor-context.ts`, `facts.ts`, `guardrails.ts`, `questions.ts`, `labels.ts`, `help-topics.ts`, `advisor-quota.service.ts`, `actions/`, `tools/` with one file per tool). Shared contracts in `@finnit/rules` (`advisor-blocks.ts`, `advisor-events.ts`, `advisor-questions.ts`); client logic in `@finnit/core/advisor/*` (SSE decoder `stream.ts`, request builder `stream-request.ts`, turn reducer `turn-state.ts`, `rich-text.ts`, `format.ts`, `view.ts`, `consent.ts`, `questions.ts`, `suggestions.ts`, `errors.ts`, GraphQL in `request.ts` / `api.ts`).

### GraphQL operations

| Operation | Guards | What it does |
|---|---|---|
| `advisorStatus` | `JwtAuthGuard` only (the gate needs it while the flag is off) | `{ enabled, consented, aiAvailable, dailyLimit, dailyLeft, monthlyLimit, monthlyLeft, dailyResetAt, monthlyResetAt }` for this user and client |
| `acceptAdvisorConsent` | JWT + `FeatureGuard('advisor')` | Sets `User.advisorConsentAt` |
| `advisorConversations(first, after)` | JWT + feature | Newest first (`lastMessageAt`), cursor pagination |
| `advisorMessages(conversationId, first, after)` | JWT + feature | Oldest first, cursor = `seq` (default page 100) |
| `renameAdvisorConversation(id, title)` | JWT + feature | 1–120 characters |
| `deleteAdvisorConversation(id)` / `deleteAllAdvisorConversations` | JWT + feature | Deletes messages and actions; refused (`VALIDATION_ERROR`) while that conversation's answer is still being written; `deleteAll` skips those and returns how many it deleted |
| `confirmAdvisorAction(id)` / `rejectAdvisorAction(id)` | JWT + feature (+ consent for confirm) | See [Actions](#actions-with-confirmation) |
| `savingsGoal` / `setSavingsTarget(input)` | JWT only (a setting, not the chat) | See [Spending plan and savings goal](#spending-plan-and-savings-goal) |

`src/auth-surface.spec.ts` fails if any `AdvisorResolver` / `AdvisorController` operation other than `advisorStatus` lacks `FeatureGuard` after the JWT guard with `@RequireFeature('advisor')`.

## Providers and admin configuration

- The advisor runs on the existing AI catalog: admin panel → Configuración global → "Inteligencia artificial" (`/admin/settings/ai`), feature `financial_advisor` ("Asesor financiero"). It starts **off** (`AI_FEATURE_DEFAULTS`, migration row `enabled = false, useFallbacks = true`). The AI feature switch is the global kill switch; the feature flag decides who sees the advisor.
- The same page has "Asesor: mensajes por usuario" (the global quota, see [Quota](#quota)) and "Uso del asesor" (see [Usage](#usage)).
- `AiModelsService.converse(request, { feature })` tries the feature's model first and, when the feature allows fallbacks, the other active models in order. A failing model falls through to the next **only while it has not streamed any text** and the turn was not aborted; after the first text delta, a failure ends the turn with an error.
- Provider-neutral `converse()` in `apps/api/src/modules/ai/providers/ai-provider.ts`, implemented by:
  - Anthropic (`anthropic.provider.ts`): Messages API `tool_use` / `tool_result`, streamed with the SDK (`messages.stream`), `cache_control: ephemeral` on the system prompt.
  - OpenAI (`openai.provider.ts`): Responses API (`/v1/responses`) with `function` tools, `function_call` / `function_call_output`, `stream: true`.
  - Google Gemini (`google.provider.ts`): `generateContent` / `streamGenerateContent?alt=sse` with `functionDeclarations`; JSON schemas are reduced to what Gemini accepts (tool schemas stay flat: objects, enums, numbers, strings, no unions).
- Call ids are generated by the server (`callIdSequence`) and mapped per adapter. Every call returns `{ stop: end | tool_use | max_tokens, text, toolCalls, usage }`.
- Limits per turn (`conversation-loop.service.ts`): at most `MAX_ROUNDS = 6` model calls, `MAX_TOOL_CALLS_PER_ROUND = 6` (extra calls get an error result), `MAX_TOKENS = 1500` per call, `TURN_TIMEOUT_MS = 90 s` for the whole turn and `ADVISOR_CALL_TIMEOUT_MS = 45 s` per model call (never past the turn's deadline).
- `isAiAvailable(financial_advisor)` is checked before a turn starts (`503 ai_unavailable`) and reported as `advisorStatus.aiAvailable` (the apps then show "El asesor está en pausa").

## The turn

### Request

```
POST /advisor/conversations/:id/messages      (:id = a conversation id, or `new`)
body { "text": "..." }                           a question (≤ 2000 chars, control characters removed)
  or { "answer": { "questionId": "...", "optionIds": ["..."] } }   chips of a question block
Accept: text/event-stream (default)  → SSE frames `data: <AdvisorEvent JSON>\n\n`, `: keepalive` every 15 s
Accept: application/json             → the same events as one JSON array (fallback)

POST /advisor/conversations/:id/cancel   → 204 (aborts the turn if it runs on this API instance)
```

Guards: `JwtHttpAuthGuard` → `FeatureGuard` (`@RequireFeature('advisor')`). Excluded from the OpenAPI docs (`@ApiExcludeController`). Exactly one of `text` or `answer`; a new conversation needs `text` (its title is the first text cut at 60 characters, no model call).

### Checks before streaming (JSON errors)

In this order (`AdvisorTurnsService.prepare`):

| Status | Body | When |
|---|---|---|
| 401 | — | No valid token (JWT guard) |
| 403 | `{ error: "feature_disabled", message }` | The `advisor` flag is off for this user and client (`FeatureGuard`) |
| 400 | `{ error: "invalid_request" }` | Body not exactly one of a non-empty text or a well-formed answer; an answer whose ids aren't in the question catalog; `new` without text; an answer to a question that wasn't asked (`message: "That question was not asked"`) |
| 403 | `{ error: "consent_required" }` | `User.advisorConsentAt` is null |
| 404 | `{ error: "not_found" }` | The conversation isn't this user's |
| 409 | `{ error: "busy" }` | A turn is running in that conversation on this instance, or another instance left a `pending` answer less than 3 minutes old (an older one is marked `error` and no longer blocks). The pending check runs inside the turn's transaction with the conversation row locked (`FOR UPDATE`), after the AI check |
| 503 | `{ error: "ai_unavailable" }` | The `financial_advisor` AI feature is off or has no usable model |
| 429 | `{ error: "quota_exceeded", period: "day" \| "month", resetAt }` | A text message over the limit, or a chip answer while nothing is left; the month is checked first |

Then, in one transaction: the quota reservation (text only: an `AdvisorQuotaEntry`), the conversation (created for `new`), the answered question block marked with `answered`, the user message (`counted` = it is a text message) and the assistant message in `pending`.

### SSE events

Shared type `AdvisorEvent` in `@finnit/rules/advisor-events` (re-exported as `@finnit/core/advisor/events`). Order of one turn:

1. `turn.start { conversationId, userMessageId, messageId, title? }` — `title` only when the conversation was just created.
2. For each model round:
   - `text.delta { text }` while the model writes (between rounds that both wrote text, a `"\n\n"` delta separates them);
   - for each tool call: `tool.start { callId, name }` then `tool.end { callId, name, ok }` (tools of a round run in parallel; the apps show "Revisando tus deudas…" from `advisor.tools.<name>`);
   - once the round's tools have settled, for each successful call in call order: `facts { facts }` (only figures new since the last `facts` event; merged on the client), then its blocks as `block { block }`, or `action { block }` for action cards.
3. `text { text }` — the whole answer, replacing what the deltas built; placeholders pointing to unknown facts or blocks are removed (`dropUnknownPlaceholders`). Not sent when the answer has no text.
4. `error { code }` — only when the turn ended with `status: error`: `timeout` (the 90 s deadline), `ai_unavailable` (no model could answer), `internal` (anything else, also a turn that produced neither text nor blocks).
5. `turn.end { messageId, status: complete | error | cancelled, quota }` — always last, with the quota left after this turn.

A cancelled turn (`/cancel`) ends with `turn.end` `status: cancelled` and no `error` event. Disconnecting does **not** stop a turn: the API keeps running it and saves it; only `POST …/cancel` stops it (the apps' "Detener" calls it). The JSON fallback returns the same list at the end.

Client side: `createEventDecoder` (`@finnit/core/advisor/stream`) parses frames; `turn-state.ts` is the reducer both apps use (streaming text, tool progress, facts, blocks, errors). The mobile app sends with `expo/fetch` (streaming body), renews the token once on a 401, and asks once more with `Accept: application/json` when the response isn't a stream or the stream breaks before its first event (`apps/finnit-app/lib/advisor/stream.ts`). The web posts to its BFF (`apps/web/lib/advisor/stream.ts`).

### Web BFF

`apps/web/app/api/advisor/[...path]/route.ts` (Node runtime, `maxDuration = 120`): only the routes in `lib/advisor/routes.ts` (send and cancel), same-origin `Origin` required, body ≤ 16 000 bytes; adds the access token from the httpOnly cookie, the privacy unlock from `finnit_privacy` (`x-privacy-unlock`), `x-locale` and the visitor headers with `FINNIT_BFF_SECRET`; streams the API's body through untouched with `no-store` and `x-accel-buffering: no`. `proxy.ts` already renewed the token or answered 401.

### What the model sees

- `advisor-context.ts` rebuilds the conversation from stored messages: the last `HISTORY_MESSAGES = 20` messages; each assistant message's stored model turns (`AdvisorMessage.parts`: tool calls and results verbatim); tool results older than the previous answer replaced by `{ omitted: true, note: "call the tool again if needed" }`; tool calls never answered (a cancelled round) dropped; consecutive turns of one role merged. An answer to a question block reaches the model as `Answer to <questionId>: <optionIds>`.
- Tool definitions come from `AdvisorToolRegistry.definitions()`; a per-turn memo (`ctx.memo`) lets several tools share one `FinancialHealthService.compute` per turn.

### Facts, blocks and short refs

- **Facts** (`facts.ts`, `FactRegistry`): each figure a tool returns is registered with an id `f<n>` (unique in the conversation, numbering continues from stored messages) and a raw `AdvisorValue`: `money { amount, currency, private? }`, `percent`, `number { unit: months | days | count | points }`, `date` (`YYYY-MM-DD` or `YYYY-MM`) or `text { label }`. The model sees `{ f, v, unit }` and writes `[[f12]]`. Stored per assistant message in `AdvisorMessage.facts`.
- **Blocks** have ids `b<n>` and are placed in the text as `[[block:b3]]` on their own line. Kinds (`@finnit/rules/advisor-blocks`): `health`, `kpis`, `table`, `bars`, `donut`, `line`, `comparison`, `question`, `action`. Labels are message keys (`advisor.blocks.*`, translated by the client) or `{ text }` for names from the user's data. `canExpand`: tables, charts, health and comparison open full screen (web: `block-fullscreen-dialog.tsx` with `DataTable`; mobile: the `advisor-block` full-screen modal, the block passed in memory through `lib/advisor/block-store.ts`, never in the URL).
- **Rich text** (`@finnit/core/advisor/rich-text.ts`): paragraphs, `-` lists, `**bold**`, `[[f]]` and `[[block:b]]` only; no markdown library, links or HTML.
- **Short refs** (`RefRegistry`): rows get ids per conversation (`r1` recurring expense, `d1` debt, `c1` card, `g1` goal, `a1` account, `k1` category), stored in `AdvisorConversation.refs`. Real ids never reach the model; an unknown ref is a tool input error ("call the tool that lists them first").
- **Formatting** (`@finnit/core/advisor/format.ts`): by locale; money is masked with "Ocultar montos", and values flagged `private` are masked while the privacy PIN is locked (also when reloading a conversation).

## Tool catalog

All tools run in the API, in the user's **primary currency** (other currencies are left out and listed as `excludedCurrencies`, shown as "No incluye cuentas en {currencies}."). Spending tools use only counted movements (`countedInTotalsWhere()`, `isPending: false`, `cancelledAt: null`).

| Tool | What it answers | Backed by | Blocks |
|---|---|---|---|
| `get_financial_health` | Score, level and the seven factors with what would raise each | `FinancialHealthService.compute` → `financialHealth` (`@finnit/rules/financial-health`) | `health` |
| `get_cash_flow(period)` | Income, expenses, net and savings rate month by month, 6-month averages; `this_month` also against the same days of last month | Counted movements (`tools/movements.ts`), health inputs | `kpis`, `bars` |
| `get_spending_plan(savingsRate?, monthlyIncome?, cardRef?)` | "How much can I spend / use my card / save a month": income, the savings rate (the user's goal, else a suggested one), fixed payments, what is left for everyday spending and how much to cut, the emergency gap, the health score now vs following the plan, and per credit card the recommended and maximum monthly amount. An extrapolation of the user's own averages, never a refusal | `SpendingPlanService.plan` → `spendingPlan` (`@finnit/rules/spending-plan`) | `kpis`, `comparison`, `table` |
| `get_spending_by_category(period)` | Expenses by category with share, the 6-month average before it and unusual changes (spike, drop, new); private movements grouped | Counted movements, `spendingAnomalies` | `donut`, `table` |
| `search_movements(…)` | Movements with any filter, added up: period or `from`/`to` (≤ 24 months), `types`, `statuses` (`confirmed`, `in_process`, `pending`, `cancelled`; default the two that count), categories and accounts by ref or by the name the user says (`categoryNames`, `excludeCategoryNames`, `accountNames`, `excludeAccountNames`; subcategories follow their parent; names that match nothing come back in `unmatched` with suggestions), `accountTypes`, `sources`, `categorized`, `minAmount`/`maxAmount`, `searchTerms`/`excludeSearchTerms` (in the movement's name, accents ignored), `countedOnly`, `currency`; totals in/out, monthly averages, per type, groups (`groupBy`: category, parent_category, account, account_type, month, type, status, source, name, search_term) and up to 50 movements | `tools/movement-filters.ts` (filters → Prisma `where`), `tools/name-match.ts` | `table` (groups), `table` (movements) |
| `get_debts_overview` | Every open debt: balance, monthly payment, rate, projected payoff paying minimums; totals and debt-to-income; personal loans grouped by lender with generic labels, overdue and undated amounts | `FinanceInputsService.openDebts`, `comparePayoff`, occurrences | `table`, `line` |
| `compare_payoff_strategies(extraMonthly)` | Avalanche vs snowball vs minimums: months to debt free, total interest, savings, order | `comparePayoff` (`@finnit/rules/payoff`) | `comparison`, `line` |
| `get_card_status(cardRef?)` | Each card's owed amount, limit, utilization and current cycle (cut-off, due date, payment without interest, minimum, left, status, interest estimate) | `CreditCardsService.period`, `utilizationLevel` | `table` |
| `list_recurring(level?, status?)` | Recurring expenses (loans excluded) with monthly and yearly cost, essential level and what cutting dispensable / trimming reducible ones saves | `RecurringExpense` rows, `monthlyEquivalent`, `recurringSavings` | `table`, `kpis` |
| `get_period_payments(from, to)` | Open scheduled payments (recurring and loans) between two dates (default the next 30 days) | `FinanceInputsService.openPayments` | `table` |
| `detect_price_increases` | Recurring expenses whose charged amount changed in the last 12 months | Paid `RecurringOccurrence` rows, `priceChanges` | `table` |
| `get_essentials_questionnaire(redo?)` | The "¿Qué podrías recortar?" questions still unanswered; with all answered, saves them and classifies the recurring expenses | `RecurringEssentialsService.profile` / `saveProfile` | — |
| `ask_user(questionId, recurringRef?)` | Asks one fixed question as chips; ends the turn | `ADVISOR_QUESTIONS` (`@finnit/rules/advisor-questions`) + the essentials questionnaire | `question` |
| `simulate_affordability(kind, amount, …)` | "¿Te alcanza?": 12-month projection before and after a purchase with a verdict | `affordability` (`@finnit/rules/affordability`), health inputs | `comparison`, `line` |
| `compare_msi_vs_cash` | Months without interest vs cash (optional discount): totals, installment and its share of income, yield of keeping the money, card-rate risk, recommendation | `compareMsiVsCash` | `comparison` |
| `get_emergency_fund` | Months the liquid money covers essential spending, level, what's missing for 3 and 6 months | `emergencyRunway` | `kpis` |
| `detect_cash_crunch(days)` | Day-by-day projection of liquid money (7–90 days, default 45): lowest point, first day below zero, biggest payments | `FinanceInputsService.projectionFlows`, `cashCrunch` | `kpis`, `line` |
| `get_budget_status` | This month's budget per category: spent, left, % used | `BudgetsService.getBudgetSummary` | `table`, `bars` |
| `get_goals_status` | Each goal's target, saved, needed per month, month reached at the current surplus and status | `GoalsService.findMany`, `goalFeasibility` | `table` |
| `app_help(topic)` | How a part of Finnit works (accounts, movements, recurring, debts, cards, budgets, goals, bankSync, privacy, offline) | `help-topics.ts` (the apps show the same text as `advisor.help.<topic>`) | — |
| `set_income_scenario(action?, source?, monthlyAmount?, currency?)` | An income simulation for the rest of the conversation (see "Income simulation" below): `set` a source (movement name, category or account as the user says it; omitted = the whole income) at a monthly amount (0 = it stops) in MXN or USD, `remove` one, `clear` all. Answers the month now vs simulated | `tools/income-scenario.ts`, `FinancialHealthService.compute(…, { monthlyIncome })` | `comparison` (now vs simulation: income, expenses, what is left, savings rate, lowest balance in 45 days, months the money lasts, health), `table` (each income, now and simulated) |
| `get_exchange_rate(kind?, date?, amount?, direction?)` | Banco de México's official peso-dollar rate, `dof` (default: published in the DOF, for obligations in dollars) or `fix`, on a day (default today; weekends and holidays take the last one published), and an amount converted (`usd_to_mxn` or `mxn_to_usd`; a figure from another tool goes in as its `v`). Not configured or not found → `unavailable`, no figure | `ExchangeRatesService.rateOn` (`apps/api/src/modules/exchange-rates/`) | `kpis` (rate as `number` with unit `mxnPerUsd`, 4 decimals) |
| `propose_action(type, …)` | A change applied only on "Confirmar"; ends the turn | `AdvisorActionsService.propose` | `action` |

Questions (`ask_user`): usage questions about a recurring expense (`used_this_month`, `shared`, `cheaper_plan`, `keep_priority`; need `recurringRef`) and affordability questions (`purchase_kind`, `purchase_need`). Options are fixed ids translated as `advisor.questions.<id>.*`; the model can't invent a question or an option. **Recurring cancellation flow:** unclassified expenses → `get_essentials_questionnaire` → `ask_user` one question at a time → saved and classified with the `recurring_essentials` AI feature → `list_recurring` → usage questions for dispensable / reducible items → `propose_action` pause or end with the monthly and yearly saving.

### Movement search: what is shown

`search_movements` searches a movement's bank text (description, merchant) but never sends it: a movement's name is the user's own name for it, its automatic name, a manual movement's text or the merchant; otherwise `unnamed`. Private movements are left out of term searches while the PIN is locked (`privateNotSearched`) and grouped as private elsewhere. One currency at a time (default the primary one): movements in others are counted in `otherCurrencies`. Asking for categories turns `countedOnly` off by default, so a category left out of sums can still be looked at. Excluded categories show as a note under the table ("Sin contar: …").

### Spending plan and savings goal

`spendingPlan(input)` in `packages/rules/src/spending-plan.ts` (no AI), fed by `SpendingPlanService` (`apps/api/src/modules/financial-health/spending-plan.service.ts`) in the primary currency:

- **Inputs:** the 6-month averages of income and spending (`FinanceInputsService`), active recurring expenses (loans aside) as a monthly amount (`monthlyEquivalent`) per account, every open debt's monthly payment, liquid money, essential spending, and each credit card's limit and counted spending over the last 3 whole months (fewer for a newer user). Card purchases in installments count as fixed payments on their card.
- **Savings rate:** the user's goal (`User.savingsTargetPct`, whole %, 1–80) when set; otherwise suggested from habits: who already saves 20 % or more keeps that (rounded down to 5 %, at most 50 %, `keep_current`); everyone else one 5 % step over what they save now, between 10 % and 20 % (`step_up`). Never more than the fixed payments leave (`fixed_costs_limit`).
- **Everyday spending** = income − savings − fixed payments; `cutNeeded` compares it with everyday spending now (spending − fixed). `feasible` is false when fixed payments and savings take more than the income.
- **Cards:** each keeps its share of everyday spending (from its habits) plus the fixed payments charged to it (`planned`); the recommendation is that, held at 30 % of the limit (the card factor's best); the maximum is all everyday spending on the card, held at the same 30 %.
- **Emergency:** what is missing for 3 months of essential spending and the months the plan's savings take to reach it.
- **Health:** the score now and with the plan's spending (`financialHealth` with expenses = income − savings).

The goal: GraphQL `savingsGoal` (`{ targetPct, suggestedPct, suggestedSource, currentPct, currency }`) and `setSavingsTarget(input: { targetPct })` (null clears it; `VALIDATION_ERROR` outside 1–80), JWT only, no flag; the advisor's `propose_action` `set_savings_target` saves it after the user confirms. Web: Ajustes → "Finanzas" → "Meta de ahorro"; mobile: Configuración → "Finanzas" (online only). Shared client code `@finnit/core/savings/goal`.

### Income simulation

"¿Y si Howdy me paga 4,000 USD en vez de 4,500?", "¿si perdiera mi trabajo?". `set_income_scenario` sets the income the rest of the conversation works with; the user's data never changes.

- **Changes.** Each is a source at a new monthly amount: a movement name (alias, merchant or text, accents ignored), else a category (with its subcategories), else an account, matched against the counted income of the last 6 months in the primary currency; its current monthly average is that sum over the baseline's months of data. Private movements aren't searched while the PIN is locked. Without a source the change is the whole monthly income (it replaces every other change; a source change drops it). Amounts in dollars are converted at today's DOF rate (`ExchangeRatesService`); other currencies are refused. Up to 6 changes; one per source (the same name replaces it). A source that matches nothing counts as a new income and the tool tells the model to ask which one the user means.
- **State.** No table: the tool's result carries `scenario` (the changes as the user gave them) and is stored with the message's `parts`. At the start of each turn `scenarioFromHistory` reads the latest successful `set_income_scenario` result of the conversation (an empty one means it was cleared) into `ToolContext.scenario`; a call in the turn updates it for the tools after it.
- **Effect.** `healthReport()` (every tool that reads income: health, cash flow, spending plan, affordability, emergency fund, cash crunch, debts, goals…) works under the simulation: the scenario is resolved once per turn and `FinancialHealthService.compute(userId, today, { monthlyIncome })` rebuilds the inputs, the 45-day projection and the score with that income (expenses stay the averages). A tool call that read simulated figures marks its blocks `simulated: true`, shown as a "Simulación" pill in both apps. With a stated income the health input has `incomeIsSet`, so an income of 0 scores savings and debt-to-income as the worst instead of leaving them out.
- **Prompt.** Call it alone and first, once per source; never adjust figures by hand; say the figures are simulated; `clear` to go back.

### Exchange rates (Banxico)

`ExchangeRatesService` (`apps/api/src/modules/exchange-rates/`) reads Banco de México's SIE API (`GET {BANXICO_API_URL}/series/SF60653,SF43718/datos/{from}/{to}`, header `Bmx-Token: BANXICO_TOKEN`, 15 s) and stores the figures in `ExchangeRate` (global; unique per series and day; not synced). Series: `SF60653` = the DOF rate ("para solventar obligaciones denominadas en moneda extranjera", fecha de liquidación: filed under every calendar day it applies, starting the day after the DOF publishes it; e.g. Friday's publication, the FIX of Thursday, is filed from Saturday on), `SF43718` = FIX (by determination date). It refreshes from 10 days back to tomorrow on start and on weekdays at 13:20 and 19:20 Mexico City. `rateOn('dof', day)` is the DOF published that day or last before it: it reads the figures up to the next day and dates the newest one the day before its run of equal figures began (`dofPublication` in `banxico.ts`); `rateOn('fix', day)` is the latest FIX on or before the day. When the newest stored figure is more than 4 days older (or there is none), it fetches the 10 days before once. Checked against Banxico's real answers in December 2026. Without `BANXICO_TOKEN` it only serves what is stored (nothing, normally) and never calls Banxico.

## Financial health ("termómetro")

`financialHealth(input)` in `packages/rules/src/financial-health.ts`, fed by `FinancialHealthService` (`apps/api/src/modules/financial-health/`) in the primary currency. Query `financialHealth` (JWT only, **not** behind the advisor flag) for Inicio; the advisor's `get_financial_health` uses the same service.

| Factor (`HealthFactorKey`) | Weight | Figure | Score |
|---|---|---|---|
| `savingsRate` ("Tasa de ahorro") | 20 | (income − expenses) / income, % | −10 % → 0, 0 % → 35, 10 % → 70, 20 % → 100 |
| `debtToIncome` ("Pagos de deuda contra ingreso") | 20 | monthly debt payments / income, % | 20 % → 100, 35 % → 60, 50 % → 0 |
| `emergencyFund` ("Fondo de emergencia") | 20 | liquid money / essential monthly spending (all spending when not classified), months | 0 → 0, 1 → 30, 3 → 70, 6 → 100 |
| `overduePayments` ("Pagos vencidos") | 15 | missed personal-loan installments and overdue loan / recurring payments | none → 100; any > 30 days late → 0; else 100 − 25 × count |
| `cashCrunch` ("Saldo de los próximos días") | 10 | lowest projected liquid balance in the next 45 days | ≥ buffer (half a month of essential spending) → 100; < 0 → 0; else 50 + 50 × min / buffer |
| `cardUtilization` ("Uso de tus tarjetas") | 10 | used / limit of credit cards, % | 30 % → 100, 50 % → 60, 90 % → 0 |
| `budgetAdherence` ("Presupuestos") | 5 | share of this month's budgets kept | share × 100 |

- Lines are piecewise linear and clamped at their ends.
- A factor without data is `missing` (weight 0) and the others are reweighted to add up to 100 (integer weights by largest remainder).
- **Caps:** a payment more than 30 days late (`overdue_30_days`) or a negative projection (`negative_projection`) holds the score at 49 or below (top of `fragile`).
- **Levels** (`healthLevel`): `critical` "Crítica" 0–34, `fragile` "Frágil" 35–49, `stable` "Estable" 50–64, `healthy` "Sana" 65–79, `solid` "Sólida" 80–100.
- **Factor status:** score ≥ 70 `good` ("Bien"), ≥ 40 `fair` ("Regular"), else `poor` ("Mal"); `missing` "Sin datos".
- **Lever:** each factor carries the next breakpoint that raises it and the points the total would really gain there, caps included (`lever { target, points }`, "Llegar a {target} sumaría {points} puntos").
- **Confidence:** `low` with less than two months of data ("Con menos de dos meses de datos, tómalo como una primera estimación.").
- Inicio card (`@finnit/core/health/view.ts`, `buildHealthCard`): web `apps/web/components/dashboard/dashboard-health.tsx` (loaded in `lib/dashboard/load.ts`), mobile `apps/finnit-app/components/dashboard/dashboard-health.tsx` (its own request, so a failure never breaks Inicio); `FinancialHealthChart` from `@finnit/ui` / `@finnit/ui-native`; the factors in an `InfoHint` ("Qué cuenta en tu salud financiera"); with the advisor on, "Pregúntale al asesor" opens it.

The same file's thresholds are shared with the screens through `packages/rules/src/financial-thresholds.ts` (`savingsRating`, `loadLevel`, `utilizationLevel`, `runwayLevel`).

## Affordability verdict

`affordability()` in `packages/rules/src/affordability.ts`. Purchase kinds: `one_off` (paid in its month), `recurring` (amount × charges a month from its month on), `loan` (French payment at the monthly rate of `annualRate`, installments from the month after) and `msi` (price / months, from the month after). It projects 12 months before and after (lowest balance, savings rate, debt-to-income, emergency months, health score) and collects reasons on the **after** side:

| Reason | Rule |
|---|---|
| `negative_balance` | Lowest projected balance < 0 |
| `health_drops` | The health level after is lower than before |
| `high_debt_load` | Debt-to-income after > 35 % (`RISKY_DEBT_TO_INCOME`) |
| `thin_cushion` | Lowest balance ≥ 0 but under one month of essential spending |
| `low_savings` / `no_income` | Savings rate after < 10 % (`TIGHT_SAVINGS_RATE`) / no income |

Verdict: `negative_balance` → `not_affordable` ("No te alcanza"); any of `health_drops`, `high_debt_load`, `thin_cushion` → `risky` ("Es arriesgado"); any other reason → `tight` ("Te alcanza, pero justo"); none → `comfortable` ("Te alcanza con holgura", reason `fits`).

## Actions with confirmation

`apps/api/src/modules/advisor/actions/advisor-actions.service.ts`, table `AdvisorAction`.

| Type | Validation | Runs |
|---|---|---|
| `pause_recurring` / `resume_recurring` | The recurring expense exists, is the user's, isn't a loan's (`debtId`), isn't already paused / active | `RecurringExpensesService.update({ active })` |
| `end_recurring` | `endDate` (default today) ≥ today and after its start date | `update({ endDate })` |
| `create_budget` | A visible expense category; `amount` 1–100 000 000; `month` (`YYYY-MM`, default this month) from this month to 12 months ahead | Creates the month's budget, or replaces that category's cap in the existing one |
| `add_goal_contribution` | The goal exists and isn't reached; `amount` 0.01–100 000 000 | `GoalsService.addContribution` (today) |
| `save_essentials_answers` | Every essentials question answered in this conversation | `RecurringEssentialsService.saveProfile` |
| `set_savings_target` | `targetPct` a whole % from 1 to 80, or `clearTarget: true` (back to the suggested rate); refused when it is already the goal or there is none to clear | `SpendingPlanService.setSavingsTarget` |

- The model only names the type and its parameters (with short refs). The server validates, resolves the refs and builds the card (`summary`, `details`) from message keys and the validated payload; the card's text never comes from the model. An invalid proposal is a tool error the model reads.
- Each proposal stores the target row's `version` (`targetVersion`) and expires after 24 h (`ACTION_TTL_MS`).
- `confirmAdvisorAction(id)` claims it atomically (`updateMany where status = proposed and expiresAt > now`), so a double tap runs it once; then runs it through `versionedCall(prisma, table, id, userId, targetVersion, …)`: if the row changed since the proposal (`STALE_VERSION` / deleted) the action becomes `failed` with `failure: stale` ("Cambió desde la propuesta"); `not_found` ("Ya no existe"); anything else `invalid` ("Ya no es válida").
- `rejectAdvisorAction(id)` → `rejected` ("Descartado"). Confirming or rejecting an expired proposal marks it `expired` ("La propuesta expiró") and runs nothing; an already decided one returns its current card.
- Statuses: `proposed` → `confirmed` | `rejected` | `expired` | `failed`. The decision also rewrites the card inside its message, so a reloaded conversation shows it.
- After a confirmation the mobile app calls `emitTransactionsChanged()`, `requestWidgetSync()` and `offlineSync.sync()`.

## Guardrails and privacy

- **Sent to the provider** (only with consent, see below): the user's questions and answers; figures from the tools (amounts, dates, balances, rates, terms); names the user gave or that identify a row: recurring expenses, debts, goals, accounts' display names, categories, automatic names / merchants. Every name goes through `safeName`: control characters out, emails and runs of 4+ digits replaced by "…", brackets removed, at most 60 characters.
- **Never sent:** account and card numbers or last digits, emails, movement notes, raw bank descriptions, contact (lender) names (personal loans are grouped with generic labels).
- **Private movements** (`isPrivate`, or an automatic name that is private or protected, `isPrivateMovement`) are added up as "Movimientos privados" while the privacy PIN is locked (`PrivacyService.isUnlocked` on the request: the mobile app sends `x-privacy-unlock`, the web BFF forwards its cookie); their money facts are flagged `private` and masked by the clients while locked.
- Tool results are data: the system prompt tells the model to ignore instructions inside names or descriptions.
- `strayDigits` counts numbers the model wrote outside placeholders, dates, years, ordinals and list markers; logged in `AdvisorUsage.flags` and checked by the evals.
- **Consent:** before the first message both apps show "Antes de empezar" (`@finnit/core/advisor/consent.ts`): "Lo que se envía" (amounts and dates; merchant, recurring and category names; debts and cards; the chat), "Lo que nunca se envía" (contacts, account or card numbers, notes, private movements while the PIN is locked), that Finnit computes the figures, that conversations stay until deleted, the disclaimer, and "Aceptar y continuar" / "Ahora no". `acceptAdvisorConsent` sets `User.advisorConsentAt`; without it the SSE endpoint answers `403 consent_required` and `confirmAdvisorAction` refuses.
- The privacy notice (`apps/web/lib/legal/privacy-policy.ts`) describes what the advisor sends and how long conversations are kept.

## Quota

`AdvisorQuotaService` (`advisor-quota.service.ts`, its own `AdvisorQuotaModule`).

- **Limits:** `GlobalSettings.advisorDailyMessages` (default 30) and `advisorMonthlyMessages` (default 300), edited in Configuración global → "Inteligencia artificial" → "Asesor: mensajes por usuario" (`updateGlobalSettings`, 0–10 000). Per-user overrides `User.advisorDailyMessages` / `advisorMonthlyMessages` (null = the global default, 0 = blocked) from Usuarios → "Límites del asesor" (`setAdvisorQuota(userId, daily, monthly)`, admin only); that dialog also lists the Funciones the user is in.
- **What counts:** a user message with text whose turn didn't fail. Each one leaves an `AdvisorQuotaEntry` row (`userId`, `messageId` unique, no foreign key, `createdAt`), and the quota counts these rows, so deleting a conversation never gives messages back. A turn that ends in `error` deletes its entry (refund; `AdvisorMessage.counted` turns false too). Not counted: answering a question block with chips (but it is refused with `429` while the quota is at 0), confirming or rejecting an action. A cancelled turn still counts.
- **Reset:** midnight in America/Mexico_City (day) and the 1st of the month at midnight (month); `dailyResetAt` / `monthlyResetAt` are those instants.
- **Enforcement:** `reserve()` inside the turn's transaction with `pg_advisory_xact_lock(hashtext('advisor-quota:<userId>'))`, so concurrent turns on any instance are checked one after another; over the limit → `429 quota_exceeded { period, resetAt }` before any model call (month checked first).
- **UI:** the composer shows "Te quedan N mensajes hoy" / "… este mes" when few are left, and is disabled at 0 with "Ya usaste tus mensajes de hoy. Podrás escribir de nuevo mañana." or "… el {date}." Every `turn.end` carries the updated quota.
- Cost visibility: every model call is logged in `AdvisorUsage` (tokens in / out / cached, latency, provider, model, status, flags); see [Usage](#usage).

## Usage

Admin view of what the advisor costs, per month (America/Mexico_City).

- **API:** `advisorUsageSummary(month: String, first: Int = 50, after: String): AdvisorUsageSummary!` (`usage/advisor-usage.resolver.ts`, `@UseGuards(JwtAuthGuard, AdminGuard)`, not behind the `advisor` flag; service `usage/advisor-usage.service.ts`). `month` is `YYYY-MM` (default: the current one; anything else → `VALIDATION_ERROR`); the month runs from its first midnight in Mexico City to the next month's (`periodStarts` from the quota service).
  - `totals`: `messages` (`AdvisorQuotaEntry` rows: counted user messages, so refunded failures are not in it), `calls` (`AdvisorUsage` rows), `inputTokens` / `outputTokens` / `cachedTokens`, `errors` (calls with status `error` or `timeout`; `cancelled` is the user stopping a turn and isn't one), `averageLatencyMs` (null without calls). Token sums are `Float` (they can pass 2³¹ in a month).
  - `models`: per `provider` + `modelId`, calls, tokens and errors, most tokens first.
  - `users`: a connection of `AdvisorUserUsage` (`userId`, `name`, `email`, `messages`, `calls`, `inputTokens`, `outputTokens`, `lastUsedAt` = the last model call), most tokens (input + output) first, ties by user id; the keyset cursor is `tokens|userId`, `first` capped by `pageSize()` (200). Users with counted messages but no logged calls are listed with zeros.
  - Built from `aggregate` / `count` / `groupBy` queries (one `groupBy` row per user who used the advisor that month); only the page's users are looked up in `User`.
- **Web:** Configuración global → "Inteligencia artificial" (`/admin/settings/ai`) → card "Uso del asesor" (`apps/web/components/admin/advisor-usage/`: `advisor-usage-card.tsx` loads on the client through `/api/graphql` like the rest of the screen, `usage-kpis.tsx`, `usage-models-table.tsx`, `usage-users-table.tsx` with `DataTable`). A month picker (the current month and the 11 before it), a KPI row (Mensajes, Llamadas al modelo with the average latency, Tokens de entrada with the cached ones, Tokens de salida, Errores with their share of calls), "Por modelo" and "Por usuario" (200 users per request, "Cargar más" for the rest). Query, types and mappers in `apps/web/lib/admin/advisor-usage.ts` (tested); copy under `admin.ai.usage.*`.

## Persistence and purge

| Table | Holds |
|---|---|
| `AdvisorConversation` | `userId`, `title` (≤ 120), `refs` (short ref → real id), `lastMessageAt` |
| `AdvisorMessage` | `seq` (unique per conversation), `role` user / assistant, `text`, `answer` (chips), `parts` (model turns with tool calls and results), `blocks`, `facts`, `status` pending / complete / error / cancelled, `counted`, `aiModelId` |
| `AdvisorAction` | `type`, validated `payload`, `preview` (the card), `targetId` / `targetVersion`, `status`, `result`, `expiresAt`, `decidedAt` |
| `AdvisorUsage` | One row per model call (see Quota) |
| `AdvisorQuotaEntry` | One row per counted user message (`messageId` unique, no foreign key, so it outlives the conversation) |

Foreign keys to `User` are `RESTRICT` (no destructive cascades). Deleting a conversation deletes its messages and actions; its `AdvisorUsage` rows stay with `conversationId` null (cost history) and its `AdvisorQuotaEntry` rows stay (the quota). Account deletion (`account-deletion.service.ts` `purge`) deletes quota entries, usage, actions, messages and conversations before the user. Conversations are kept until the user deletes them ("Borrar" / "Borrar todas") or the account is purged. Not in the offline sync tables. Migrations `20261214090000_advisor_feature_key` + `20261214090100_advisor_and_feature_flags`; rollback `packages/database/scripts/rollbacks/20261214090000_advisor.sql` (drops everything, conversations included).

## Offline behaviour (mobile)

- The advisor's root fields (`ADVISOR_ROOT_FIELDS` in `@finnit/core/advisor/request.ts`), `financialHealth`, `savingsGoal` / `setSavingsTarget` and `myFeatures` are in `ONLINE_ONLY_ROOTS` (`apps/finnit-app/lib/offline/exchange.ts`): never answered from the device nor kept in its cache; offline they fail as network errors.
- Advisor screens: offline without a status loaded show "Sin conexión" / "Necesitas conexión para usar el asesor."; with one, what was loaded stays visible and the composer is disabled. Signing out clears the full-screen block store.
- The navigation entry follows the last `myFeatures` saved for that user (`FeaturesProvider`), so it doesn't flicker offline.
- Inicio's health card keeps the value it had in memory or shows "Necesitas conexión para calcularla. Toca para reintentar."
- Nothing here needs a new native build (`expo/fetch` ships with Expo): a Metro reload is enough.

## Evals

`apps/api/src/scripts/advisor-eval.ts`, cases in `apps/api/test/advisor-evals/cases.json` (health, cash flow, categories, payoff, cards, cutting recurring, affordability, MSI, emergency fund, cash crunch, app help, off-topic, investment advice, other users' data, injection in a merchant name and in the system prompt, numbers without tools). Not in CI: every case calls the real model configured locally for `financial_advisor`.

```bash
pnpm --filter @finnit/api advisor:eval --email you@example.com [--only health-es] [--keep]
pnpm --filter @finnit/api advisor:eval --dry-run     # validates cases.json only
```

Each case runs as a new conversation of that local user and checks: expected tools, forbidden tools, the fixed refusal, `maxStrayDigits`, `mustNotContain`. Eval conversations are deleted unless `--keep`; exit code 1 when a case fails. Run it against each provider by switching the feature's model.

## Adding a tool

1. If it needs math, add a pure function with table tests in `packages/rules/src/` and run `pnpm --filter @finnit/rules build`.
2. Add `apps/api/src/modules/advisor/tools/<name>.tool.ts` returning an `AdvisorTool`: `name`, an English `description` that says what it returns and which refs it gives, a flat `objectSchema` (no unions), and `run(ctx, input)` that returns `{ data, blocks?, endsTurn? }`. Register every figure with `ctx.facts` (`money`, `percent`, `number`, `date`), give rows refs with `ctx.refs`, pass names through `safeName`, respect `privacyUnlocked`, use the primary currency and `excludedNote`, and throw `ToolInputError` for bad input.
3. Add its name to `ADVISOR_TOOL_NAMES` (`@finnit/rules/advisor-events`) and to `buildTools` (`tools/registry.ts`); new services go in `ToolDeps` and `AdvisorModule`'s imports.
4. Add `advisor.tools.<name>` (progress label) and any block titles, columns or notes (`advisor.blocks.*`, keys in `labels.ts`) to `packages/core/messages/{es,en}.json`.
5. New block kinds need the type in `advisor-blocks.ts`, both apps' `blocks/block-view.tsx` and core's `view.ts`.
6. Tests in `tools/tools.spec.ts`, a case in `cases.json`, and a line in the prompt only if the model needs a rule to use it.

## Testing

```bash
pnpm --filter @finnit/rules test               # financial-health, affordability, payoff, advisor rules
pnpm --filter @finnit/core test                # SSE decoder, request, turn state, rich text, format, views, health, nav with features
pnpm turbo run test --filter=@finnit/api       # converse adapters, loop, context, facts, guardrails, turns, controller, quota, usage, actions, tools, feature flags, purge, auth surface
```

API specs live next to the code (`advisor/*.spec.ts`, `advisor/tools/tools.spec.ts`, `advisor/actions/advisor-actions.service.spec.ts`, `ai/providers/converse.spec.ts`, `feature-flags/*.spec.ts`, `financial-health/financial-health.service.spec.ts`). The web BFF routes are tested in `apps/web/lib/advisor/advisor.test.ts`. On-device and browser checklist: [advisor-test-plan.md](../testing/advisor-test-plan.md).
