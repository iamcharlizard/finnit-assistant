# Mobile app test checklist

What to test in the app since commit `75ff451` (#42), with what arrived in:
- **#43**: Pagos screen, record/link/mark paid, reconciliation and the calendar on Inicio;
- **#45**: install scripts, fixes and menus;
- **#46**: resetting local data on install.

What depends on offline mode has its own plan: [offline-test-plan.md](./offline-test-plan.md) (blocks 19–23).

## Before starting

- Debug talks to the API in `.env.development` (**testing** today). Testing must have #43 deployed, with migration `20261205090000_recurring_reconciliation`.
- Install with `pnpm app:install` → iOS → Debug → Device and answer **"Yes, start clean"** (it tests #46 and starts with clean data). Then `pnpm start` and open the app from its development screen.
- Full install steps: [apps/finnit-app/README.md](../../apps/finnit-app/README.md).

## 1. Install and launch (#45, #46)

- [ ] `pnpm app:install` asks: operating system → build → where. With Debug it does **not** ask for the environment and says which API `.env.development` points to. At the end it asks whether to reset local data.
- [ ] With "Yes, start clean": on opening, it asks for login and downloads everything again.
- [ ] Closing and opening the app again doesn't ask for login again.
- [ ] `pnpm start` asks whether Debug is installed. If you answer "No", it gives you the command to install it and doesn't start.
- [ ] The terminal no longer shows the web version's errors (`wa-sqlite.wasm`, `react-dom-server`, `@expo/ui`) nor `forward() must only be called once`.
- [ ] Release:
  - run `LANG=en_US.UTF-8 pnpm prebuild` and then `pnpm app:install` → Release → production;
  - the app opens from its icon, without `pnpm start`;
  - it shows production data.

## 2. Inicio (#43)

- [ ] After recording an expense or income, Inicio's balance changes without pulling to refresh.
- [ ] "Próximos pagos" has the **Lista / Calendario** switch, and the app remembers the choice when reopened.
- [ ] In Calendario:
  - tapping a day shows its payments;
  - "Mostrar el mes" goes back to the month view;
  - the arrows change the month.
- [ ] Tapping a payment in the calendar opens that day in **Pagos**.

## 3. Pull to refresh (#43, #45)

- [ ] When it finishes, on any screen, a notice shows: "Actualizado", "Sin conexión", "sigue en segundo plano" or an error.
- [ ] In **Cuentas y tarjetas**, the logo goes away when done and doesn't stay over the cards.
- [ ] In **Historial**, the logo never lasts more than ~12 s even if loading takes longer.
- [ ] In airplane mode the offline notice shows.

## 4. Pagos screen (#43)

- [ ] The menu says **Pagos**. Old links to Recurrentes and Calendario lead here.
- [ ] It has the tabs **Pagos · Recurrentes · Sugeridos · Resumen**.
- [ ] **Pagos**:
  - [ ] the month's calendar folds;
  - [ ] by default it shows only pending ones, sorted by date;
  - [ ] "Mostrar pagados" adds the paid ones;
  - [ ] search and the type and account filters work.
- [ ] **Recurrentes**:
  - [ ] each recurring expense has ⋮ with edit, pause, delete and view detail;
  - [ ] a new one can be created.
- [ ] **Editing a recurring expense**: name, frequency, amount, account, category and the **original amount and currency** (for example, USD) can be changed.
- [ ] **Recurring expense detail**: shows its data, the chart of what was charged per month and the upcoming payments.
- [ ] **Sugeridos** works as before.
- [ ] **Resumen** shows its charts, with account and type filters.
- [ ] At the end of **Análisis** the recurring payments section shows (essentials and by category).

## 5. Mark paid (#43)

- [ ] "Marcar pagado" opens three options.
- [ ] **Record the expense**:
  - [ ] opens the form with the "Pago de Netflix · fecha" band and the data prefilled;
  - [ ] on saving, the expense shows in Historial and the payment is paid and linked.
- [ ] **Link to an existing expense**: shows the search with candidates. On picking one, the payment is paid with that expense.
- [ ] **Only mark**: asks for confirmation with the warning that no expense will be recorded. The payment stays as "paid without expense".
- [ ] A loan payment doesn't offer "Solo marcar".
- [ ] General expense form → "Avanzado" → **"Es el pago de…"**:
  - [ ] lists recurring and loan payments;
  - [ ] picking one fills the empty fields;
  - [ ] on saving, the payment is paid (for a loan, as a payment of the debt).
- [ ] Repeat the three options in airplane mode. When the connection comes back, they upload without errors.

## 6. Pending reconciliation (#43)

- [ ] A payment paid without an expense shows **Sin gasto ligado** and the link action.
- [ ] An overdue payment on a manual account (no bank) shows **Por registrar**.
- [ ] **Coincidencia por confirmar** shows after a bank sync with a doubtful charge. While sync is turned off in production it doesn't show.
  - [ ] Confirming links the charge.
  - [ ] Dismissing removes the suggestion.
- [ ] Saving by hand an expense that looks like a pending payment asks **"¿Es el pago de…?"** before closing the form. Also in airplane mode.

## 7. History and movements (#45)

- [ ] Movement and transfer cards **have no ⋮**.
- [ ] Tapping a card opens the detail with all its actions.
- [ ] In a transfer, tapping a side opens its detail. In compact mode, tapping the card opens the outgoing side.
- [ ] A transfer side's detail has **"Eliminar transferencia"**. It asks for confirmation, closes the detail and reloads the history.
- [ ] "Eliminar" (for the movement) still works separately.

## 8. Account detail (#45)

- [ ] A debit or cash account no longer shows the movement list.
- [ ] The **"Ver movimientos"** button (under Saldo and Balance previsto) opens Historial filtered by that account.
- [ ] Credit cards keep their Movimientos tab.
- [ ] Recording an expense on an account changes its balance on the phone.

## 9. Switching environments (#45, #46)

- [ ] Install Finnit Beta (Release) with `.env.preview` pointing at production and sign in. Then point `.env.preview` at testing and install it again **without** resetting the data:
  - [ ] it downloads its own copy, with testing's balances;
  - [ ] an expense recorded there moves the balance on the phone and only shows in testing.
- [ ] Pointing `.env.preview` back at production and installing again, it has production's data and the testing expense doesn't show.

## 10. Changing a movement's account (branch `fix/edit-movement-account`)

- [ ] On an expense or income recorded by hand, "Editar" shows **Cuenta**. Picking another account warns that it leaves one and enters the other.
- [ ] On saving, the old account's balance goes up (or down, for an income), the new one's changes the other way, and the movement shows in the new account.
- [ ] With an account in another currency, it warns that the movement will be in that currency with the same amount, and the Monto field shows that currency.
- [ ] A bank movement, a transfer or an adjustment do **not** show Cuenta.
- [ ] A card installment purchase, when moved to another account, shows the error "pertenece a su tarjeta".
- [ ] A linked recurring or loan payment moves and stays linked.
- [ ] The same in airplane mode: shows right away and uploads when the connection comes back.
- [ ] On the web, the movement's "Editar" dialog does the same.

## 11. Credit card and Efectivo (branch `feat/card-periods-cash-neutral`)

- [ ] The **Efectivo** card shows in a neutral tone (the theme's gray) in light and dark and in each palette, never purple. On the web, editing it doesn't show "Diseño".
- [ ] In a credit card's detail, scrolling up, the card and its subtitle go away and the tabs stay fixed under the header; releasing near the top, the screen settles with the whole card or without it.
- [ ] Summary: Límite de crédito next to Balance previsto, and Fecha de corte next to Fecha de pago; the amounts fit (they shrink if needed).
- [ ] The tab is called **Periodos**: period chips and their summary, without the "Por periodo / Por mes" switch.
- [ ] "Movimientos del periodo" opens a new screen with the period's summary, its figures and its movements.
- [ ] In a closed period (e.g. Oct 17 – Nov 16) **"Pagos a este periodo"** shows the payments made after the cut-off up to the payment date (e.g. the one on Dec 1), and their total equals the summary's "Pagado".
- [ ] In the current period those payments no longer show; a note says payments up to the previous payment date pay the previous period.

## 12. Widget (#43)

- [ ] Tapping the "Calendario y pagos" widget opens **Pagos** (not the old calendar route).

## 13. Sessions and test pushes (branch `feat/dev-api-and-docs`)

The testing API needs migration `20261210090000_sessions_api_keys_push_device_info`. A Metro reload is enough (no new native libraries); pushes need a real iPhone.

- [ ] Already signed in before the update: the app keeps working without asking for login (its next token refresh creates a session).
- [ ] On the web, Ajustes → "Desarrolladores" lists the phone's session (name, app version, last seen) with the phone under it (name, model, iOS version, app version).
- [ ] "Enviar prueba" on that phone: the push arrives at once, also between 22:00 and 09:00 and with every group off in Ajustes → "Notificaciones". Tapping it just opens the app.
- [ ] "Enviar prueba a todos" reaches every signed-in phone.
- [ ] Create an API key with `me:read` and `push:test`, then `curl -H "Authorization: Bearer fk_test_…" <API>/v1/me` lists the sessions and phones (no tokens); `curl -X POST … <API>/v1/push/test` makes the push arrive.
- [ ] A key without `push:test` gets `403`; a revoked key gets `401`.
- [ ] "Cerrar sesión" on the phone's session from the web: the app asks for login on its next request, and that phone no longer gets the test push.
- [ ] Signing out in the app removes its session from the web's list.
- [ ] `<API>/docs` asks for an email and password; with a user's it shows the index and `/docs/client`; `/docs/internal` only opens for an admin.

## 14. Card detail and new movement form (branch `feat/app-cards-and-entry-form`)

A Metro reload is enough (no new native libraries).

- [ ] A credit card's detail has **"Pagar tarjeta"** and **"Editar"** at the top, instead of the subtitle line. "Pagar tarjeta" opens Nuevo movimiento (transfer to the card) with the closed unpaid period with the nearest due date, else the latest overdue one, else the running period with what it has so far; a card without cut-off and payment days opens a plain transfer to it.
- [ ] "Efectivo" has no "Editar"; other accounts do.
- [ ] "Editar" opens one sheet: display name, design (swatches, a hex color, gradient), credit limit (also on a bank-linked card: the available credit then uses it), cut-off and payment days and rate; a manual account also shows bank and last digits. "Archivar" / "Desarchivar" asks first. Saving updates the card, the list and the widget.
- [ ] The same edit in airplane mode: shows right away and uploads when the connection comes back.
- [ ] In Periodos, the period card no longer lists the installment purchases nor has "Pagar tarjeta"; **"Ir a detalles del periodo"** opens the period's detail.
- [ ] The period's detail has a compact summary with "Pagar este periodo" and the tabs "Movimientos", "Pagos al periodo" and "Pagos a meses" (fixed under the header; each purchase opens its loan); in the open period, "Pagos al periodo" says payments made after the cut-off will show there.
- [ ] On the web, the same: "Pagar tarjeta" and "Editar" at the top of the account ("Editar" no longer in the "…" menu), and `/accounts/<id>/periods/<date>` with the three tabs. "Efectivo" has no "Editar"; its "Incluir en el saldo total" switch is in its detail.
- [ ] Nuevo movimiento (expense): the name comes right after the amount. Typing "Netflix" fills category ("Sugerida según tus movimientos anteriores."), account ("Sugerida: la que más usas con este comercio.") and, if a Netflix payment is due within ~10 days, shows "Parece el pago de …" under the name; "No es este pago" undoes it.
- [ ] Changing the account by hand and typing another name doesn't change the account again.
- [ ] A name with no history, online: after a longer pause, the category comes with "Sugerida por IA: revísala antes de guardar." (only if the categorization AI is on in Configuración global).
- [ ] In airplane mode, the history suggestions still show; no AI.
- [ ] Coming from "Marcar pagado" (`?pays=`), a receipt or a screenshot, the prefilled fields are never replaced.
- [ ] After saving an expense where a payment was proposed or undone, "¿Es el pago de…?" doesn't ask again; with nothing proposed, it still asks when it looks like a pending payment.

## 15. Personal loans: deadlines and paying a lender (branch `feat/personal-loan-payments`)

A Metro reload is enough (no new native libraries). The API must have migration `20261212090000_personal_loan_deadlines_and_lender_payments` (testing, or `pnpm dev:local`).

- [ ] Nueva deuda → Personal asks **"¿Cómo te prestó?"** and **"¿Cuándo hay que pagarlo?"** with "Sin fecha límite", "En una fecha" and "A meses"; "A meses" only with "Su tarjeta de crédito" ("A meses solo con su tarjeta de crédito.").
- [ ] Create "Oscar" with $2,000 **"Sin fecha límite"** ("No te avisaremos de ningún vencimiento."). In the loan, **"Agregar dinero"** $1,000 **"En una fecha"** (the 15th of next month; with their card the field says "Fecha límite de pago de su tarjeta"), and a "Lavadora" purchase with their card **"A meses"**: 6 months, "Día de pago de su tarjeta" 2, "Primer mes" next month. The preview reads "6 pagos de … del … al …".
- [ ] A payment day of 31 falls on the last day of shorter months (e.g. Feb 28).
- [ ] The dated debts show in Pagos on their dates; the undated $2,000 doesn't.
- [ ] **"Registrar pago"** in the loan opens **"Pagar a Oscar"** with "Te falta $…" (everything owed to Oscar, also his other personal loans), grouped by loan: each row with its date or "Sin fecha límite", the concept ("Lavadora 01/06") and "Falta $X".
- [ ] Pay $3,000 ticking the first "Lavadora" installment: "Sobran $X. ¿A qué pago lo aplicamos?" asks for a payment; pick the $1,000 one → it shows its resulting bar. If the leftover doesn't fit there, it asks for another ("Aún sobran …").
- [ ] Save: one expense in Movimientos ("Pago a Oscar"), the paid installment drops from the list, and the receiving debt shows **"Pagado $X de $1,000"** with a bar in the loan's table, in Pagos and the next time the sheet opens.
- [ ] Pay less than the ticked items: "Faltan $X: el último pago marcado queda pagado en parte."; the last one stays partly paid.
- [ ] Pay without ticking anything: "Se abona al saldo, empezando por lo más antiguo." — it fills the oldest dated debt first, undated last.
- [ ] An amount above what's owed is rejected ("Es más de lo que debes (…).").
- [ ] With two personal loans from Oscar, one payment ticking items of both: one expense, both loans' balances go down.
- [ ] In Pagos, tapping a personal loan's payment opens "Pagar a Oscar" with that payment ticked (not only the loan's screen).
- [ ] The same payment in airplane mode: shows right away and uploads when the connection comes back (one movement, same split).
- [ ] Reminders: a debt due tomorrow gets "Oscar: mañana vence tu pago" (07:00), and on the day "Oscar: hoy vence tu pago" (also as a push if "Pagos" is on); never twice.
- [ ] The day after its due date, an unpaid one shows as overdue ("Vencido") in Pagos and in the sheet.
- [ ] On the web, the same: the loan and "Agregar dinero" dialogs, "Pagar a Oscar" from the loan, the debt list and Pagos, the bars.
- [ ] Pagos → "Marcar pagado" on a personal-loan payment asks "Registrar pago" or "Ligar un gasto que ya registré" (no "Solo marcar").
- [ ] "Ligar gasto" with an expense of exactly what that payment owes: linked at once. With another amount: "Pagar a Oscar" opens with that expense (amount fixed, "Ligar gasto"), pick where the difference goes; also from the loan detail and from the movement's "Ligar a préstamo".
- [ ] New expense with "Es el pago de…" a personal-loan payment: exact amount saves it; another amount closes the form and opens "Pagar a Oscar" filled in, saving nothing until confirmed there.
- [ ] "Reabrir" a paid (or part-paid) payment in the loan detail or Pagos: the sheet shows the money it frees and the other open payments; pick one (or none: oldest first) → that payment shows the money, the reopened one is open again, the movement and the total owed to Oscar don't change.
- [ ] The movement of a payment that covered two of Oscar's loans shows "Pago a Oscar" with both loans, their amounts and rows ("Lavadora 02/06 · $458.33"); tapping one opens that loan.
- [ ] With money left and no payment picked, "Registrar pago" highlights and scrolls to the picker.

## 16. Loan detail: paid amounts and payment tabs (branch `feat/loan-paid-charges-and-payment-tabs`)

A Metro reload is enough (no native changes).

- [ ] A personal loan with one amount fully paid and one partly paid: in "Préstamos", the paid one is hidden; "Mostrar pagados (1)" shows it with "Pagado", a full bar and dimmed.
- [ ] The partly paid one shows "Falta $X" and its bar, also when it is a single payment without a schedule.
- [ ] With every amount paid and the switch off, the tab says everything is paid and how to see it.
- [ ] Personal loan tabs: Detalles · Préstamos · Pagos; inside "Pagos", "Programados | Registrados" (only "Registrados"' content when the loan has no schedule).
- [ ] Bank loans and purchase financing: the last tab says "Registrados".
- [ ] Web: personal loans have "Programados" and "Registrados" as separate tabs; others show "Registrados"; an old `?tab=payments` link opens "Registrados".

## What isn't visible in the app

- The API no longer corrects a connected account's balance with an old bank balance (#45). It can be tested when bank sync is turned on again in production.
