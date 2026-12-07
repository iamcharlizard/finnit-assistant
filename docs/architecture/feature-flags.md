# Feature flags

Features that are rolled out to some users before everyone, per environment. The AI advisor (`advisor`) is the first one. API module: `apps/api/src/modules/feature-flags/`; clients: `@finnit/core/features/*`.

## Model

| Table | Columns |
|---|---|
| `FeatureFlag` | `key` (PK, ≤ 60), `mode` (`FeatureFlagMode`: `off` \| `users` \| `everyone`, default `off`), `platforms` (text[]: `web`, `ios`, `android`; empty = all), `minAppVersion` (≤ 20, phones only), `updatedById` (FK → User, set null), `createdAt`, `updatedAt` |
| `FeatureFlagUser` | `(flagKey, userId)` composite PK; pivot table, cascades on both sides (deleting a user or a flag removes the row) |

- **Catalog in code:** `feature-flags.catalog.ts` (`FEATURE_FLAG_CATALOG`, today `{ key: 'advisor', description: 'AI financial advisor chat' }`), mirrored by `FEATURE_KEYS` in `packages/core/src/features/keys.ts`. On API start (`onApplicationBootstrap`) a row is created, `off`, for every catalog key that has none; existing rows are never changed. A failure there never stops the API (a missing row means off). Keys outside the catalog are rejected by the admin mutations.
- Migration `20261214090100_advisor_and_feature_flags` (with the advisor); rollback `packages/database/scripts/rollbacks/20261214090000_advisor.sql`.

## Evaluation

`FeatureFlagsService.isEnabled(key, userId, client)` / `enabledFor(userId, client)`, rules in order:

1. `off` → nobody. `users` → only the users in `FeatureFlagUser`. `everyone` → every user.
2. `platforms` (when not empty): the client's platform must be listed. A client that didn't say what it is (`unknown`) only passes when the list is empty.
3. `minAppVersion` (phones only): the app version must be that or newer (`isAtLeastVersion`: "2.4.1", "2.4.1-beta.3" and "2.4.1 (77)" read as 2.4.1; 1 to 3 numeric parts). A phone that didn't send its version doesn't pass. The web ignores it.

The client comes from the session headers every request already sends (`featureClientOf(req)` → `sessionClientOf`): `x-finnit-client` (`web` / `ios` / `android`) and `x-finnit-app-version`.

**Access control vs targeting.** Only the `users` mode (and `off`) is real access control: it depends on the signed-in user. `platforms` and `minAppVersion` are **rollout targeting**: they read headers the client sends about itself, so they keep a feature away from builds that can't show it, not from a user who forges the headers. Don't use them to protect anything.

**Caching:** all rows are read at once and kept in memory for 30 s per API instance (`CACHE_MS`). An admin change invalidates that instance's cache at once; other instances catch up within 30 s. Up to 500 users per flag.

## Guarding the API

```ts
@UseGuards(JwtAuthGuard, FeatureGuard)      // REST: JwtHttpAuthGuard, FeatureGuard
@RequireFeature('advisor')
```

- `FeatureGuard` runs after the JWT guard (without a user it throws 401: misordered guards). It **fails closed**: a route with `FeatureGuard` and no `@RequireFeature` is refused.
- Off → GraphQL `FEATURE_DISABLED` (typed error); REST `403 { error: "feature_disabled", message }`.
- `@RequireFeature` may go on the class (the advisor's controller) or the method (the resolver).
- `src/auth-surface.spec.ts` fails if an advisor operation (except `advisorStatus`) lacks `FeatureGuard` after the JWT guard with `@RequireFeature('advisor')`. Extend it for each new guarded module.
- Hiding a link is never enough: the server side of a flagged screen checks the flag too.

## GraphQL

| Operation | Guards | What it does |
|---|---|---|
| `myFeatures: [String!]!` | JWT | The catalog keys on for this user and this client |
| `featureFlags: [FeatureFlag!]!` | JWT + `AdminGuard` | Every catalog flag with `description`, `mode`, `platforms`, `minAppVersion`, `users { id name email }`, `updatedAt` |
| `updateFeatureFlag(key, input: { mode, platforms, minAppVersion })` | JWT + `AdminGuard` | Unknown platform or a version not like `2`, `2.4`, `2.4.1` → `VALIDATION_ERROR` |
| `setFeatureFlagUsers(key, userIds)` | JWT + `AdminGuard` | Replaces the list; users must exist and not be pending deletion (`NOT_FOUND` otherwise) |

## Clients

- **Core:** `@finnit/core/features/keys` (`FEATURE_KEYS`, `hasFeature`), `@finnit/core/features/request` (`MY_FEATURES_QUERY`). Nav entries may carry `feature` (`NavEntry.feature`, e.g. Asesor `{ key: 'advisor', href: '/advisor', feature: 'advisor' }`); `visibleSections(isAdmin, sections, features)` drops them while the flag is off.
- **Web:** `app/(app)/layout.tsx` loads `myFeatures` on the server and mounts `FeaturesProvider` (`apps/web/components/features/features-provider.tsx`, `useFeature(key)`); `AppShell` filters the navigation. A flagged page checks on the server too: `/advisor` loads `myFeatures` + `advisorStatus` (`lib/advisor/load.ts`) and returns `notFound()` when off.
- **Mobile:** `FeaturesProvider` (`apps/finnit-app/lib/features/features-provider.tsx`, `useFeature`, `useFeatureState`, `useFeatures`) asks `myFeatures` with the session, again when the app returns to the foreground, and saves the last keys per user on the device, so a start without a connection shows the same navigation. `myFeatures` is in `ONLINE_ONLY_ROOTS` (never answered by the offline copy). `useNav` (tabs layout and the Más sheet) filters the entries; flagged screens redirect when the flag is off (`/advisor` → `/dashboard`).

## Admin page "Funciones"

Admin panel → Configuración global → "Funciones" (`/admin/settings/features`, nav key `adminFeatures`; `apps/web/components/admin/features/`). Title "Funciones en despliegue": "Quién ve cada función nueva en este entorno. Cada entorno (producción, pruebas) guarda las suyas." Per flag (`feature-flag-card.tsx`):

- "Quién la ve": "Apagada", "Solo usuarios de la lista", "Todos".
- "Plataformas": Web, iOS, Android ("Sin marcar ninguna: todas.").
- "Versión mínima de la app" ("Solo iOS y Android, p. ej. 2.4.0. Vacío: cualquier versión.").
- "Usuarios de la lista" (`feature-flag-users.tsx`): "Agregar usuario…" searches active, non-admin users by name or email; only used with "Solo usuarios de la lista".
- "Último cambio: {date}".

Usuarios → "Límites del asesor" also lists the Funciones a user is in.

## Per environment

Each environment's database keeps its own flags. `pnpm db:refresh-testing` (production → testing) and `pnpm db:promote` (testing → production) save the **target's** `FeatureFlag` / `FeatureFlagUser` right after backing it up (`packages/database/scripts/lib/feature-flags-dump.sql`, to `packages/database/backups/<environment>/<environment>-feature-flags-<stamp>.sql`) and put them back on the incoming copy before the swap (`save_feature_flags` / `restore_feature_flags` in `scripts/lib/remote-db.sh`). Users missing in the copy are skipped (ids are the same in both environments); a missing editor becomes null. Details: [deployment.md](../operations/deployment.md) → "Feature flags stay per environment".

## Adding a flag

1. Add `{ key, description }` to `FEATURE_FLAG_CATALOG` (API) and the key to `FEATURE_KEYS` (core). No migration: the row is created, off, on the next API start in each environment.
2. Guard every operation of the feature with the JWT guard + `FeatureGuard` + `@RequireFeature('<key>')`, and extend `auth-surface.spec.ts`.
3. Add `admin.features.names.<key>.label` / `.description` to `packages/core/messages/{es,en}.json`.
4. Gate the clients: `feature: '<key>'` on nav entries, `useFeature('<key>')` in components, a server check (`notFound()`) on web pages and a redirect on mobile routes.
5. Turn it on per environment in "Funciones" (start with "Solo usuarios de la lista").
