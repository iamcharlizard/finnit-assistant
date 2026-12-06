# Developer API

A small, versioned REST API (`/v1`) for a user's own scripts and tools: read who you are, which sessions and phones are signed in, and send a test push notification to check that pushes reach a phone. It sits next to the GraphQL API the apps use and shares its users, sessions and push devices.

- **Who uses it:** the user themself (or a developer working on Finnit), with an **API key** they create in the web app: Ajustes → "Desarrolladores" (`/settings/developers`).
- **What it isn't:** a public API for third parties. Every call acts as the key's owner and only sees that user's data.
- **Code:** `apps/api/src/modules/api-keys/` (keys, guards, scopes, throttling), `apps/api/src/modules/developer-api/` (the `/v1` controller), `apps/api/src/modules/sessions/` (sessions), `apps/api/src/modules/push/` (`PushSenderService`), `apps/api/src/modules/api-docs/` (the online docs).
- **Migration:** `20261210090000_sessions_api_keys_push_device_info` (`UserSession`, `ApiKey`, new `PushDevice` columns); rollback in `packages/database/scripts/rollbacks/`.

## Authentication: API keys

Send the key as a bearer token:

```
Authorization: Bearer fk_live_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

| | |
|---|---|
| Format | `fk_live_` + 32 base62 characters when the API runs with `NODE_ENV=production`; `fk_test_…` otherwise (local development; the testing environment also runs with `NODE_ENV=production`, so its keys start with `fk_live_` too). A key only works against the database it was created in. |
| Storage | Only the key's sha256 (`ApiKey.keyHash`, unique) and its first 12 characters (`prefix`, e.g. `fk_live_a1B2`, shown in the list to recognise it) are stored. The secret is returned **once**, when the key is created; it can't be shown again. |
| Owner | One user. A key stops working when it's revoked, when it expires, when its user is disabled or when the user asked to delete their account. |
| Limit | 10 active keys per user. |
| Expiry | Optional: 30, 90 or 365 days, or never. |
| Last used | `lastUsedAt` is updated at most once a minute. |

### Scopes

A key only calls the endpoints its scopes allow: every `/v1` route has `@RequireScopes(...)` and the guards `ApiKeyGuard` → `ScopesGuard` → `ApiKeyThrottlerGuard` (`apps/api/src/common/guards/`). `ScopesGuard` fails closed: a `/v1` route without `@RequireScopes` answers 403. `auth-surface.spec.ts` fails if a `/v1` route lacks those guards or its scopes, and if `ApiKeyGuard` / `ScopesGuard` show up outside `/v1`.

| Scope | Allows |
|---|---|
| `me:read` | `GET /v1/me`: the user, the key in use, open sessions and push devices. |
| `push:test` | `POST /v1/push/test` and `POST /v1/push/test/:deviceId`. |

New scopes are added at the end of `API_KEY_SCOPES` in `apps/api/src/modules/api-keys/scopes.ts` (with their description for the docs in `API_KEY_SCOPE_DESCRIPTIONS`).

### Managing keys

From the web: Ajustes → "Desarrolladores" lists the keys (name, prefix, scopes, created, last used, expiry), creates one (name, scopes as checkboxes, expiry) and shows its secret once with a copy button, and revokes them. The same through GraphQL, signed in with a JWT (not with an API key):

```graphql
# ApiKeyInfo { id, name, prefix, scopes, createdAt, lastUsedAt, expiresAt }
query { apiKeys { id name prefix scopes createdAt lastUsedAt expiresAt } }

# CreateApiKeyInput { name, scopes, expiresInDays } → CreatedApiKey { key: ApiKeyInfo!, secret: String! }
mutation {
  createApiKey(input: { name: "Mi script", scopes: ["me:read", "push:test"], expiresInDays: 90 }) {
    key { id name prefix scopes expiresAt }
    secret
  }
}

mutation { revokeApiKey(id: "…") }
```

`apiKeys` lists the keys that aren't revoked (expired ones included), newest first. `createApiKey` answers `VALIDATION_ERROR` for a name outside 1–60 characters, an unknown or empty scope list, an `expiresInDays` other than 30, 90, 365 or null, or when the user already has 10 active keys. The module is `apps/api/src/modules/api-keys/`.

### Rotation

There is no "rotate" operation: create a new key with the same scopes, switch your script to it, then revoke the old one. A revoked key answers `401 invalid_api_key` on its next call.

## Sessions

Every sign-in (password, Google or Apple) creates a `UserSession`: one per browser or phone. Its id travels in the access and refresh tokens as `sid`.

| Field | Meaning |
|---|---|
| `client` | `web`, `ios`, `android` or `unknown`, from the `x-finnit-client` header. |
| `deviceName` | `x-finnit-device` (the phone's name, e.g. "iPhone de Ana"). |
| `appVersion` | `x-finnit-app-version` (app version and build). |
| `userAgent` | The request's `User-Agent`. The web's server forwards the browser's in `x-finnit-user-agent`, trusted only together with `FINNIT_BFF_SECRET` (as the visitor's IP is). |
| `ip` | The client's IP (`clientIp`, same rules as rate limiting). |
| `createdAt` / `lastSeenAt` | Sign-in; last sign-in or token refresh. |
| `expiresAt` | 7 days after the last refresh: each refresh slides it (`SESSION_TTL_MS`). |
| `revokedAt` | When it was ended. |
| `tokenVersion` | `User.tokenVersion` when it started. Bumping it (user disabled, password changed) ends every session at once. |

Rules:
- The JWT strategy loads the session with the user on every request: a revoked or expired session is rejected **at once**, not when the 15-minute access token expires.
- `refreshToken` requires the session to be active and slides `lastSeenAt` / `expiresAt`.
- **Tokens from before sessions** (no `sid`) keep working; their next refresh creates a session for them. Nobody was signed out by the deploy.
- A phone's push device belongs to the session that registered it (`PushDevice.sessionId`): ending the session deletes its push devices, so a signed-out phone stops getting pushes.

GraphQL (JWT):

| Operation | What it does |
|---|---|
| `mySessions` | The user's open sessions with their push devices; `current` marks the one making the request. |
| `revokeSession(id)` | Ends one session (another browser or phone) and deletes its push devices. |
| `signOut` | Ends the session making the request. The apps call it when signing out (best effort: offline, the app signs out anyway). |
| `myPushDevices` | The user's push devices (push module). |
| `sendTestPush(deviceId: ID, title: String, body: String)` | Sends a test push to one device, or to all without `deviceId` (the web's "Enviar prueba" buttons). Returns `[TestPushResult!]!` (`deviceId`, `status` `ok`/`error`, `error`, `ticketId`), the same list as REST; `[]` without devices, `NOT_FOUND` for another user's device. |

The web's Ajustes → "Desarrolladores" shows each session (client or device, last seen, "Esta sesión" on the current one) with its phones, "Enviar prueba" per phone and for all, and "Cerrar sesión" on the other sessions.

## Endpoints

Base URL: the API's own (`http://localhost:3000` in development, the environment's API domain in testing and production). Responses are JSON. Dates are ISO 8601 in UTC.

### `GET /v1/me`

Scope `me:read`. The key's user, the key in use, open sessions with their push devices, and every push device. Never tokens, push tokens or hashes.

```bash
curl -s http://localhost:3000/v1/me \
  -H "Authorization: Bearer $FINNIT_API_KEY"
```

```json
{
  "user": {
    "id": "8f0c…",
    "email": "ana@example.com",
    "name": "Ana",
    "locale": "es",
    "role": "user",
    "createdAt": "2026-10-12T15:04:05.000Z"
  },
  "auth": {
    "type": "api_key",
    "key": {
      "id": "c1d2…",
      "name": "Mi script",
      "prefix": "fk_live_a1B2",
      "scopes": ["me:read", "push:test"],
      "createdAt": "2026-12-06T18:00:00.000Z",
      "lastUsedAt": "2026-12-06T18:05:00.000Z",
      "expiresAt": "2027-03-06T18:00:00.000Z"
    }
  },
  "sessions": [
    {
      "id": "5e6f…",
      "client": "ios",
      "deviceName": "iPhone de Ana",
      "userAgent": "Finnit/52 CFNetwork/…",
      "appVersion": "1.4.0 (52)",
      "ip": "201.141.0.10",
      "createdAt": "2026-12-01T09:00:00.000Z",
      "lastSeenAt": "2026-12-06T17:50:00.000Z",
      "expiresAt": "2026-12-13T17:50:00.000Z",
      "devices": [
        {
          "id": "9a8b…",
          "platform": "ios",
          "deviceName": "iPhone de Ana",
          "model": "iPhone 17 Pro",
          "osVersion": "26.1",
          "appVersion": "1.4.0 (52)",
          "sessionId": "5e6f…",
          "createdAt": "2026-12-01T09:00:10.000Z",
          "lastSeenAt": "2026-12-06T17:50:02.000Z"
        }
      ]
    }
  ],
  "devices": [
    {
      "id": "9a8b…",
      "platform": "ios",
      "deviceName": "iPhone de Ana",
      "model": "iPhone 17 Pro",
      "osVersion": "26.1",
      "appVersion": "1.4.0 (52)",
      "sessionId": "5e6f…",
      "createdAt": "2026-12-01T09:00:10.000Z",
      "lastSeenAt": "2026-12-06T17:50:02.000Z"
    }
  ]
}
```

`devices` also lists phones registered before sessions existed (`sessionId: null`). Sessions have no `current` flag here: an API key isn't a session. On iOS, `deviceName` may be just "iPhone" (the real name needs an Apple entitlement the app doesn't have).

### `POST /v1/push/test`

Scope `push:test`. Sends a test push to every push device of the user. Body (optional; `title` up to 100 characters, `body` up to 300; any other field or a wrong type → `400 invalid_request`). Without them the push says "Notificación de prueba" / "Si ves esto, las notificaciones llegan a este teléfono.":

```json
{ "title": "Prueba", "body": "Hola desde la API" }
```

```bash
curl -s -X POST http://localhost:3000/v1/push/test \
  -H "Authorization: Bearer $FINNIT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title":"Prueba","body":"Hola desde la API"}'
```

Response: one entry per device, with Expo's ticket or its error.

```json
[
  { "deviceId": "9a8b…", "status": "ok", "ticketId": "019b…" },
  { "deviceId": "7c6d…", "status": "error", "error": "DeviceNotRegistered" }
]
```

A device Expo answers `DeviceNotRegistered` for is removed, as the dispatcher does. With no devices, the list is empty (`[]`).

### `POST /v1/push/test/:deviceId`

Scope `push:test`. The same for one device (same optional body). `404 not_found` if the device doesn't exist or isn't the key's user's.

```bash
curl -s -X POST http://localhost:3000/v1/push/test/9a8b… \
  -H "Authorization: Bearer $FINNIT_API_KEY"
```

### How a test push behaves

- It goes out at once: quiet hours (22:00–09:00 Mexico City) and the user's push groups (Tarjetas, Pagos, Bancos, Movimientos, Soporte) don't apply.
- `data.type = 'test'`: tapping it just opens the app (`lib/push/routing.ts`).
- It isn't a `Notification`, so it isn't recorded in `PushDelivery` (that table is one row per notification); it's logged.
- It's sent through `PushSenderService` (`modules/push/push-sender.service.ts`), the same sender the every-minute dispatcher uses (chunking, tickets, `DeviceNotRegistered` handling).
- Expo push needs a real phone with a build that has push credentials (not the simulator). Finnit Dev and Finnit Beta need their own push credentials (`docs/operations/ios-release.md`).

## Errors

REST errors are JSON with a machine-readable `error`:

| Status | `error` | When |
|---|---|---|
| 400 | `invalid_request` | A body with unknown fields or wrong types. |
| 401 | `invalid_api_key` | Missing or malformed `Authorization` (a JWT isn't accepted), unknown key, revoked, expired, or its user is disabled or deleting their account. |
| 403 | `insufficient_scope` | The key doesn't have the route's scope; `required` lists the scopes it needs. |
| 404 | `not_found` | `POST /v1/push/test/:deviceId` with a device that isn't the user's. |
| 429 | `rate_limited` | Too many requests for this key (see below); `Retry-After` says how many seconds to wait. |

```json
{ "error": "insufficient_scope", "required": ["push:test"], "message": "This API key needs the scope push:test" }
```

## Rate limits

Per key (`ApiKeyThrottlerGuard`, its own `apiKey` throttler keyed on the key's id, in memory per API instance):

| Routes | Limit |
|---|---|
| Every `/v1` route | 60 requests per minute |
| `POST /v1/push/test`, `POST /v1/push/test/:deviceId` | 10 requests per minute |

Over the limit: `429 rate_limited` with `Retry-After`.

## Online docs

The API serves its own reference (`apps/api/src/modules/api-docs/`, OpenAPI from `@nestjs/swagger`), behind **HTTP Basic** with the same email and password as signing in (`DocsAuthGuard`). Users who only sign in with Google or Apple have no password, so they can't open them; disabled users can't either. Unknown emails take as long as wrong passwords. After 10 failed attempts from one IP in 15 minutes it answers `429` with `Retry-After` (the browser's first request without credentials doesn't count). Every page is sent with `Cache-Control: no-store` and `X-Robots-Tag: noindex`.

| URL | Who | What |
|---|---|---|
| `/docs` | Any user with a password | Index linking the others. |
| `/docs/client` (+ `/docs/client/openapi.json`) | Any user with a password | Scalar reference of the developer API (OpenAPI of `/v1`), with "Try it" using an API key. |
| `/docs/internal` (+ `/docs/internal/openapi.json`) | Admins (`User.role = admin`) | Every REST route (`/v1`, uploads and the other file endpoints), with "Try it" using a JWT. |
| `/docs/internal/graphql` | Admins | GraphiQL that browses the schema and runs queries with a pasted `Bearer` access token. Its schema comes from `/docs/internal/graphql/introspection.json` (built from the schema in memory; SDL at `/docs/internal/graphql/schema.graphql`), so it works in production, where the GraphQL endpoint doesn't answer introspection. |

The browser asks for the email and password; it remembers them until it's closed. Scalar and GraphiQL load from jsDelivr with pinned versions and Subresource Integrity. The web's Ajustes → "Desarrolladores" links to `/docs/client` (`NEXT_PUBLIC_API_DOCS_URL`, see [deployment.md](../operations/deployment.md#developer-api-and-online-docs)).

## Security notes

- Keys are bearer secrets: anyone with one acts as its user within its scopes. Keep them out of repositories and logs, give each script its own key with only the scopes it needs, and set an expiry.
- Only the sha256 is stored; a leaked database doesn't give working keys. A lost secret can't be recovered: revoke the key and create another.
- `/v1` never returns tokens, push tokens, key hashes or secrets.
- A key can't call GraphQL and a JWT can't call `/v1`: the two auth paths are separate (`JwtAuthGuard` vs `ApiKeyGuard`). `auth-surface.spec.ts` fails on any route without a guard that isn't on the public allowlist (the docs are allowed only on `ApiDocsController` with `DocsAuthGuard`), and on `ApiKeyGuard` / `ScopesGuard` outside `/v1`.
- Every `/v1` query filters by the key's user; a device id of another user is `404`, not `403`, so ids can't be probed.
- Revoking a session from "Desarrolladores" (or `revokeSession`) ends it on its next request and stops its phone's pushes; changing the password or disabling the user ends every session.
- The online docs check the password like `signIn` and are throttled per IP; `/docs/internal` also requires an admin.
