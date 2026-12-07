# Entry suggestions

How the expense and income form ("Nuevo movimiento", web and mobile) fills category, account and "Es el pago de…" from the name the user types.

## Form order

Amount → name/concept → category → account → date → note → attachment (web) → "Avanzado" ("Es el pago de…"). The name comes right after the amount so the rest can be suggested from it.

## Internal endpoint: `suggestEntryFields`

GraphQL, JWT: an app endpoint, not part of the developer API. Resolver and service in `apps/api/src/modules/categorization/` (`entry-suggestion.resolver.ts`, `entry-suggestion.service.ts`, `entry-category.ts`). Nothing is saved.

```graphql
query {
  suggestEntryFields(input: { name: "Netflix", amount: 219, type: expense, date: "2026-12-06", useAi: false }) {
    categoryId
    categorySource   # EntryCategorySource: rule | alias | history | ai
    accountId
    accountSource    # EntryAccountSource: history
    payment { occurrenceId expenseId dueDate name amount }   # EntryPaymentSuggestion
  }
}
```

- **Input** `SuggestEntryFieldsInput`: `name: String!` (what's typed so far), `amount: Float`, `type: TransactionType!` (`expense` or `income`; anything else is a validation error), `date: String` (`YYYY-MM-DD`, today by default), `useAi: Boolean = false`.
- **Output** `EntryFieldsSuggestion`: every field is nullable. A part that fails comes back null; the query never fails because of a suggestion.

### Category

`categoryForName` (`entry-category.ts`) tries these in order and stops at the first that gives a category the user can pick:

1. **rule**: the learned merchant rule with the same merchant key.
2. **alias**: an automatic name whose pattern matches the name (checked in Postgres, regular expressions included), else an automatic name whose shown name equals the typed name.
3. **history**: a clear favourite among the user's own categorizations of the same merchant in the last 365 days (cancelled movements excluded). It counts as clear when there's only one category, or with at least 2 movements and 60 % or more in one category. "Same merchant" means the same key or, for keys of 4 characters or more, keys starting with it.
4. **ai**: only with `useAi: true` and nothing found above. One call through the existing transaction-categorization AI feature (its model and its switch in Configuración global). AI off, no model, a timeout or an error give null. Limit: 12 AI calls per user per minute (in memory).

`CategoriesService.suggestCategoryForMerchant` runs on the same chain. That changed its behaviour: it used to return the most common category among movements containing the name's first word. The suggestions in statement-import reconciliation use it too.

### Account

The open account used most with that merchant in the last 180 days, among movements of the same type (expense or income) that weren't cancelled. A tie goes to the most recently used one.

### Payment (expenses only)

A pending scheduled payment (recurring or loan) the expense may be paying, taken from the same set the form can pay ("Es el pago de…"):

- API: `RecurringExpensesService.upcomingPayments` within ±10 days of `date` (real occurrence ids).
- With an amount: `doubtfulOccurrenceMatches` from `@finnit/rules/statement-matching` (clear matches included).
- Without an amount: the payment with the closest due date whose name or bank pattern appears in the typed text.
- The currency isn't checked.

### Shared rules and offline

- The pure rules are in `@finnit/rules/entry-suggestion` (`sameMerchant`, `favouriteCategory`, `mostUsedAccount`, `aliasCategoryFor`, `entryPaymentMatch`), used by the API and the device.
- Offline, `packages/core/src/offline/resolvers/entry-suggestion.ts` answers on the device with the local copy and its own `upcomingPayments`, so a payment may have a virtual id (`v~<expenseId>~<date>`). With `useAi` and no local category it throws `OFFLINE_UNSUPPORTED`, so with a connection the exchange sends the query to the API. The device's `suggestCategoryForMerchant` uses the same chain.
- On the device, regex and PIN-protected automatic names never match, and neither do private movements without their bank text.

Internal endpoints like this one are also browsable, with their descriptions, at the API's `/docs/internal/graphql` (admins; see [developer-api.md](./developer-api.md#online-docs)).

## In the apps

- Core `@finnit/core/new-entry/entry-suggestion`: the draft keeps `suggested` and `touched` per field. `applyEntrySuggestion(draft, suggestion, payableIds?)` fills only fields the user hasn't touched that are empty or still hold an earlier suggestion, and clears a suggestion that no longer applies. Prefills (`?pays=`, a receipt, a screenshot) count as touched. `shouldAskPayment` decides whether to ask "¿Es el pago de…?" after saving: only when nothing was proposed, undone or chosen.
- `useEntrySuggestion` (`components/new-entry/entry-form/use-entry-suggestion.ts` in each app) asks the history 400 ms after typing stops. When that gives no category and there's a connection, it asks again with `useAi: true` at 800 ms. Answers for an older name are dropped.
- The form lives in `components/new-entry/entry-form/` in each app (`entry-form.tsx`, `use-entry-suggestion.ts`, `fields/`).
- Copy (es):
  - under a suggested category: "Sugerida según tus movimientos anteriores." or, from AI, "Sugerida por IA: revísala antes de guardar.";
  - under a suggested account: "Sugerida: la que más usas con este comercio.";
  - the payment line under the name: "Parece el pago de {payment}", with "No es este pago" to undo it.

## Known gap

`transactions.service.ts` still has its own, simpler category guess for a movement created without a category; it doesn't use `categoryForName` yet.
