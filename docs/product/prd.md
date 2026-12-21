# 📝 Product Requirements Document (PRD) – Finnit Assistant (MVP)

## 🧠 Project Overview

**Finnit Assistant** is a cross-platform personal finance assistant designed to simplify financial tracking, planning, and decision-making. It helps users manage **income, expenses, debts, savings, and projections** through a guided, interactive experience.
Unlike traditional finance apps, Finnit focuses on **personalized recommendations**, **strategic debt management**, and **cash flow projections** — combining automation, AI-assisted categorization, and seamless bank integrations.

---

## 🎯 MVP Goal

Deliver a functional prototype that allows a user to:

1. **Easily set up accounts and cards** with guided onboarding.
2. **Track income, expenses, transfers, and debts** with minimal friction.
3. **Connect to banks or fintechs** for automatic transaction import.
4. **View insights, budgets, and cash flow projections** in a clear dashboard.
5. **Receive contextual recommendations** and reminders for better financial health.
6. **Attach receipts and supporting documents** to transactions.
7. **Project different financial scenarios** with a “What If” simulator.

---

## ✅ Core Features (MVP)

Checkboxes reflect the **API** state, verified against the code. Per-platform status (API / mobile / web) lives in [features.md](./features.md), the source of truth for progress.

### 1. User Authentication & Security 🟡 PARTIAL
- [x] Invitation-only access: no public sign-up; admins add each user from the admin panel.
- [x] Login with email + password (assigned by an admin) or with Google (only for users already added), JWT-based.
- [x] Password hashing, refresh tokens, and session handling; disabling a user ends their sessions.
- [x] Roles: `user`, `admin`, plus one master admin.
- [x] Admin panel (web): user access, AI models and AI features.
- [x] Privacy guarantee: user data fully isolated.
- [ ] Account recovery via email (reset token flow exists; no email is sent yet).

---

### 2. Accounts & Balances ✅ IMPLEMENTED
- [x] Account CRUD for cash, debit, credit, savings and e-wallets.
- [ ] Guided account creation with explanations of account types (client UI).
- [ ] Optional card photo scan to auto-fill details (name, last 4 digits, bank, color).
- [x] Balance adjustments without generating false income/expense.
- [x] "Balance correction" transaction type for transparency.
- [x] Clear difference between transfers and transactions.
- [ ] Automatic detection of internal transfers for linked accounts.

---

### 3. Transactions 🟡 PARTIAL
- [x] Quick add: date, account, amount, type (income/expense/transfer), category (API; client flow in feature 19).
- [x] Multiple transactions per account on the same day.
- [ ] Smart capture: receipt photos (see feature 14), SMS/notification parsing (where allowed).
- [x] Category suggestion based on merchant name (no learning from corrections yet).
- [x] Recurring entries as reminders until confirmed as paid (see feature 12).
- [ ] Auto-suggestion of recurrence from detected patterns (see feature 15).
- [x] Calendar view (web; see feature 15 for the recurring payments calendar).
- [ ] Optional mobile widget.
- [x] Attachments for receipts, invoices, payment confirmations (private S3 bucket).
- [ ] Integration with Banxico for CEP retrieval (interbank transfers).
- [x] Search & filter by date, account, category, text.

---

### 4. Categories ✅ IMPLEMENTED
- [x] Default hierarchical category list (e.g., "Food > Groceries").
- [x] CRUD for user-defined categories.
- [x] Merchant "memory rules" for auto-categorization (see feature 16).

---

### 5. Budgets ✅ IMPLEMENTED
- [x] Monthly and category-based budgets.
- [x] Budget templates.
- [x] Real-time usage tracking.
- [x] Alerts at 80%/100% usage (computed on query; not pushed as notifications).

---

### 6. Debts & Credit Cards ✅ IMPLEMENTED
- [x] Debt registration (loans, credit cards) with custom interest rates.
- [ ] Pre-filled parameters for known banks (editable).
- [x] Credit cards as special accounts with statement/payment dates.
- [x] Avalanche and snowball payoff strategies.
- [x] Repayment plan.
- [x] Loan payments default to the Loans & Debts category (Loan Payments / Installment Payments); loans and their charges keep an informative "what it was for" category.
- [x] Loan types (institutional, personal, purchase financing) with terms, payment schedule, payments made before registering (outside totals), charges that grow the loan, and payments from an account.
- [x] Recurring suggestions can become a loan, prefilled by AI.
- [x] Loan page: full schedule (paid, open, projected), charges, payments, and bank movements proposed as payments (deterministic matching, AI tie-break, learned merchant pattern).
- [x] Purchase financing and personal loans as containers of their purchases or amounts (the first one too); payments split across pending payments, paid in part, or free payments to the balance (abonos), warning about shortfall and surplus; same-lender suggestion to join a loan; paid-off loans hidden by default.
- [x] Debt charts: current vs total debt, debt by type, paid per month (historical apart), projected balance, due in 30/60/90 days, debt load; card MSI plans listed apart and optional in the charts.

---

### 7. Goals & Savings 🟡 PARTIAL
- [x] Goal setup with target amount and due date, and progress tracking.
- [ ] Contributions, edit and delete exposed in GraphQL (implemented in the service only).
- [ ] Suggestions to save when projected end-of-month balance is positive (service only).

---

### 8. Reports & Insights 🟡 PARTIAL
- [x] Monthly summary: income, expenses by category, net balance.
- [ ] Insights: top categories, unusual expenses, comparisons.
- [ ] 3–6 month trends.
- [ ] CSV export.

---

### 9. Bank & Fintech Integrations ✅ IMPLEMENTED (Syncfy)
- [x] Bank connection through an aggregator (Syncfy; Belvo no longer covers Mexican banks). Users connect in Syncfy's widget; Finnit never handles bank logins.
- [x] Automatic import of movements, twice a day, deduplicated and reconciled with statements and recurring expenses.
- [ ] Weekly reconciliation review.
- [ ] Detection of internal transfers between linked accounts.

---

### 10. Cash Flow & Projections ✅ IMPLEMENTED
- [x] Cash flow forecast for 30/60 days.
- [x] "What If" simulations for extra payments, income changes, or new expenses.

---

### 11. Essential Notifications 🟡 PARTIAL
- [x] List notifications and mark them as read.
- [ ] Budget usage alerts (80%/100%).
- [ ] Upcoming credit card/loan payments.
- [x] Recurring transaction reminders (daily job, 3 days before).
- [ ] Weekly/monthly summaries.
- [ ] Push / email delivery.

---

### 12. Recurring Expenses ✅ IMPLEMENTED (API)
- [x] Recurring commitments with frequency (weekly, biweekly, semimonthly, monthly, bimonthly, quarterly, semiannual, yearly) and kind (subscription, utility, loan, installment/MSI, insurance, housing, membership, other).
- [x] Tracking mode per expense: `automatic` (marked paid when reconciled with the card), `manual` (user confirms), `reminder` (no payment state).
- [x] Upcoming payments and normalized monthly cost by kind and account.
- [x] Installment (MSI) progress.
- [x] Generated reminders.
- [ ] Screen, calendar and suggestions: see feature 15.

---

### 13. Card Statements & Reconciliation 🟡 PARTIAL
- [x] Upload the monthly statement PDF (stored in AWS S3).
- [x] Extraction: local Banamex parser, AI model catalog (Anthropic, OpenAI, Gemini) for other formats.
- [x] Review and confirm imported movements (API; no client screen yet).
- [x] Reconcile statement lines with existing transactions and automatic recurring expenses.
- [x] Card month summary vs. amount due.
- [x] Same flow fed by the bank sync (Syncfy).
- [x] Scanned statements: OCR on our server before any AI fallback (see feature 14).
- [x] Fall back to AI only when the local extraction does not balance (previous balance + charges − credits ≠ cut-off balance).

---

### 14. Receipt Capture & Document OCR ✅ IMPLEMENTED (web)
Local, open-source extraction first; AI only as a fallback. Research, OCR engine comparison and task list: [document-ocr.md](../architecture/document-ocr.md).
- [x] Internal OCR service (`ocr` container: RapidOCR with PP-OCRv5 models, CPU/arm64), not publicly exposed.
- [x] Receipt photo upload (web and mobile) stored in the private S3 bucket.
- [x] Extraction without AI: CFDI QR code (issuer tax ID, total, UUID), then OCR + rules for total, date, merchant tax ID and VAT.
- [x] AI fallback only when total or date are missing, sending OCR text (not the image), behind a per-feature AI setting.
- [x] Draft for review: the user confirms; one receipt = one transaction (no line items).
- [x] Avoid duplicates: on confirm, attach the photo to a matching existing movement (same account, amount, date ±3 days) instead of creating a new one.
- [x] Merchant tax ID → name → category table that learns from confirmations.
- [ ] (Optional) On-device OCR preview on mobile (ML Kit / Apple Vision).

---

### 15. Recurring Payments Screen & Suggestions ⏳ PENDING
A dedicated screen to see and manage recurring payments (feature 12), fed by what the bank sync already imported.
- [ ] Calendar of the period with **day / week / month** views, and next to it the list of payments of that period (due, paid, skipped, overdue).
- [ ] Add, edit, pause and delete a recurring payment; mark an occurrence as paid or skipped.
- [x] **Suggested recurring payments** section, detected from synced movements: same merchant (or alias, feature 17), similar amount (±15%, wider for utilities) and a regular interval (weekly, biweekly, monthly, yearly…), seen at least 3 times — or just 2 when both charges fall on the same day of the month (± 1 day).
- [ ] Each suggestion shows the evidence (dates and amounts found) and can be **added with one click** (name, amount, frequency, next date, account and tracking mode pre-filled) or dismissed (it doesn't come back).
- [ ] Detection runs without AI. **AI (optional, per-feature AI setting)** only classifies the suggestion: kind (subscription, utility, loan…), category and a friendly name. The user always confirms; nothing is created automatically.
- [ ] Once added, the movements that originated the suggestion are linked to it (past occurrences marked as paid).

---

### 16. Card Movements Categorization ⏳ PENDING
A section to review and categorize every movement of a card or account in bulk.
- [ ] List of movements of the selected account and period, grouping uncategorized ones first.
- [ ] **AI categorization** (per-feature AI setting): suggests a category for each uncategorized movement using merchant, description, amount and the user's own category tree. Suggestions are shown as pending until accepted (one by one or all at once).
- [ ] **Manual override**: move one or several movements to another category (select + choose category, or drag and drop on web).
- [ ] Learn from corrections: a correction creates or updates a merchant rule (merchant → category) so future movements of that merchant are categorized without AI (closes "merchant memory rules", feature 4).
- [ ] Only data needed to categorize is sent to the AI provider (no account numbers or balances).

---

### 17. Merchant Aliases (display names & privacy) ⏳ PENDING
Show a different name for some movements: to keep a payment private when someone else sees the screen, or to rename cryptic bank descriptions.
- [ ] Alias rules: **match** (contains, starts with, exact, or regular expression for advanced users; case- and accent-insensitive) on the original description/merchant → **display name**, optional category and optional "private" flag.
- [ ] One-off alias for a single movement (without creating a rule).
- [ ] The original description is kept and never modified; it is hidden by default and can be revealed on demand (e.g. "ver original").
- [ ] **Private** aliases also hide the original in lists, search results and exports.
- [ ] Rules apply to existing and future movements (synced, imported from statements or created by hand), and are used by recurring suggestions (feature 15) and categorization (feature 16).
- [ ] Rule preview: shows which movements match before saving.

---

### 18. Account & Card Personalization ⏳ PENDING
- [ ] Rename an account or card (nickname visible only to the user; the bank's original name is kept).
- [ ] Card design: one color or a two-color gradient; the text color (white or dark) is picked automatically to keep WCAG AA contrast.
- [ ] Preset palette plus custom color; preview of the card while editing.
- [ ] The nickname and design are used everywhere the account appears (dashboard, cards, history, filters, forms).

---

### 19. Transaction Creation Flow ⏳ PENDING
One flow on web and mobile to register movements by hand.
- [ ] First step: choose **expense, income or transfer between accounts**.
- [ ] Expense / income: amount, account, date, category (suggested from merchant rules), description, optional attachment.
- [ ] Transfer: from account, to account, amount, date; credit card payments are a transfer to the card.
- [ ] **Capture receipt** (expenses only): take or upload a photo; the receipt extraction (feature 14) pre-fills amount, date and merchant; the user confirms; the photo stays attached.
- [ ] Avoid duplicates: warn when a synced movement with the same account, amount and close date already exists, and offer to attach the receipt to it instead.
- [ ] Dates in the user's local time (fix: today the date is stored in UTC and can move to the next day).

---

### 20. Manual Accounts & Cards ⏳ PENDING
For banks Syncfy doesn't support or when the connection fails.
- [ ] Add a debit account or a credit card by hand: bank (list of Mexican banks or free text), nickname, last 4 digits, currency, current balance (debit) or current debt + credit limit (credit).
- [ ] Credit cards: statement (cut-off) day, payment due day and optional interest rate (saves `CreditCardTerms`, today there is no mutation for it).
- [ ] The initial balance is recorded as an opening balance adjustment, not as income or expense of the month.
- [ ] Manual accounts accept manual movements (feature 19) and statement PDFs (feature 13).
- [ ] Later, a manual account can be linked to a bank connection without losing its history.
- [ ] Personalization (feature 18) available from creation.

---

## 🔧 Tech Stack

| Layer        | Technology         |
|--------------|--------------------|
| Frontend     | Next.js (Vercel)   |
| Mobile       | React Native (Expo)|
| Backend      | NestJS (GraphQL)   |
| DB           | PostgreSQL (Dokploy on Hetzner) |
| Storage      | AWS S3 (private bucket) |
| Hosting      | Vercel (web) + Dokploy on Hetzner (API) |
| Bank APIs    | Syncfy (formerly Paybook) |
| AI           | Anthropic, OpenAI, Gemini (admin-managed catalog) |

---

## 🗂️ Entities & Data Models (High-level)

- **User**: id, name, email, passwordHash
- **Account**: id, userId, type, name, balance, currency, metadata
- **Transaction**: id, accountId, type, amount, categoryId, date, description, attachmentUrl
- **Category**: id, userId, parentId, name
- **Debt**: id, userId, name, principal, interestRate, minPayment, statementDate, dueDate
- **Goal**: id, userId, name, targetAmount, dueDate, currentAmount
- **Notification**: id, userId, type, title, message, status
- **Attachment**: id, transactionId, fileUrl, fileType, uploadedAt

---

## 📈 Metrics of Success
- [ ] 80%+ of users complete account setup in < 5 minutes.
- [ ] 70%+ of users connect at least one bank account.
- [ ] Users log ≥ 10 transactions in their first month.
- [ ] ≥ 85% auto-categorization accuracy after 1 month (with feedback).
- [ ] Cash flow projection used by 50%+ of active users monthly.

---

## 📊 Scope Implemented

### 🟡 **GraphQL API**
Detailed, verified status per feature and platform: [features.md](./features.md).

**Implemented:**
- **Authentication**: invitation-only (no sign-up), sign in with password, Google or Apple (Apple links by shared email or from settings), refresh tokens with revocation, password reset token flow (no email delivery yet).
- **Account deletion and privacy**: users delete their account from the mobile app or the web's Ajustes → Cuenta (sessions end at once, reminders stop, everything is erased after 30 days unless they sign in again: Syncfy user, rows, S3 files); public privacy notice at the web's `/privacy`.
- **Push notifications**: the API pushes each new notification to the user's phones through Expo's push service (every minute, held during quiet hours 22:00–09:00 Mexico City, four groups the user turns on or off: cards, payments, banks, movements; dead tokens removed from Expo's receipts); the mobile app asks once after onboarding, has Ajustes → Notificaciones and opens the notification's screen on tap (needs a new native build; untested on a device).
- **Sessions and developer API**: every sign-in is a session per browser or phone (client, device, app version, last seen; 7 days, extended on each refresh) that can be ended from another device and ends at once; per-user API keys with scopes (`me:read`, `push:test`) and optional expiry, shown once and stored only as a hash; a versioned REST API (`GET /v1/me`, `POST /v1/push/test[/:deviceId]`) with per-key rate limits; online reference at the API's `/docs` (Scalar for `/v1`; admins also get every REST route and a GraphQL browser), behind the sign-in email and password. Web: Ajustes → "Desarrolladores" (keys, sessions with their phones, "Enviar prueba"). See [developer-api.md](../architecture/developer-api.md).
- **Admin**: master admin (CLI), admins, user access management (including pending account deletions, which an admin can cancel), AI models and per-feature AI settings.
- **Web create & accounts**: "+" flow for expenses, income and transfers (card payments) with duplicate check, category suggestion and receipt upload; `/accounts` with "Nueva cuenta": connect the bank through Syncfy in the same dialog, or add a manual account (debit, credit with terms, cash, savings), nickname and card design. Every user has a cash account ("Efectivo") that can't be deleted or archived.
- **Payments calendar**: `/calendar` (its own menu item) with the day/week/month calendar, card cut-off and due dates and payment actions, and a Summary tab (this month's totals; charts of the next six months by series, this month's progress, fixed spending by type and by account).
- **Recurring payments screen**: `/recurring` with recurring expense CRUD behind a filter bar (search, status, type, account, sort; kept in the URL) and suggestions detected from movements (rules) and classified with AI; accept in one click or dismiss.
- **Categorization & aliases**: Clasificar lists only movements that take a category (no transfers or adjustments); bulk categorization with merchant rules learned from corrections, AI category suggestions on demand, alias rules (contains/starts with/exact/regex, private) materialized per transaction, one-off aliases.
- **Web screens**: transaction detail (edit, attachments, alias, reveal original), notifications panel and page, statement upload and review, budgets, debts (month-by-month payoff simulation), goals and the what-if simulator.
- **Receipts (OCR)**: internal OCR service (RapidOCR), receipt upload with CFDI QR / OCR rules / AI-text fallback, review and confirm or attach to an existing movement; scanned statements read with OCR.
- **i18n**: categories stored in English with es/en translations (Google Cloud Translation, AI fallback); user language preference.
- **Web appearance**: four palettes (Finnit, Glass, Suave, Mono) in light and dark; one site-wide palette (`FINNIT_THEME`), users pick light/dark only, admins can preview palettes in their own browser. Glass header with greeting, floating sidebar that collapses to icons with animation.
- **Public landing & waitlist**: `/` explains Finnit and its AI features with a waitlist (public, rate-limited `joinWaitlist`; admin list at `/admin/waitlist`), SEO metadata, OG image, robots and sitemap; Vercel Web Analytics for visits.
- **Security hardening**: removed `user(id)` (leaked other users' profiles), self-service profile update is `updateMyProfile` (name only), rate limits on public operations, page size cap, and a test that fails if any operation lacks a JWT guard outside the public allowlist.
- **Fixes**: transaction dates stored as the local (Mexico City) day; opening balances as adjustments; consistent cursor pagination; credit card terms mutation; goals fully exposed; duplicate check (`similarTransactions`).
- **Accounts**: multi-account support (cash, debit, credit, savings, e-wallet), balance adjustments, credit card terms.
- **Transactions**: CRUD, merchant-based category suggestion, filtering, attachment records (URL only).
- **Transfers**: inter-account transfers with atomic validation.
- **Categories**: hierarchical defaults and user categories.
- **Budgets**: monthly/category budgets, templates, usage and alerts on query.
- **Debts**: loans and credit cards, payments, avalanche/snowball strategies; link an existing expense to a loan payment from the movement (the payment due that day is suggested) or from the loan (expenses close in amount and naming the loan), and unlink it (web and mobile). Personal loans: each debt has no deadline, one deadline or monthly installments on the lender card's payment day; one payment (`recordLenderPayment`) covers the chosen installments of all the loans owed to a contact (one expense, one debt payment per loan), the leftover goes to one payment the user picks (it may stay partly paid); `debt_due` reminders the day before and on the day, overdue from the next day.
- **Goals**: create, list and progress (contributions not exposed yet).
- **Notifications**: in-app list and mark as read; generated by card reminders, recurring payments, bank syncs, cancelled movements, balance mismatches and offline imports; also sent as push notifications (see below).
- **Reports**: monthly summary, cash flow projection, "What If" scenarios.
- **Offline sync (in progress, branch `feat/offline-sync`)**: every user-owned table keeps a version, the writing transaction's id and a record of deletions (database triggers); `syncChanges` pulls changes since a cursor bounded by the oldest running transaction (dates as ISO in UTC, private text redacted) and `syncPush` applies a device's queued changes in order through the existing services (device ids, claimed op ids, version checks in the write's transaction, conflicts only on user-edited fields, restore of rows deleted elsewhere); edits and deletes from the web send the version they were made on; deletions and pushed changes are kept 90 days.

**Architecture:** code-first NestJS GraphQL (11 modules), cursor pagination, DTOs separate from Prisma entities, typed errors, JWT guards with per-user isolation.

**Testing:** Jest unit tests for 6 of 11 modules (auth, accounts, budgets, debts, goals, transactions); no E2E tests yet.

**Deployment:** Docker image deployed with Dokploy on Hetzner, with `production` (`main`) and `testing` (`testing`) environments ([deployment.md](../operations/deployment.md)).

**Not implemented:** CSV export, email delivery, weekly reconciliation review.

### 🟡 **MOBILE APP (Expo) — real data, mirrors the web's mobile version**
- `apps/finnit-app`: Expo SDK 58 (React Native 0.88, React 19.3), NativeWind v5; native projects generated with `expo prebuild` (CNG).
- Shared code: `@finnit/core` (view builders, formatting, forms, GraphQL documents and `api.ts` runners, nav, messages) is used by the web and the app; `@finnit/ui-native` has the web's component names and props and its design tokens (4 palettes × light/dark, generated from `@finnit/ui`'s CSS, checked by a test).
- Session with token refresh and a route guard, Spanish and English (account language, device fallback, localized permission prompts), light/dark/system, the admin palette preview.
- Screens with real data: dashboard, movements (filters, pagination), movement detail and edit, new movement (expense, income, transfer, receipt scan), accounts (new account: Syncfy or manual), analytics, payments calendar (calendar and summary charts), recurring payments (filters, suggestions), notifications, budgets, debts, goals, simulator, categorize, statements, settings, categories, automatic names.
- First-run onboarding: welcome slides and a guided tour over the real screens (spotlight and card, `@finnit/ui-native/components/tour`), once per user (the server remembers the slides across phones); replay from Settings.
- "Configura tu cuenta" (mobile): a checklist on Inicio whose steps tick themselves from the user's data (accounts and card terms, a movement, recurring payments, debts, categories or automatic names) or from reading a guide, with "No tengo deudas" / "Lo haré después" and "Ocultar"; each step opens a short guide (7 guides of 2–4 pages, ending in "Hacerlo ahora" into the flow), also listed in Configuración → Ayuda. Progress is kept per user on the server (`onboardingProgress` and its mutations) and queued while offline. Bank pages and slides only show when bank sync is on; with it off, Configuración → Bancos explains it and points to Cuentas.
- iOS home screen widget "Calendario y pagos" (medium): the month's calendar and the payments still to make in due order, built with `expo-widgets`; the app schedules one entry per day and refreshes it on open, after payment changes and in the background; it honors "Ocultar montos".
- Loan detail with the web's tabs (Pagos and Realizados; they stay under the header while the summary scrolls away), a "⋮" per payment and on the summary, payment filters, purchases as cards whose payments can be edited one by one, registering payments (split across pending payments or as abonos), adding and editing purchases, editing the loan, rescheduling a payment; paid-off filter; same-lender merge suggestion.
- Offline mode (in progress, branch `feat/offline-sync`): an encrypted SQLite copy per user (SQLCipher) answers the app's own GraphQL operations on the device and queues writes; sync on reconnect, foreground, after changes, on demand and in the background (~15 min); crossed-out cloud with a sync sheet (pending, refused, conflicts with keep mine/theirs/restore, queued files); receipts, screenshots, statements and attachments picked offline are kept encrypted and uploaded later; sign-out asks about pending changes. On-device checks: `docs/testing/offline-test-plan.md`.
- Pending (see `docs/product/features.md` → Mobile app): screenshot import, creating/editing recurring payments, deleting debts, accounts, statement reconciliation, categories and automatic names editors, profile editing; not yet tested signed in on a device.

### 🟡 **WEB APP (Next.js) — UI with mock data**
- `apps/web`: Next.js 16 App Router with the same screens as mobile (`/login`, `/dashboard`, `/history`, `/analytics`, `/calendar`, `/cards`, `/settings`), responsive layout (sidebar on desktop, bottom nav on small screens) and light/dark theme.
- `packages/ui` (`@finnit/ui`): shared web component library built on shadcn/ui + Radix UI + Tailwind v4, with web equivalents of every mobile component and design tokens ported from the mobile app (adjusted to meet WCAG 2.1 AA contrast).
- `apps/storybook`: Storybook 10 documenting all components (79 stories, light/dark), audited with axe-core: 0 WCAG 2.1 AA violations.
- Pending: GraphQL data, real authentication, create forms, file upload, Vercel deployment.
- Loans: each purchase's payments are stored and editable (date among the loan's due dates, amount; make them add up to the total or spread the difference), payment table filters, purchases as cards.
- Recurring payments: "Marcar pagado" asks how it was paid (record the expense linked to it, link an expense already recorded, or only mark it after a warning); a payment marked without an expense can get one later. The expense form has "Avanzado" → "Es el pago de…" (recurring and loan payments). Web and mobile; works offline on mobile.
- Recurring reconciliation: the bank sync also links payments marked paid by hand; doubtful charges (another amount or currency) wait as "Coincidencia por confirmar"; overdue payments on accounts without a bank connection show "Por registrar"; an expense recorded by hand that looks like a pending payment asks to link it. Recurring expenses can carry their price in the original currency.
- "Pagos" replaces Recurrentes and Calendario (web and mobile): the month's payments with a foldable calendar and filters (pending by default), the recurring expenses (create and edit on mobile too, detail with the amount charged each month), suggestions and a summary with filters; the recurring analytics moved to Análisis.
- Inicio: "Próximos pagos" switches between the list and a calendar of the month's payments (recurring and loans).
- Mobile: Inicio reloads after any movement or payment; pull to refresh says whether it updated, is offline or failed.
- Credit cards (web and mobile): "Pagar tarjeta" and "Editar" at the top of an account ("Pagar tarjeta" pays the closed unpaid period with the nearest due date, else the latest overdue one, else the running period); the period card links to a period detail ("Ir a detalles del periodo") with tabs "Gastos" (only charges), "Pagos al periodo" (payments, plus the period's refunds and bank adjustments, which don't add to what's paid) and "Pagos a meses" and "Pagar este periodo"; its tabs stay fixed while the day list scrolls, with sticky day titles like Historial. A credit limit set by the user wins over the bank's and can be edited on bank-linked cards too. Mobile: one "Editar" sheet for display name, design, credit limit, cut-off and payment days and rate, a manual account's bank and last digits, and archiving (not on "Efectivo"), also offline.
- New movement (web and mobile): the name comes right after the amount, and category, account and "Es el pago de…" are suggested from it (`suggestEntryFields`: learned rules, automatic names and a clear favourite in past movements, then AI when there's no category and AI is on; the account most used with that merchant; a pending payment close in date and amount), never overwriting what the user changed or what came prefilled; the history part works offline on mobile. `suggestCategoryForMerchant` uses the same stricter chain.
- Personal loans (web and mobile): the loan and "Agregar dinero" forms ask "¿Cómo te prestó?" and "¿Cuándo hay que pagarlo?" ("Sin fecha límite", "En una fecha", "A meses" on their card's payment day); "Pagar a <persona>" pays everything owed to that person grouped by loan, with progress bars for partly paid ones and "Sobran $X. ¿A qué pago lo aplicamos?" for the leftover; Pagos opens it for personal-loan payments; works offline.
- "Paso a meses" (web and mobile, also offline): when the bank moves a card purchase to installments and returns the whole amount as a credit, that credit is linked to the purchase in installments ("Es el paso a meses de…" from the credit's detail, or by itself after a bank sync when it clearly fits one purchase). It no longer counts as a card payment, the purchase leaves totals and reports while its installments count, and each installment links to its own charge on the card; from an expense without a plan, "Crear compra a meses" opens the form prefilled.
- Converting into a transfer also works on an adjustment the bank sent (a card payment arrives as one, "SU ABONO...GRACIAS"), from its detail; never "Diferencia con el banco", a balance set by hand, a loan's movement or a linked "paso a meses".
- Edits made on another device: edit dialogs and deletions send the version the page loaded with; when someone else changed what the user edits, a dialog shows both and the user keeps theirs or the current one (a change only to derived values, like a balance, saves without asking).
- AI financial advisor "Asesor" (web and mobile, behind the `advisor` feature flag): a chat limited to the user's finances and Finnit that never computes: 23 deterministic tools in the API (financial health, cash flow, a monthly spending plan, an income simulation that lasts for the conversation ("what if this income drops or stops"), Banxico's official DOF/FIX dollar rate with conversions, spending by category, movement search with any filter (type, status, categories and accounts by name, including or leaving them out, source, amount, words in the name), debts and payoff strategies, cards, recurring expenses and the "¿Qué podrías recortar?" questionnaire, price increases, upcoming payments, affordability of a purchase, MSI vs cash, emergency fund, cash crunch, budgets, goals, app help) give every figure as a placeholder the apps format, plus blocks (thermometer, tables, charts, comparisons, questions with chips) that open full screen. Anthropic, OpenAI or Gemini through the AI catalog (`financial_advisor`, with fallbacks), answers streamed over SSE (web through its BFF), consent before the first message, conversations kept until the user deletes them, per-user quota (30 a day / 300 a month by default, admin overrides), actions that apply only on "Confirmar" (pause, resume or end a recurring expense, create a budget, add to a goal, save the questionnaire). Online only. [advisor.md](../architecture/advisor.md).
- Savings goal and spending plan (web and mobile): "Meta de ahorro" in Ajustes / Configuración → "Finanzas" (the share of income to save a month; without one, a rate suggested from the user's habits). The advisor answers "¿cuánto puedo gastar / usar de mi tarjeta al mes?" with a plan extrapolated from the user's averages: savings, fixed payments, everyday spending and the recommended and maximum monthly amount per credit card, and can propose a new savings goal.
- Financial health on Inicio (web and mobile, everyone, no AI): a 0–100 score with five levels ("Crítica", "Frágil", "Estable", "Sana", "Sólida") from seven weighted factors and what would raise each.
- Running card purchases in installments on manual cards (mobile; API for both): a new credit card takes the purchases in installments it already carries ("Compras a meses en curso"), and a purchase in installments without its charge asks whether what's left is already in the card's balance (or adds it with an adjustment); from then the card bills its installments at each cut-off, so they aren't counted twice. Card installments no longer count as overdue payments in the financial health.
- Feature flags per environment (off / a user list / everyone, optionally by platform and minimum app version), admin page Configuración global → "Funciones"; database copies between environments keep each one's flags. [feature-flags.md](../architecture/feature-flags.md).

---

## 🔄 Out of Scope (for MVP)
- Multi-user/shared accounts.
- Advanced AI recommendations beyond categorization and the advisor (no proactive check-ins or nudges yet).
- Tax reporting tools.
- Offline mode on the web (the mobile app has it; see Scope Implemented).
- Subscription billing.
