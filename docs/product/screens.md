# Screen board

Progress tracking per screen: what's built, what you reviewed and what's missing. The per-feature detail (API, mobile and web) is in [features.md](./features.md); what to test after the latest changes, in [app-test-checklist.md](../testing/app-test-checklist.md).

Screen and tab names are the app's own labels (in Spanish).

**How to use it**

- **Built** — Claude marks it when a screen is finished. ✅ = uses real data and has the essentials · 🟡 = exists but is missing something from "Pending" · ⏳ = doesn't exist.
- **Reviewed** — **you** mark it, with the date (`✅ 2026-12-05`), when you test it on the device or the browser and you're happy with it. Claude doesn't touch it. If a screen changes a lot after being reviewed, Claude adds "review again" to its pending items.
- **Pending** — what's missing or the bugs you find on that screen, separated by `·`. What isn't about a single screen goes in [General pending items](#general-pending-items).

Last updated: December 9, 2026 ("Configura tu cuenta" on Inicio and the guides, welcome slides once per user, Bancos with bank sync off, running card purchases in installments already in the card's balance). Before: December 7, 2026 (AI advisor, the financial health card on Inicio and the admin "Funciones" page; "paso a meses" in the movement and loan details; a card period's "Gastos" tab, fixed tabs and sticky day titles; converting a bank adjustment into a transfer).

## Mobile app (`apps/finnit-app`)

Also updated December 6, 2026 (app): a card period's detail with tabs, "Pagar tarjeta" and "Editar" at the top of an account, the mobile edit sheet, and the new movement form's order and suggestions.

| Screen | Built | Reviewed | Pending |
|---|---|---|---|
| Login (password, Google, Apple, "Mantener sesión iniciada") | ✅ | ⏳ | Google and Apple untested on a device · Password recovery by email (Resend) and the reset link opening the app need Resend configured and a new native build; untested |
| Welcome and guided tour (once per user: this device or the server's `welcomeSeenAt`; manual money slide while bank sync isn't on) | ✅ | ⏳ | Untested on a device · Seen on one phone, not shown on another: untested |
| Inicio (balance, analytics, accounts, Próximos pagos with Lista / Calendario, debts) | ✅ | ⏳ | — |
| Inicio: "Configura tu cuenta" (steps ticked from the data, "{done} de {total}", "No tengo deudas" / "Lo haré después" with "Deshacer", "Ocultar", folded for existing users, "¡Listo, tu cuenta está configurada!") | ✅ | ⏳ | Untested on a device (online and offline) · Web doesn't have it |
| Guide (`/guide/[key]` form sheet: 2–4 pages, "Hacerlo ahora" and a second way in for some; bank pages only with bank sync on) | ✅ | ⏳ | Untested on a device · Each "Hacerlo ahora" landing on its flow untested |
| Inicio: financial health card (score, level, factors in an InfoHint, "Pregúntale al asesor" with the advisor on) | ✅ | ⏳ | Untested on a device · Offline: last value in memory or "Necesitas conexión para calcularla" |
| Asesor: conversations (`/advisor`: list, "Nueva conversación", "Cambiar nombre", "Borrar", "Borrar todas") | ✅ | ⏳ | Untested on a device · Hidden and redirected when the `advisor` flag is off |
| Asesor: chat (`/advisor/[id]`: consent "Antes de empezar", suggestions, streamed answer with tool progress, "Detener", question chips, blocks, action cards with "Confirmar" / "Descartar", quota hint; "Sin conexión" offline) | ✅ | ⏳ | Untested on a device with a real model · Follow [advisor-test-plan.md](../testing/advisor-test-plan.md) |
| Asesor: block full screen (`advisor-block`) | ✅ | ⏳ | Untested on a device |
| Historial (search, filters, by day, Por clasificar) | ✅ | ⏳ | — |
| Movement detail (edit, also its account; convert, also a bank adjustment such as a card payment; duplicate, cancel, delete, delete transfer; "Es el paso a meses de…" on a card's credit, "Desligar paso a meses") | ✅ | ⏳ | Attachments · Create an automatic name from the editor · "Paso a meses" untested on a device |
| New movement (expense, income, transfer, card payment, "Es el pago de…", "¿Es el pago de…?"; amount → name → category → account → date → note, with category, account and payment suggested from the name, also offline) | ✅ | ⏳ | Attach a receipt when creating · Transfer: propose movements already recorded · Suggestions untested on a device (online, offline, AI) |
| Scan receipt | ✅ | ⏳ | Pending receipts · "¿Es este?" with the receipt's matches |
| Import bank screenshot | 🟡 | ⏳ | Check status (features.md marks it pending, but the screen and the offline queue already exist) |
| Cuentas y tarjetas (new credit card: "Compras a meses en curso" rows and "Mi deuda actual ya incluye lo que falta de estas compras") | 🟡 | ⏳ | Card design when adding it · "Actualizar saldo" · Daily balance chart · "Compras a meses en curso" untested on a device |
| Account detail (Pagos a meses: "¿Ya está en el saldo?" over unanswered plans of a manual card; "Ver movimientos"; "Pagar tarjeta" and "Editar" where the subtitle was, no "Editar" on Efectivo; edit sheet: display name, design (swatches, hex, gradient), credit limit, cut-off and payment days and rate, bank and last digits of manual accounts, Archivar / Desarchivar; credit card with fixed tabs Resumen, Periodos and Pagos a meses; Resumen with figures in two columns) | 🟡 | ⏳ | Same as Cuentas y tarjetas · Edit sheet untested on a device (online and offline) · "¿Ya está en el saldo?" banner untested on a device |
| A card period's detail (from "Ir a detalles del periodo": compact summary with "Pagar este periodo" and tabs "Gastos" (only charges), "Pagos al periodo" (also refunds and bank adjustments), "Pagos a meses" fixed under the header; only the day list scrolls, with sticky day titles) | ✅ | ⏳ | Untested on a device |
| Connect bank | 🟡 | ⏳ | Old screen, not migrated to `@finnit/ui-native` |
| Pagos (Pagos with calendar and filters, Recurrentes, Sugeridos, Resumen; a personal loan's payment opens "Pagar a <persona>", partly paid ones show "Pagado $X de $Y" and a bar) | 🟡 | ⏳ | Calendar only in month view · Sugeridos: adjust a suggestion before adding it and save it as a loan · "Coincidencia por confirmar" untested · Personal-loan payments untested on a device |
| Recurring payment detail (data, charged per month, upcoming payments, edit with original currency) | ✅ | ⏳ | — |
| Análisis (with the recurring payments section) | ✅ | ⏳ | — |
| Presupuestos | ✅ | ⏳ | — |
| Deudas | 🟡 | ⏳ | Payment plan · Delete loans |
| Debt detail (personal loans: "Registrar pago" opens "Pagar a <persona>"; "Agregar dinero" asks "¿Cómo te prestó?" and "¿Cuándo hay que pagarlo?"; schedule rows with "Pagado $X de $Y" and a bar; tabs Detalles · Préstamos · Pagos (Programados | Registrados); amounts lent show "Pagado" or "Falta $X" with a bar, paid ones behind "Mostrar pagados"; a card purchase in installments says whether the bank returned it when it moved to installments) | 🟡 | ⏳ | Bank movement candidates · Untested on a device with data · Deadlines and lender payments untested on a device |
| New debt (personal: "¿Cómo te prestó?" and "¿Cuándo hay que pagarlo?": "Sin fecha límite", "En una fecha", "A meses"; Compra a meses on a manual card: "¿Lo que falta ya está en el saldo de la tarjeta?") | ✅ | ⏳ | Deadlines untested on a device · The card balance question untested on a device |
| "Pagar a <persona>" sheet (everything owed to a lender grouped by loan, "Falta $X", "Vencido", progress bars, "Sobran $X. ¿A qué pago lo aplicamos?", abono when nothing is ticked) | ✅ | ⏳ | Untested on a device (online and offline) |
| Goals and goal detail | ✅ | ⏳ | Projection with an editable contribution |
| Simulator | 🟡 | ⏳ | Monthly expenses and one-off movements in the scenario |
| Statements and detail | 🟡 | ⏳ | Reconcile lines (link, ignore, create) and confirm |
| Notifications | ✅ | ⏳ | — |
| Settings: main screen with the profile, one row per module and "Cerrar sesión"; each module is its own screen (`settings/banks` (hidden while bank sync is off; opened anyway, "La conexión con bancos no está disponible" with "Ir a Cuentas"), `finances` ("Meta de ahorro": a sheet with the % and "Usar la sugerida"; online only), `movements`, `notifications`, `security` (PIN, "Olvidé mi PIN"), `account` (Contraseña, Google, Apple, privacy, support, delete account), `appearance` (Idioma, Modo de color, Tema), `help`, with "Guías" and "Mostrar «Configura tu cuenta» en Inicio"); footer with the version | ✅ | ⏳ | Edit profile and photo · New module screens untested on a device · Finanzas (savings goal) untested on a device · Ayuda's guides untested on a device · Notificaciones and push need a new native build; untested on a device |
| Profile (avatar sheet: theme, sign out) | ✅ | ⏳ | — |
| Categories (create, edit and delete own ones, subcategories, icon, "No cuenta en sumas"; moving what a deleted one has) | ✅ | ⏳ | Untested on a device |
| Automatic names (create and edit with live preview, AI pattern suggestion online, category, "Va a mi cuenta", privacy and PIN protection) | ✅ | ⏳ | Learned category rules aren't shown · Untested on a device |
| Privacy PIN (unlock) | ✅ | ⏳ | — |
| Offline use (crossed-out cloud, pending changes, conflicts) | 🟡 | ⏳ | Follow [offline-test-plan.md](../testing/offline-test-plan.md) on a device |
| iOS widget "Calendario y pagos" | 🟡 | ⏳ | Untested on a device · Card payment dates without amount · Android has none |

## Web (`apps/web`)

| Screen | Built | Reviewed | Pending |
|---|---|---|---|
| Public landing and waitlist (`/`) | ✅ | ⏳ | — |
| Privacy notice (`/privacy`) | ✅ | ⏳ | The controller's full address, if it's decided to publish it |
| Help and support (`/support`) | ✅ | ⏳ | Untested in the browser against the API · Attachments (screenshots) aren't accepted · No confirmation email (no email service) |
| Login | ✅ | ⏳ | Password recovery by email (`/forgot-password`, `/reset-password`) untested until Resend is configured |
| Inicio (with Próximos pagos in Lista / Calendario) | ✅ | ⏳ | — |
| Inicio: financial health card | ✅ | ⏳ | Untested in the browser |
| Asesor (`/advisor?c=`: conversation list, consent, suggestions, streamed chat through the BFF, question chips, blocks with "Ver en pantalla completa", action cards, quota hint, rename and delete) | ✅ | ⏳ | Untested in the browser with a real model · 404 when the `advisor` flag is off |
| Historial and Por clasificar | ✅ | ⏳ | — |
| Movement detail (drawer / modal; edit, also its account; convert, also a bank adjustment such as a card payment; "Es el paso a meses de…" on a card's credit, "Desligar paso a meses") | ✅ | ⏳ | "Paso a meses" untested in the browser |
| New movement (with "Es el pago de…"; amount → name → category → account → date → note → attachment, with category, account and payment suggested from the name) | ✅ | ⏳ | Suggestions untested in the browser |
| Cuentas y tarjetas | ✅ | ⏳ | — |
| Account detail ("Pagar tarjeta" and "Editar" in place of the name; no "Editar" on Efectivo, which has its "Incluir en el saldo total" switch in the detail) | ✅ | ⏳ | Untested in the browser |
| A card period's detail (`/accounts/[accountId]/periods/[statementDate]`: tabs "Gastos" (only charges), "Pagos al periodo" (also refunds and bank adjustments), "Pagos a meses"; summary with "Pagar este periodo" beside the tabs on wide screens; tabs and figures stick while the list scrolls, with sticky day titles like Historial) | ✅ | ⏳ | Untested in the browser |
| Pagos (Pagos, Recurrentes, Sugeridos, Resumen; a personal loan's payment opens "Pagar a <persona>" with its items ticked; partly paid ones show their bar) | ✅ | ⏳ | "Coincidencia por confirmar" untested · Personal-loan payments untested in the browser |
| Análisis | ✅ | ⏳ | — |
| Presupuestos | ✅ | ⏳ | — |
| Debts and detail (personal loans: "Registrar pago" opens "Pagar a <persona>"; "Agregar dinero" asks "¿Cómo te prestó?" and "¿Cuándo hay que pagarlo?"; schedule rows with "Pagado $X de $Y" and a bar; tabs Programados and Registrados (other loans: "Registrados"); amounts lent show "Pagado" or "Falta $X" with a bar, paid ones behind "Mostrar pagados") | ✅ | ⏳ | Deadlines and lender payments untested in the browser · Paid amounts and new tabs untested in the browser |
| New debt (personal: "¿Cuándo hay que pagarlo?": "Sin fecha límite", "En una fecha", "A meses"; Compra a meses on a manual card: "¿Lo que falta ya está en el saldo de la tarjeta?") | ✅ | ⏳ | Untested in the browser · The card balance question and the card's "¿Ya está en el saldo?" notice untested in the browser |
| "Pagar a <persona>" dialog (`components/debts/payment-dialog/`: everything owed to a lender grouped by loan, progress bars, leftover to a chosen payment) | ✅ | ⏳ | Untested in the browser |
| Loans and detail (`/planning/loans`; a card purchase in installments says whether the bank returned it when it moved to installments) | ✅ | ⏳ | Check whether it's still used or Deudas already covers it |
| Goals | ✅ | ⏳ | — |
| Simulator | ✅ | ⏳ | — |
| Statements and detail | ✅ | ⏳ | — |
| Notifications | ✅ | ⏳ | — |
| Settings (profile, Finanzas → "Meta de ahorro" (dialog with the %, "Usar la sugerida"), appearance, PIN, display options, Cuenta: Contraseña (create or change), Conectar cuenta de Google, privacy notice, help and support, delete account) | ✅ | ⏳ | Meta de ahorro untested in the browser · Contraseña and Conectar cuenta de Google untested in the browser · Delete account and the "cuenta restaurada" toast untested in the browser |
| Reset privacy PIN | ✅ | ⏳ | — |
| Desarrolladores (`/settings/developers`: API keys, sessions with their phones, "Enviar prueba", "Cerrar sesión" on other sessions, curl examples) | ✅ | ⏳ | Untested in the browser · Test push untested on a real phone |
| Categories | ✅ | ⏳ | — |
| Automatic names | ✅ | ⏳ | — |
| Banks and connect bank | ✅ | ⏳ | — |
| Admin: Usuarios (pending deletions: badge, status filter, "Cancelar borrado") | ✅ | ⏳ | Pending deletions untested in the browser |
| Admin: Lista de espera | ✅ | ⏳ | — |
| Admin: Soporte (`/admin/support`: list, filters, detail with status and internal note) | ✅ | ⏳ | Untested in the browser · Replies are sent by hand from the admin's email client |
| Admin: Configuración global (Inteligencia artificial, Bancos; IA has "Uso del asesor": the advisor's messages, calls and tokens per month, per model and per user) | ✅ | ⏳ | — |
| Admin: Funciones (`/admin/settings/features`: mode, platforms, minimum app version, user list per flag) | ✅ | ⏳ | Untested in the browser |
| Admin: advisor limits ("Asesor: mensajes por usuario" in Inteligencia artificial; Usuarios → "Límites del asesor") | ✅ | ⏳ | Untested in the browser |

## General pending items

**Data and environments**
- [ ] Record in production the two expenses left only in testing: "Innecesario" $500 (Nov 28) and HBO Max $119.50 (Dec 1), from Mi Cuenta •8912.
- [ ] Mi Cuenta •8912 (production) has an open "Diferencia con el banco" adjustment of +$2,202.52 (Nov 26). Decide whether it stays or is corrected by hand.
- [ ] Bank sync has been off in production since Nov 27. When turning it on, test that it no longer corrects the balance with an old bank balance (#45).
- [ ] Deploy the API with #43 and #45 to production (migration `20261205090000_recurring_reconciliation`).

**Testing**
- [ ] Test on the iPhone: [app-test-checklist.md](../testing/app-test-checklist.md) and [offline-test-plan.md](../testing/offline-test-plan.md).
- [ ] Test the Release build (`pnpm prebuild` + `pnpm app:install` → Release).
- [ ] Test on Android (`pnpm app:install` → Android): never tested.
- [ ] Missing API tests: categories, transfers, notifications, reports, users. No E2E.

**Quality**
- [ ] CI only builds and deploys the API: it doesn't run lint or tests.
- [ ] About ~777 ESLint errors in the API.
- [ ] The API doesn't validate inputs (no `ValidationPipe`): it accepts negative amounts, rates > 100, etc.
- [ ] Lint error `react-hooks/refs` in `apps/finnit-app/contexts/AuthContext.tsx` (`clientRef.current = client`).
- [ ] Import cycle in the app: `graphql/client` → `offline/exchange` → `sync-service` → `file-queue` → `files/upload` → `graphql/client` (only a Metro warning).

**Product**
- [ ] Emails (password recovery, notices): only the console transport exists.
- [ ] Paid plans: in iOS a digital subscription must be sold with In-App Purchase (guideline 3.1.1; Stripe only on the web or where Apple allows external links). Likely RevenueCat to share the plan state between iOS, Android and Stripe; Apple's Small Business Program (15%). Update the App Privacy label (Purchases → Purchase History; Payment Info only if the app itself takes card data) and the privacy notice's providers.
- [ ] Crash reporting / diagnostics in the app (Sentry or EAS Observe; optionally product analytics). Update the App Privacy label (Diagnostics → Crash Data, Performance Data; Usage Data if analytics) and the privacy notice's providers.
