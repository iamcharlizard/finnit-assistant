# Finnit documentation

Every document is in English (see the documentation rule in the root `CLAUDE.md`).

## product/ — what Finnit is and how far along it is

- [prd.md](./product/prd.md) — product requirements (MVP) and the *Scope Implemented* log.
- [features.md](./product/features.md) — every feature's real status per platform (API, mobile, web); the source of truth for progress.
- [screens.md](./product/screens.md) — board per screen (built, reviewed by the user, pending) and general pending items.
- [app-sitemap.md](./product/app-sitemap.md) — every screen, sheet and overlay of the mobile app (contents, actions, states, unfinished bits) with a checklist for the pre-tester review.
- [user-stories.md](./product/user-stories.md) — user stories and acceptance criteria by feature.
- [requirements.md](./product/requirements.md) — functional and non-functional requirements summary.
- [global-context.md](./product/global-context.md) — why the project exists.

## architecture/ — how it's built

- [tech-stack.md](./architecture/tech-stack.md) — technology decisions.
- [monorepo-overview.md](./architecture/monorepo-overview.md) — the Turborepo layout and its packages.
- [er-diagram.md](./architecture/er-diagram.md) — entity-relationship diagram (Mermaid).
- [data-dictionary.md](./architecture/data-dictionary.md) — field-level data definitions.
- [database-setup.md](./architecture/database-setup.md) — local PostgreSQL setup with Docker.
- [database-monorepo-integration.md](./architecture/database-monorepo-integration.md) — how the database package plugs into the API.
- [entry-suggestions.md](./architecture/entry-suggestions.md) — how the new-entry form suggests category, account and "Es el pago de…" (`suggestEntryFields`: history, then AI), also offline.
- [document-ocr.md](./architecture/document-ocr.md) — receipt and statement OCR: engine comparison, design and task list.
- [developer-api.md](./architecture/developer-api.md) — the developer REST API (`/v1`): API keys and scopes, sessions, test pushes, errors, rate limits and the online docs (`/docs`).
- [advisor.md](./architecture/advisor.md) — the AI financial advisor: architecture, SSE turns, tools, financial health scoring, actions with confirmation, privacy, quota and evals.
- [feature-flags.md](./architecture/feature-flags.md) — feature flags per environment: modes, targeting, guards, `myFeatures`, the admin "Funciones" page and adding a flag.

## operations/ — deploying and publishing

- [deployment.md](./operations/deployment.md) — API, OCR and web deployment (Dokploy, GitHub Actions, Vercel), database copies and rollback.
- [ios-release.md](./operations/ios-release.md) — publishing the iOS app with EAS: TestFlight, testers, App Store review, failed build logs.
- [android-release.md](./operations/android-release.md) — publishing the Android app with EAS: Google Play internal and closed testing, FCM push, signing and Google Sign-In, production access.

## testing/ — on-device test plans

- [app-test-checklist.md](./testing/app-test-checklist.md) — what to test in the mobile app (and the web, where a change spans both) after the latest changes.
- [offline-test-plan.md](./testing/offline-test-plan.md) — on-device checklist for the offline mode.
- [advisor-test-plan.md](./testing/advisor-test-plan.md) — web and on-device checklist for the AI advisor, feature flags, quota and the financial health card.

## reviews/ — pull request reviews

- [pr-41-review.md](./reviews/pr-41-review.md) — offline sync (PR #41): findings by commit and severity, and how each was resolved.
