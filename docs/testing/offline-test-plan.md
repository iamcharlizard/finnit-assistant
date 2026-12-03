# Offline mode tests (branch `feat/offline-sync`)

A list to test on the phone, in order: each block assumes the previous one passed. Tick each box when confirmed. If something fails, note the step number and what you saw (and, if any, what Metro's console says with `[offline]`).

**Conventions**
- **Offline** = airplane mode (with Wi-Fi off too).
- **Cloud** = the cloud button in the header; **sheet** = the sheet it opens.
- "Matches the web" = open the same screen on the web (online) and compare figures.

---

## 0. Setup

- [ ] This branch's API running, with migrations `20261130090000_offline_sync` and `20261201090000_import_ready_notification` applied (`pnpm turbo run db:migrate:deploy --filter=@finnit/database`).
- [ ] `pnpm --filter @finnit/rules build` before starting the API.
- [ ] This branch's web running (to compare and for step 13).
- [ ] App: `npx expo prebuild --clean` and then `pnpm app:install --os ios --debug --device` (new native modules: `expo-sqlite` with SQLCipher, NetInfo, `expo-crypto`, `expo-file-system`).
- [ ] A test user with varied data: several accounts (a credit card with cut-off and payment days), movements from several months, a recurring payment, a loan with a schedule, a budget for the month, a goal, an automatic name and, if possible, a bank connection.
- [ ] For conflicts (step 12): a second device or simulator with the same user, or the web.

## 1. First download

- [ ] 1.1 Sign in online. The app works normally while it downloads (browse Inicio and Historial).
- [ ] 1.2 Open the cloud during the download: it shows the percentage. Note how long it took: ______.
- [ ] 1.3 When done, the cloud disappears (online and nothing pending).
- [ ] 1.4 Close and reopen the app online: it doesn't download everything again (goes straight in).

## 2. Indicator and sheet

- [ ] 2.1 Turn on airplane mode: the crossed-out cloud shows.
- [ ] 2.2 The sheet says "Sin conexión", the time of the last sync and "Sincronizar ahora" disabled with its reason.
- [ ] 2.3 Turn off airplane mode: the cloud goes away on its own in a few seconds.

## 3. Reading offline (every screen)

In airplane mode, open each screen. None should stay blank or show an error.

- [ ] 3.1 Inicio: balances, month totals, daily flow, comparison with last month, upcoming payments, budget card.
- [ ] 3.2 Historial (with filters and "Por clasificar"), and a movement's detail.
- [ ] 3.3 Cuentas y tarjetas, and an account's detail (day-by-day balance). On the card: periods, what's owed at the cut-off, payment without interest, credit use.
- [ ] 3.4 Recurrentes and Calendario, also months ahead (more than 2 months).
- [ ] 3.5 Deudas and a loan's detail (payment schedule).
- [ ] 3.6 Presupuestos, Metas and a goal's detail.
- [ ] 3.7 Análisis (trend and projection).
- [ ] 3.8 Configuración → Categorías and Nombres automáticos.
- [ ] 3.9 Turn off airplane mode and compare Inicio, Análisis, a card and a loan with the web: **they match**.

## 4. Movements and accounts offline

In airplane mode:

- [ ] 4.1 Create an expense and an income: they show right away in Historial and the account's balance changes.
- [ ] 4.2 An expense with a merchant that has an automatic name: it shows with that name already (and its rule's category, if any).
- [ ] 4.3 Edit a movement (amount, category, note), change its name and privacy.
- [ ] 4.4 Delete a movement: it disappears and the balance is corrected.
- [ ] 4.5 Make a transfer between two accounts: it shows in both.
- [ ] 4.6 Make a transfer for more than the source account has: the app rejects it with the same message as online.
- [ ] 4.7 Create a new account and record an expense on it (both offline).
- [ ] 4.8 The cloud shows the number of changes and the sheet lists them with their time.
- [ ] 4.9 Turn off airplane mode: in seconds the list is empty and the web shows everything the same (balances included).

## 5. Recurring payments offline

- [ ] 5.1 Mark as paid a payment this month and one 3 or more months ahead (that the server hasn't generated yet).
- [ ] 5.2 Skip one and reopen another.
- [ ] 5.3 Create a new recurring payment, edit it and pause it.
- [ ] 5.4 Online: on the web, the payments are the same (including the one 3 months ahead, on its date).

## 6. Debts offline

- [ ] 6.1 Record a loan payment: the expense is created, the account's balance goes down and the installment is paid.
- [ ] 6.2 A payment larger than what's owed: it's rejected.
- [ ] 6.3 Move a payment to another day.
- [ ] 6.4 Create an "Otra deuda" debt and a new loan: the loan shows with the basics and the sheet says "se completa al sincronizar".
- [ ] 6.5 Online: the new loan now has its full schedule and the web matches.

## 7. Budgets and goals offline

- [ ] 7.1 Create next month's budget, edit its limits and delete a test one.
- [ ] 7.2 Create a goal with a first contribution, add another contribution and remove one.
- [ ] 7.3 Online: the web shows the same (the goal's saved amount included).

## 8. Categories, contacts and automatic names offline

- [ ] 8.1 Create a category, rename it, hide it and show it.
- [ ] 8.2 Delete a category in use, moving what it has to another.
- [ ] 8.3 Create a contact (from a personal loan) and again with the same name in different case: it isn't duplicated.
- [ ] 8.4 Create an automatic name: matching movements take it right away. Delete it: it's removed from them.
- [ ] 8.5 Online: the category's new name is translated and matching private movements take their automatic name.

## 9. Cards and suggestions offline

- [ ] 9.1 Record an expense on the card: the current period and credit use change right away.
- [ ] 9.2 Resolve a transfer suggestion with "No es transferencia" and another with "Fue a mi cuenta": they disappear.
- [ ] 9.3 Online: the "Fue a mi cuenta" one is converted into a transfer.

## 10. Queued files

In airplane mode:

- [ ] 10.1 Scan a receipt: it says "Guardamos tu ticket". The sheet shows it under "Archivos" as "Esperando conexión".
- [ ] 10.2 Import a screenshot of the banking app: it's queued the same way.
- [ ] 10.3 Upload a statement: it shows in the list as "Esperando conexión".
- [ ] 10.4 Create a movement and attach a photo (all offline): the attachment says "Esperando conexión".
- [ ] 10.5 Turn off airplane mode: they upload on their own. The notifications "Tu ticket está listo" and "Tu captura está lista" arrive; tapping them opens the review. Confirm the receipt's expense.
- [ ] 10.6 In the sheet, the receipt and the screenshot disappear when confirmed; the statement follows its normal flow; the attachment shows on the movement.
- [ ] 10.7 No file was duplicated (one receipt, one attachment).
- [ ] 10.8 Close the app halfway through an upload and reopen it: the file uploads (it doesn't stay at "Subiendo…").

## 11. Session

- [ ] 11.1 With pending changes (airplane mode), sign out: it asks "Tienes N cambios sin subir".
- [ ] 11.2 "Cerrar sesión de todos modos", sign in again with the same account and turn off airplane mode: the changes upload.
- [ ] 11.3 Online with pending changes: "Sincronizar y cerrar sesión" uploads everything and signs out.
- [ ] 11.4 "Cerrar sesión y borrar los cambios": asks to confirm; when signing in again, those changes are gone and the app downloads everything again.
- [ ] 11.5 With account A's pending changes, sign in with account B: B sees nothing of A. Back to A: its pending changes are still there and upload.
- [ ] 11.6 Open the app offline with a session: it opens with the last data.

## 12. Conflicts between two devices

Device 1 (phone) and device 2 (another phone, a simulator or the web):

- [ ] 12.1 **Edit vs edit:** with the phone in airplane mode, change a movement's amount; on the other device change its category. Turn off airplane mode: the conflict shows in the sheet (it asks as soon as the other device changed something the user edits, even another field), with both versions field by field and the time of each.
- [ ] 12.2 Resolve one conflict with "Conservar el mío" and another with "Conservar el del otro dispositivo": the choice stays on both devices.
- [ ] 12.3 **Delete vs edit:** on the other device, delete a movement you edited offline: it asks "Mantener eliminado" or "Restaurar editado". Try both.
- [ ] 12.4 **Edit vs delete:** delete offline something the other device edited: it asks.
- [ ] 12.5 A change that only moved something derived (a balance, after a bank sync) does **not** create a conflict.

## 13. Conflict dialog on the web

- [ ] 13.1 On the web, open the edit dialog of a recurring payment; while it's open, change that payment from the phone. Save on the web: "Esto cambió en otro dispositivo" shows with yours and the current one.
- [ ] 13.2 "Guardar el mío": it saves. Repeat and pick "Usar lo de ahora": it closes and the page shows the phone's version.
- [ ] 13.3 Delete something from the phone with its edit dialog open on the web: on saving it says "Ya no existe".
- [ ] 13.4 Repeat 13.1 with a goal, a category and a movement.

## 14. Background sync

- [ ] 14.1 In airplane mode, make a change. Close the app (leave it in the background, without force-quitting), turn off airplane mode and wait. The system decides when it runs (on iOS it can be hours); check the web now and then.
- [ ] 14.2 On the iOS simulator it can be forced from Xcode: pause the app and in the LLDB console run `e -l objc -- (void)[[BGTaskScheduler sharedScheduler] _simulateLaunchForTaskWithIdentifier:@"com.expo.modules.backgroundtask.processing"]` (the identifier `expo-background-task` uses; if it doesn't respond, check the generated `Info.plist`). When resumed, the change reaches the web.
- [ ] 14.3 On Android: with the app closed, the change arrives in about 15 minutes.

## 15. Privacy and security

- [ ] 15.1 On the simulator, find the file: `xcrun simctl get_app_container booted com.karlhub.finnitapp data`, folder `Documents/SQLite`. Opening it with `sqlite3` without the key fails ("file is not a database"): it's encrypted.
- [ ] 15.2 A private movement offline doesn't show its original bank text on any screen.

## 16. Edge cases

- [ ] 16.1 Intermittent signal (turn airplane mode on and off several times while syncing): nothing is duplicated.
- [ ] 16.2 A change the server rejects (e.g. a transfer without balance made offline) shows in the sheet as "rechazado" with "Editar" and "Descartar".
- [ ] 16.3 A change that depends on a rejected one (an expense on an account created offline that the server didn't accept) is "bloqueado".
- [ ] 16.4 Many changes offline (about 50) upload fine and in order.

## 17. Cases from the PR review

After installing the version with the fixes, the first sync downloads everything again once (the date format changed). Pending changes are kept.

- [ ] 17.1 Have a **protected** or **private** automatic name. Offline, create an expense with another merchant (e.g. "OXXO"): it doesn't take the protected name or its category. Create or edit another automatic name offline: the history isn't renamed.
- [ ] 17.2 **Online**: convert two already recorded movements into a transfer, delete a converted transfer, delete a loan payment linked to a charge and edit a protected automatic name (with the PIN open). Everything works; before, it answered "sin conexión".
- [ ] 17.3 On the web, make private an automatic name that already has movements. Sync the phone and check the database file (as in 15.1, with the simulator's Keychain key): those movements no longer have their bank text.
- [ ] 17.4 Month budget with an expense on **day 1** and one on day 1 of the next month: offline, the spent amount counts the first and not the second (same as the web). Inicio's daily flow includes day 1.
- [ ] 17.5 Leave a conflict unresolved and make other changes to other records: those do upload. A change the server answers badly eight times shows under "Rechazados" ("No se pudo subir después de varios intentos").
- [ ] 17.6 On the web, delete a goal, an account and a recurring payment; edit them offline on the phone. On syncing, "Restaurar editado" brings them back (the goal with what it had saved). On a balance adjustment or a transfer side, the picker explains why it can't and offers "Aceptar".
- [ ] 17.7 On the web, open "Editar movimiento", create an automatic name and also change the category: it saves without asking about a conflict. Leave the tab open, edit the same movement on the phone and save on the web: now it does ask about the conflict.
- [ ] 17.8 Edit the same record twice in a row offline: on syncing both upload without a conflict.
- [ ] 17.9 With the phone **locked** (after having unlocked it once), the background sync uploads a change (forcing it as in 14.2).
- [ ] 17.10 Take a receipt and a statement offline. In `Documents/offline-files/<usuario>@<host de la API>/` of the simulator's container there are `.bin` files that don't open as an image or PDF (they're encrypted). When the connection comes back they upload and are deleted.
- [ ] 17.11 Pull to refresh in the history with a change made on the web: it shows without waiting for another sync.
- [ ] 17.12 Switch the language to English with pending changes: the sheet shows them in English.
- [ ] 17.13 Cut the first download (airplane mode halfway) and reopen: it continues where it was (the bar doesn't start from zero).
- [ ] 17.14 Sign in with another person on the same phone: the first one's copy, if it had no pending changes, is deleted; if it had, it's kept.

## 18. Each purchase's payments

- [ ] 18.1 Open an installment purchase (Kueski) online: in Compras each purchase is a card; "⋮" → "Ver pagos" lists its payments. Purchases that already existed have their payments stored (the API fills them on start) and can be edited.
- [ ] 18.2 Offline, change the amount of a pending payment: the loan's payment that day changes right away and the notice "Los pagos suman … más que el total" shows. "Actualizar el total" removes it; repeat with "Repartir entre los pendientes". On syncing they're the same on the web.
- [ ] 18.3 Move a payment to the next date with "Mover también los pagos siguientes": the others shift. Without that option it doesn't let you pick a date after the next payment.
- [ ] 18.4 Add a purchase offline: its payment list opens with the loan's dates. On syncing they aren't duplicated (same ids).
- [ ] 18.5 With edited payments, change the purchase's number of payments: the dialog warns; on saving, pending ones are recalculated and paid ones stay.
- [ ] 18.6 In Pagos, "⋮" → "Ver lo que incluye" on a payment with several purchases: lists each installment and a pending one is edited the same way.
- [ ] 18.7 Scroll in the detail: the summary goes away and the tabs stay under the header; releasing near the top, the summary shows complete or hides.
- [ ] 18.8 Edit the same payment on the web and on the phone offline: on syncing the conflict shows (date and amount).

## 19. Mark paid: record, link or only mark

- [ ] 19.1 Record an expense from Nuevo movimiento and go back to Inicio without pulling: the balance already changed. Same when paying a debt and marking a payment.
- [ ] 19.2 Pull to refresh online: the logo spins while syncing and "Actualizado" shows. In airplane mode "Sin conexión: mostrando lo guardado en el teléfono" shows.
- [ ] 19.3 Offline, in Calendario tap "Marcar pagado" → "Registrar el gasto": the form arrives with the payment's amount, account, category and merchant, the "Pago de …" band and, under Avanzado, the fixed payment. On saving, the payment is Pagado and the expense shows in the history. On syncing they're linked on the web.
- [ ] 19.4 "Ligar a un gasto que ya registré": the list shows offline (close in amount and date, first the ones that say the name); text search too. On linking, the payment is Pagado.
- [ ] 19.5 "Solo marcarlo como pagado": asks for confirmation; on confirming it's "Pagado sin gasto" with the "Ligar gasto" button, which links an expense without changing its payment date.
- [ ] 19.6 On a loan payment, "Marcar pagado" only offers record or link; recording creates the loan payment (lowers the debt's balance).
- [ ] 19.7 In Nuevo movimiento (expense) open Avanzado → "Es el pago de…" and pick a payment: it fills the empty fields without erasing what you typed. If it warns of a possible duplicate and you pick "Es este", that movement is linked to the payment.

## 20. Pending reconciliation

- [ ] 20.1 Mark a payment "Solo como pagado" and sync the bank with its charge: the payment is linked on its own (without asking) and no longer says "Sin gasto ligado".
- [ ] 20.2 A recurring expense priced in another currency (e.g. 7.99 USD) charged on a synced account: after syncing "Coincidencia por confirmar" shows with the charge and the other-currency notice. Offline, "Sí, es este" links it and "No es" dismisses it; on syncing it's the same on the web.
- [ ] 20.3 An overdue payment of a manual account without an expense says "Por registrar"; on a connected account it says "Vencido".
- [ ] 20.4 Record by hand a "Netflix" expense near its date and amount: before closing it asks "¿Es el pago de Netflix?". "Sí, ligarlo" marks it paid with that expense (also offline); "No" only saves the expense.
- [ ] 20.5 On the web, edit a recurring expense: "Se cobra en otra moneda" asks for amount and currency together; on saving it looks the same on the phone.

## 21. Pagos screen

- [ ] 21.1 Más shows "Pagos" (no longer Recurrentes or Calendario). An old link (a payment notification, the widget) opens Pagos on its day.
- [ ] 21.2 Pagos: the calendar folds and unfolds; the list shows only what's pending or to reconcile; "Mostrar pagados" adds the rest; search, type and account filter; tapping a day filters it.
- [ ] 21.3 Recurrentes: "+" creates one offline; ⋮ → Editar (also the price in another currency), Pausar, Eliminar (asks for confirmation) and Ver detalle.
- [ ] 21.4 Detail: bars for the last 12 months (gray for what was marked without an expense), total, average and upcoming payments; edit from there.
- [ ] 21.5 Resumen: the account and type filters change cards and charts.
- [ ] 21.6 Análisis ends with "Pagos recurrentes" and its questionnaire.

## 22. Calendar on Inicio

- [ ] 22.1 In Inicio → Próximos pagos switch to "Calendario": it shows the month with recurring payments and loan payments; opens on today with its payments; "Ver el mes" lists the month's pending ones; the arrows change the month (also offline).
- [ ] 22.2 From a payment in the calendar, "Marcar pagado" offers record, link or only mark; tapping the payment opens its recurring expense or its loan.
- [ ] 22.3 Close and open the app: Próximos pagos stays on Calendario.

---

## 23. Switching environments

- [ ] 23.1 Install Release with `production`, sign in and let it download everything. Then install Debug with `testing` (or `local`, which points to testing today) and sign in with the same user: it downloads a new copy and the balances are testing's, not production's.
- [ ] 23.2 Record an expense in that Debug: the account's balance changes on the phone and the expense is in testing, not in production.
- [ ] 23.3 Go back to the production Release: its data is production's and the testing expense doesn't show.
- [ ] 23.4 Install with `pnpm app:install` answering "Yes, start clean" to the local data reset: on opening, the app asks to sign in and downloads everything again. Close and open it again: it doesn't reset anymore.

## Known to need a connection

- Converting already recorded movements into a transfer (online it works from the phone).
- New charges a statement brings (the month's summary shows them on syncing).
- Editing a screenshot's movements in its review.
- Creating or editing protected automatic names with the PIN (online they work from the phone), regular expression previews and AI pattern suggestions.
- Connecting or syncing a bank, signing in with Google, the privacy PIN, the admin panel.
