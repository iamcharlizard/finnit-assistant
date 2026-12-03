# 📊 Development Progress - Finnit Assistant

**Last updated:** October 12, 2026 (deployment + feature inventory)
**Overall status:** 🟡 In progress

## 🎯 Status by Stage

### ✅ STEP 0: CONTEXT LOAD
- [x] Read the PRD (`docs/product/prd.md`)
- [x] Understand the tech stack: NestJS (GraphQL), React Native, Next.js, PostgreSQL (Prisma), AWS S3
- [x] Initialize progress documentation

### ✅ STEP 1: BACKEND API - NESTJS + GRAPHQL
- [x] **Project Scaffold**
  - [x] NestJS project with GraphQL setup (code-first, Apollo Server 5)
  - [x] Prisma + PostgreSQL integration
  - [x] `.env` configuration (`apps/api/.env.example`) and initial DB connection

- [x] **Entities & Models**
  - [x] Models defined in `packages/database/prisma/schema.prisma`
  - [x] Migrations applied: `20250813091847_init`, `20250823110041_unique_indexes_created`

- [x] **GraphQL Modules (11)**
  - [x] auth, users, accounts, categories, transactions, transfers, budgets, goals, debts, notifications, reports
  - [x] Auth: `signUp`, `signIn`, `refreshToken`, `requestPasswordReset`, `resetPassword`, `validateToken`
  - [x] Cursor pagination, typed errors, DTOs separate from Prisma entities

- [x] **Business Logic**
  - [x] Services for transactions, debts, budgets, goals, etc.
  - [x] Input validation and ownership guard

- [ ] **File Upload (S3)** — not verified in the code; to confirm/implement

- [ ] **CI/CD**
  - [x] Build, smoke test and deploy of the API with GitHub Actions (`deploy-api.yml`)
  - [ ] Quality workflow on PRs (lint, check-types, test)

### 🔧 **CRITICAL ERROR RESOLUTION** ✅
- [x] DebtsArgs - Wrong Interface Extension
- [x] pageInfo fields typed as 'any'
- [x] JSON fields typed as 'any'
- [x] CategoryUsageArgs - Wrong Type
- [x] Duplicate User Class
- [x] JSON Resolver Configuration

Details in [api-error-resolution.md](./api-error-resolution.md).

### 🟡 STEP 2: MOBILE APP - REACT NATIVE + EXPO
- [x] **Scaffold App**
  - [x] Expo app with TypeScript (`apps/finnit-app`, Expo SDK 58, RN 0.88); screens with real data on `@finnit/core` and `@finnit/ui-native` (Nov 6, 2026)
  - [x] Navigation with Expo Router: `(app)` group + our own `BottomNavBar` and `TopAppBar`
  - [x] Styling with NativeWind v5 + Tailwind v4; base UI components (`button`, `input`, `typography`, `glass-view`)
  - [x] ThemeContext (dark/light)

- [ ] **Authentication**
  - [x] Login screen
  - [x] GraphQL client (urql) with a Bearer token from SecureStore (`lib/graphql/client.ts`)
  - [x] `AuthContext` connected to the `signIn` mutation; tokens and user persisted in SecureStore
  - [ ] Signup screen (the `signUp` mutation already exists in the API)
  - [ ] Automatic access token refresh (`refreshToken`)
  - [ ] Protecting the `(app)` group's routes by session (today `/` always redirects to `/login`)

- [ ] **Dashboard**
  - [x] UI: balance, monthly income/expenses, recent transactions, quick actions
  - [ ] Connect to the API (it uses `MOCK_FINANCIAL_DATA` / `RECENT_TRANSACTIONS` today)

- [ ] **History (Transactions)**
  - [x] List UI with filters
  - [ ] Connect to the API with cursor pagination
  - [ ] Form to create a transaction

- [ ] **Cards (Accounts)**
  - [x] Cards and credit limit UI
  - [ ] Connect to the API

- [ ] **Calendar**
  - [x] Scheduled payments and projections UI
  - [ ] Connect to the API

- [ ] **Analytics**
  - [x] Monthly breakdown and financial health UI
  - [ ] Connect to the reports module

- [x] **Settings** — UI implemented

- [ ] **Debts**
  - [ ] List of debts with their current status
  - [ ] Add a debt
  - [ ] Record a payment

- [ ] **File Upload**
  - [ ] Pick a document from the phone
  - [ ] Upload to S3 through a signed URL

> Note: the commented-out queries in the screens use React Query syntax, but the project's client is urql. Adjust when connecting.

### 🟡 STEP 3: WEB APP - NEXT.JS
- [x] **`@finnit/ui` component library** (`packages/ui`)
  - [x] shadcn/ui + Radix UI + Tailwind v4, tokens ported from `apps/finnit-app/global.css` (light/dark)
  - [x] Primitives: button, input, label, card, badge, switch, checkbox, toggle-group, avatar, progress, separator, dropdown-menu, sheet, tooltip, typography
  - [x] Web equivalents of every mobile component (finance, navigation, settings) with the same names and props
- [x] **Storybook** (`apps/storybook`, Storybook 10) with stories for every component, light/dark theme and the a11y addon
- [x] **Scaffold Next.js App** (`apps/web`, Next.js 16 App Router)
  - [x] Routes mirroring mobile: `/login`, `/dashboard`, `/history`, `/analytics`, `/calendar`, `/cards`, `/settings`
  - [x] Responsive layout: sidebar on desktop, top bar + bottom nav on mobile
  - [x] Dark mode with `next-themes`
- [ ] **Real data**: replace `apps/web/lib/mocks/` with GraphQL
- [ ] **Auth**: connect `/login` to `signIn`, Signup, store/renew the JWT, protect routes
- [ ] **Forms**: new transaction/debt/payment, file upload
- [ ] Deploy on Vercel

### 🟡 STEP 4: TESTING & MONITORING
- [x] Unit tests (Jest) for: auth (service + resolver), accounts, budgets, debts, goals, transactions
- [ ] Unit tests for: categories, transfers, notifications, reports, users
- [ ] API E2E tests (register → login → create transaction flow)
- [ ] Tests in the mobile app
- [ ] Logging of key errors and response times

### 🟡 STEP 5: DEPLOYMENT & VALIDATION
- [x] Backend deployed on Hetzner + Dokploy, production (`main`) and testing (`testing`) environments — see `docs/operations/deployment.md`
- [ ] Deploy the web frontend to Vercel
- [x] The API's `.env.example`
- [ ] Validate core flows: register → create debt → add transactions → see dashboard

## 📈 Progress Metrics

- **Backend API:** 🟡 core ready; bank integration, S3, generated notifications, recurring expenses and statements are missing (details in `docs/product/features.md`)
- **Mobile App:** ~40% 🟡 (UI + login ready; connecting data and forms is missing)
- **Web App:** ~35% 🟡 (UI + Storybook ready; real data, auth and forms are missing)
- **Testing:** ~30% 🟡 (6 of 11 API modules with unit tests)
- **Deployment:** 🟡 API in production and testing; web and mobile builds are missing

## 🚀 Immediate Next Steps

0. **API: recurring expenses and statements** — recurring expenses with a tracking mode, PDF import (Banamex + Claude) to S3, reconciliation with the card and Belvo in sandbox. Then their UI on mobile and web.

1. **Connect the mobile app to the API** — create urql queries in `lib/graphql/queries/` and replace the mocks, starting with Dashboard and History.
2. **Finish mobile auth** — Signup, token refresh and route guard.
3. **Create forms** — transaction, debt and payment.
4. **Finish the API tests** and set up CI (lint + check-types + test).

Detailed list in [next-steps-checklist.md](./next-steps-checklist.md).

## 🔗 Useful Links

- [Error resolution documentation](./api-error-resolution.md)
- [Original development plan](./development-plan.md)
- [Project PRD](../docs/product/prd.md)
