# 📋 Next Steps Checklist - Finnit Assistant

> **Replaced on December 1, 2026 by [docs/product/screens.md](../docs/product/screens.md)** (board per screen and general pending items). This file is no longer updated.

**Created:** August 23, 2025
**Last updated:** October 12, 2026
**Priority:** High

## 🎯 Goal
Take the mobile app from "UI with mock data" to "working app connected to the API", and leave the API tested and deployable.

## ✅ Current Status
- [x] Complete backend API (11 GraphQL modules)
- [x] PostgreSQL + Prisma database with migrations applied
- [x] JWT authentication implemented in the API
- [x] Expo mobile app with navigation, screens and finance components (NativeWind v5)
- [x] Mobile login connected to the API (urql + SecureStore)
- [x] Unit tests for 6 API services
- [x] Web app (Next.js) + `@finnit/ui` library + Storybook, with mock data
- [x] API deployed (Hetzner + Dokploy) in production and testing
- [x] Verified feature inventory: `docs/product/features.md`

## 🚀 Next Priority Tasks

### 🔥 CRITICAL

#### 0. **Recurring expenses and statements (API first)**
- [ ] Remove the unique constraint `[userId, accountId, txnDate]` from `Transaction`
- [ ] Recurring expenses: types, frequencies, tracking mode (automatic/manual/reminder), occurrences and reminders
- [ ] PDF statement upload to S3, Banamex parser + Claude fallback
- [ ] Reconciling movements with transactions and recurring expenses; the card's monthly summary
- [ ] Belvo in sandbox
- [ ] Mobile and web UI for these sections

#### 1. **Connect mobile screens to the API**
- [ ] Create `lib/graphql/queries/` with the needed queries (urql, not React Query)
- [ ] Dashboard: financial summary (reports module) + recent transactions
- [ ] History: transactions with cursor pagination and filters
- [ ] Cards: accounts and credit limit (accounts module)
- [ ] Calendar: scheduled payments and projections
- [ ] Analytics: monthly breakdown and financial health (reports module)
- [ ] Loading, empty and error states on every screen
- [ ] Remove the mock data (`MOCK_FINANCIAL_DATA`, `RECENT_TRANSACTIONS`, `CARDS`, etc.)

#### 2. **Finish mobile authentication**
- [ ] Signup screen (`signUp` mutation)
- [ ] Automatic access token refresh (`refreshToken` mutation)
- [ ] Route guard: redirect to `/dashboard` with a session and to `/login` without one
- [ ] Password recovery flow (optional for the MVP)

#### 3. **API tests**
- [ ] Unit tests for categories, transfers, notifications, reports, users
- [ ] E2E: register → login → create transaction
- [ ] Test typed error handling

### 🔶 IMPORTANT

#### 4. **Mobile create forms**
- [ ] Create a transaction (income/expense) with category and account
- [ ] Create a transfer between accounts
- [ ] Debts screen: list, add a debt, record a payment
- [ ] Create a budget and a goal

#### 5. **CI/CD and Deploy**
- [ ] GitHub Actions: `pnpm lint`, `pnpm check-types`, `pnpm turbo run test`
- [x] Deploy API (Hetzner + Dokploy, production and testing)
- [ ] Daily database backups in Dokploy
- [ ] Validate complete flows in production

#### 6. **File Upload**
- [ ] Confirm/implement S3 signed URLs in the API
- [ ] File picking on mobile and upload to S3
- [ ] Show attachments on transactions

### 🔵 NICE TO HAVE

#### 7. **Web App (Next.js)**
- [x] Scaffold `apps/web` with Next.js 16 and `@finnit/ui` (shadcn + Radix)
- [x] Storybook with every component
- [x] Screens with mock data
- [ ] GraphQL client (share operations with mobile)
- [ ] Real authentication
- [ ] Forms for transactions and debts
- [ ] Deploy on Vercel

#### 8. **Advanced Features**
- [ ] Push notifications for debt payments
- [ ] Data export (CSV/PDF)
- [ ] Transaction search
- [ ] Bank integration (Belvo/Paybook)

#### 9. **Monitoring and Analytics**
- [ ] Error logging
- [ ] Performance metrics
- [ ] Usage analytics

## 🛠️ Resources Needed

### Tools
- [ ] Expo account for builds (EAS)
- [ ] Vercel account for web deploy
- [ ] AWS S3 bucket configured

### Documentation
- [ ] API documentation (GraphQL schema)
- [ ] Setup guides for developers
- [ ] Deployment procedures

## 🚨 Identified Risks

### High Risk
- **Mocks vs. the real contract:** the screens' types were designed on mock data; they may not match the GraphQL schema.
- **AWS S3 integration:** not verified in the code.

### Medium Risk
- **Token expiry:** without refresh, the mobile session fails when the access token expires.
- **Test coverage:** the PRD states >90%, but only 6 of 11 modules have tests.

### Low Risk
- **UI/UX:** may need iterations.

## 🔗 Documentation
- [Development plan](./development-plan.md)
- [API error resolution](./api-error-resolution.md)
- [Current progress](./progress.md)

---

**Note:** This checklist should be updated with real progress and adjusted to business priorities.
