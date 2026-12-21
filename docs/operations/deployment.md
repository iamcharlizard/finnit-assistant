# Deployment

The API (`apps/api`) runs on a Hetzner CAX11 server (ARM, Nuremberg) managed with **Dokploy**. Each environment has its own PostgreSQL on the same server, inside Dokploy's Finnit project. The server is shared with other projects.

## Environments

| Environment | Branch | Image tag | Domain | App / database in Dokploy |
|---|---|---|---|---|
| **production** | `main` | `latest` | `api.<domain>` | `finnit-api` / `finnit-db` |
| **testing** | `testing` | `testing` | `api-test.<domain>` | `finnit-api-test` / `finnit-db-test` |

Workflow: `feature/*` → PR to `testing` (deployed to testing, where you test it) → PR from `testing` to `main` (deployed to production).

Each environment has its own database and its own `JWT_SECRET`: testing's data and sessions never touch production.

## How it works

```
push a main o testing ──► GitHub Actions (runner arm64)
                           1. docker build (apps/api/Dockerfile)
                           2. smoke test: Postgres 18 temporal + migraciones + /health + create-master/signIn/me
                           3. push a ghcr.io/iamcharlizard/finnit-api:{sha-xxxxxxx, latest|testing}
                           4. POST /api/application.deploy en Dokploy (app del ambiente)
                                    │
                                    ▼
                        Dokploy descarga la imagen y reinicia el contenedor
                        └─ docker-entrypoint.sh: prisma migrate deploy → node dist/main.js
```

(Push to `main` or `testing` → build, smoke test with a temporary Postgres, push to GHCR, deploy call to Dokploy → Dokploy pulls the image and restarts the container, which runs migrations and then the API.)

- Workflow: [`.github/workflows/deploy-api.yml`](../../.github/workflows/deploy-api.yml). It runs on push to `main` or `testing` with changes to the API, the database or the lockfile. Also manually from *Actions → Deploy API → Run workflow*, picking the branch.
- Migrations are applied when the container starts. They must be **backwards-compatible**: during the restart, the previous container keeps serving with the already migrated schema. A migration reaches testing first, so problems are caught there before production.
- Testing the image locally: `docker build -f apps/api/Dockerfile -t finnit-api:local . && apps/api/scripts/smoke-test.sh finnit-api:local`

## Setting up an environment in Dokploy

Repeat these steps for each environment, using the values in the table below.

| | production | testing |
|---|---|---|
| Database (*App Name*) | `finnit-db` | `finnit-db-test` |
| App (*App Name*) | `finnit-api` | `finnit-api-test` |
| Image | `ghcr.io/iamcharlizard/finnit-api:latest` | `ghcr.io/iamcharlizard/finnit-api:testing` |
| Domain | `api.<domain>` | `api-test.<domain>` |
| `GRAPHQL_PLAYGROUND` / `GRAPHQL_INTROSPECTION` | `false` | `true` (useful to explore the schema) |
| API memory (limit / reservation) | 512 MB / 256 MB | 256 MB / 128 MB |
| API CPU (limit / reservation) | 1 / 0.25 | 0.5 / — |
| Database memory (limit / reservation) | 1 GB / 256 MB | 512 MB / 128 MB |

### 1. Database

1. In the **Finnit** project: **Create Service → Database → PostgreSQL**.
   - *App Name* per the table; database `finnit`; user `finnit`.
   - Password: use Dokploy's generator, or `openssl rand -hex 24`. Avoid characters like `+ / = @`, because they break `DATABASE_URL`.
   - Image: `postgres:18` (same version as in development and in the smoke test).
   - Do **not** set an *External Port*: the database must only be reachable inside Docker's network.
2. Deploy. In the connection tab, copy the **Internal Connection URL** as is (the host carries a random suffix).
3. **Advanced → Resources**: limits per the table.
4. **Backups** (at least in production): an S3 destination (*Settings → S3 Destinations*) and a daily backup.

### 2. Application

1. **Create Service → Application** with the table's *App Name*.
2. **Provider → Docker**: the table's image. Leave *Registry URL*, *Username* and *Password* empty (the GHCR package is public).
3. **Environment**:
   ```
   DATABASE_URL=<Internal Connection URL de la base de este ambiente>
   JWT_SECRET=<openssl rand -hex 32, distinto por ambiente>
   NODE_ENV=production
   PORT=3000
   GRAPHQL_PLAYGROUND=<según la tabla>
   GRAPHQL_INTROSPECTION=<según la tabla>
   ```
   (`DATABASE_URL`: this environment's database Internal Connection URL; `JWT_SECRET`: `openssl rand -hex 32`, different per environment; the GraphQL flags per the table.)

   `NODE_ENV=production` in testing too: that way testing behaves like production. Without `JWT_SECRET` the API doesn't start.

   For files (statements and attachments), AI and banks (optional; without them the API starts, but uploading files answers 503):
   ```
   AWS_REGION=<región del bucket, p. ej. us-east-2>
   S3_BUCKET=<bucket del ambiente, ver "Almacenamiento de archivos">
   AWS_ACCESS_KEY_ID=<access key del usuario IAM del ambiente>
   AWS_SECRET_ACCESS_KEY=<secret del usuario IAM del ambiente>
   ANTHROPIC_API_KEY=<opcional>
   ANTHROPIC_WORKSPACE_ID=<solo si la llave no está ligada a un workspace de Anthropic>
   GOOGLE_API_KEY=<opcional: Google Cloud Translation para traducir las categorías que crean los usuarios; sin ella se traducen con IA>
   BANXICO_TOKEN=<opcional: token del SIE de Banxico para el tipo de cambio DOF/FIX del asesor>
   OPENAI_API_KEY=<opcional>
   GEMINI_API_KEY=<opcional>
   GOOGLE_CLIENT_IDS=<opcional: Client IDs de Google (web, iOS, Android) separados por comas; ver "Login con Google">
   SYNCFY_API_KEY=<opcional: conexión bancaria con Syncfy; ver "Conexión bancaria (Syncfy)">
   FINNIT_BFF_SECRET=<openssl rand -hex 32, el mismo que en la web de este ambiente>
   TRUST_PROXY_HOPS=<opcional; 1 por defecto: el proxy de Dokploy. 0 si la API se expone directo>
   MAIL_TRANSPORT=resend
   RESEND_API_KEY=<llave de Resend del ambiente>
   MAIL_FROM=Finnit <no-reply@finnit.app>
   WEB_APP_URL=<la web del mismo ambiente, p. ej. https://finnit.app>
   ```
   Meaning of each value: `AWS_REGION` the bucket's region (e.g. `us-east-2`); `S3_BUCKET` the environment's bucket (see [File storage (S3)](#file-storage-s3)); the AWS keys are the environment's IAM user's; `ANTHROPIC_WORKSPACE_ID` only if the key isn't tied to an Anthropic workspace; `GOOGLE_API_KEY` Google Cloud Translation to translate the categories users create (without it, AI translates them); `BANXICO_TOKEN` Banco de México's SIE API token (free) for the official DOF/FIX dollar rates the advisor uses (without it, it says they aren't available; the host `www.banxico.org.mx` must be reachable); `GOOGLE_CLIENT_IDS` Google Client IDs (web, iOS, Android) comma-separated, see [Sign in with Google](#sign-in-with-google); `SYNCFY_API_KEY` bank connection, see [Bank connection (Syncfy)](#bank-connection-syncfy); `FINNIT_BFF_SECRET` the same value as this environment's web; `TRUST_PROXY_HOPS` 1 by default (Dokploy's proxy), 0 if the API is exposed directly; `MAIL_TRANSPORT`, `RESEND_API_KEY`, `MAIL_FROM` and `WEB_APP_URL` see [Email (Resend)](#email-resend).

   **Rate limiting:** public operations (`signIn`, `signInWithGoogle`, `refreshToken`, `requestPasswordReset`, `resetPassword`, `validateToken`, `joinWaitlist`) are limited per IP and per email (`@nestjs/throttler`, in memory) and answer `TOO_MANY_REQUESTS`. Since the web calls the API from its server, it sends the visitor's IP in `x-finnit-client-ip`; the API only trusts it if it comes with `x-finnit-bff-secret` = `FINNIT_BFF_SECRET`. Without the secret on both sides, every web visitor counts as a single IP.
4. **Domains**: the table's domain, *Path* `/`, *Container Port* `3000`, HTTPS with Let's Encrypt, *Strip Path* off. Create the DNS **A** record first (`api` or `api-test` → the server's IPv4).
5. **Advanced → Resources**: limits per the table.
6. Copy the `applicationId` (last segment of the app's URL in Dokploy).

### File storage (S3)

Every file (statements and transaction attachments) goes to a **private** bucket per environment. Only the API reads and writes them, with its IAM user's keys; there are never public or pre-signed URLs. Users download their files through the API (`GET /statements/:id/file`, `GET /attachments/:id/file`) with their token, and the API checks in the database that the file is theirs before reading it from S3. Object keys are `users/<userId>/<tipo>/<id>.<ext>`.

**1. Bucket**, one per environment (in the examples, `finnit-files-prod` and `finnit-files-test`), in `AWS_REGION`'s region:

| Setting | Value |
|---|---|
| Block Public Access | All 4 options on |
| Object Ownership | *Bucket owner enforced* (ACLs disabled) |
| Default encryption | SSE-S3 (or SSE-KMS with *Bucket Key*, and then `S3_KMS_KEY_ID`) |
| Versioning | On (protects against accidental deletes) |
| Lifecycle | Expire non-current versions after 30 days; abort incomplete *multipart uploads* after 7 days |
| CORS | None (the browser never talks to S3) |
| Static website hosting | Off |
| Server access logging / CloudTrail data events | Recommended in production |

**2. Bucket policy** (replace `<ACCOUNT_ID>`, the bucket and the IAM user). It rejects connections without TLS and any object access that doesn't come from the API's user:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::finnit-files-prod", "arn:aws:s3:::finnit-files-prod/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    },
    {
      "Sid": "OnlyTheApiReadsAndWritesObjects",
      "Effect": "Deny",
      "Principal": "*",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::finnit-files-prod/*",
      "Condition": {
        "ArnNotEquals": { "aws:PrincipalArn": "arn:aws:iam::<ACCOUNT_ID>:user/finnit-api-prod" }
      }
    }
  ]
}
```
The second rule only affects objects: your administrator user can still change the bucket's configuration.

**3. IAM user** `finnit-api-prod` (and `finnit-api-test` for its bucket), without console access, with only this policy:
```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
    "Resource": "arn:aws:s3:::finnit-files-prod/users/*"
  }]
}
```
If you use SSE-KMS, add `kms:Encrypt`, `kms:Decrypt` and `kms:GenerateDataKey` on that key. Generate an *access key*, put it in Dokploy (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) and rotate it periodically.

**4. Variables** in Dokploy: `S3_BUCKET`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and, optionally, `S3_KMS_KEY_ID` and `S3_EXPECTED_BUCKET_OWNER` (your *account id*: the API refuses to work if the bucket belongs to another account).

In local development, the `s3` service in `docker-compose.yml` (s3mock on port 9090) replaces AWS; the variables are in `apps/api/.env.example`.

### AI models

Banks without a local parser are read with AI. The available models are in the `AiModel` catalog (Anthropic, OpenAI and Gemini):

- The `aiModels` query lists the catalog and says for each model whether it's active, whether it's the default and whether it can be used (`usable`): active **and** with its provider's key configured.
- Only administrators can turn models on or off, pick the default or change the order, from the panel (`/admin/ai`) or with `updateAiModel`, `createAiModel` and `deleteAiModel`.
- Each AI feature (today only `statement_parsing`, "Leer estados de cuenta en PDF") can be turned off and have its own model, with or without falling back to the other active models (`aiFeatures`, `updateAiFeature`). Turned off, those statements end up `failed`.
- The default model is tried first; if it fails, the other active models with PDF support, in `sortOrder` order. A deactivated model is never used.
- Keys go per provider in the `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and `GEMINI_API_KEY` variables, never in the database.

The PDF is sent to the provider's API. If no model is usable, those statements end up `failed` with a message saying so.

### Category translation

Categories are stored with their original English name and a translation per language (es, en). The default ones come translated. The ones a user creates or renames are translated with **Google Cloud Translation** (`GOOGLE_API_KEY`).

To get the key, in Finnit's Google Cloud project:
1. Enable the *Cloud Translation API*.
2. Create an API key restricted to that API.

If Google fails, the `translation` AI feature is used. If that fails too, the text is stored as is in both languages. It never blocks creating the category.

### Bank connection (Syncfy)

- `SYNCFY_API_KEY` enables the bank connection. Each key (sandbox or production) sees its own users and connections.
- **Testing uses the production key for now**, to test with real banks. Consequences:
  - Testing's connections count toward the Syncfy plan's limit.
  - Testing also syncs at 7:00 and 15:00, and those syncs log in to the real banks.
  - Data doesn't mix with production: the Syncfy user is created with the Finnit user's id (`id_external`), and each database has different ids.
  - To test without real banks, switch to the sandbox key; connections created with one key aren't visible with the other.
- The app (web or mobile) gets a token with `createBankConnectSession` and sends the bank's username, password and codes straight to Syncfy with `@finnit/bank-connect`; if the bank needs something the native form doesn't support, the web opens Syncfy's widget. Finnit stores only Syncfy's ids, never the bank's username or password.
- The API syncs at 7:00 and 15:00 (Mexico City), only with `NODE_ENV=production` (production and testing). Locally it never runs, so it doesn't log in to the bank with a copy of real data.
- An administrator turns sync off or on for everyone in the web panel, **Configuración global → Bancos** (`/admin/settings/banks`, `GlobalSettings.bankSyncEnabled`), without redeploying. Turned off, scheduled syncs don't run, "Sincronizar ahora" fails and nobody can connect a bank; users see a notice in Bancos conectados. Use it if Syncfy stops responding (e.g. `HTTP 402 Payment Required` when a trial ends). The `BANK_SYNC_SCHEDULED` variable no longer exists.
- Each user can pause one of their banks ("Pausar sincronización" in Bancos conectados, `setBankConnectionPaused`): neither the scheduled nor the manual sync touches it until they resume it.
- Each sync asks Syncfy to log in to the bank at most every 20 h per connection (or every hour if the user asks) and respects `ready_in`; reads are incremental (`dt_refresh_from`) and it retries with backoff on 429/5xx.
- To adopt a connection created outside the app (tests): `linkSyncfyUser(email, syncfyUser)` (administrators only) and then `registerBankConnection(idCredential)` as that user.
- Deleting a connection in Finnit doesn't delete it in Syncfy; do it from Syncfy.
- Check your Syncfy plan's limit (credentials and transactions) before opening it to more users.

### Master user and access

There's no open sign-up: an administrator adds each person in the web panel (`/admin/users`). Each environment needs a **master user**, who can appoint other administrators. Create it after the first deployment with migration `20261014090000_admin_access_and_ai_features`:

1. In Dokploy, open the environment's app → **Docker Terminal** (or `docker exec -it <contenedor> sh` on the server).
2. Run:
   ```
   node /repo/apps/api/dist/scripts/create-master.js --email <tu correo> --name "<tu nombre>"
   ```
   Dokploy's terminal opens at `/`; the container's code is in `/repo`, hence the full path. The command asks for the password without showing it (at least 10 characters). Don't put it on the command line: it would stay in the history.
3. Sign in to the web with that email and password, or with Google if the email is a Google account's.

- If there's already a master, the command refuses; with `--replace` it hands the role to another user (the previous one stays an administrator).
- If the master loses their password, run the command again with their email: it sets the new password and closes their sessions.
- Disabling a user or changing their password closes their open sessions (within 15 minutes at most, the access token's life).

### Sign in with Google

Google only signs in: the person gets in if their Google email is an added, active user's. It never creates accounts.

**1. Project and consent screen** (once, it serves every environment), at [console.cloud.google.com](https://console.cloud.google.com):
1. Create the `Finnit` project.
2. *Google Auth Platform → Get started*: app name "Finnit", support email, **External** audience, contact email.
3. *Branding*: home page, privacy policy and authorized domain `<domain>`. Without a logo, brand verification isn't needed.
4. *Data access*: only `openid`, `email` and `profile`. They're non-sensitive scopes, without Google review.
5. *Audience*: **Publish app** (move to "In production"). In "Testing" only the test emails you add there get in, up to 100.

**2. OAuth clients** (*Google Auth Platform → Clients → Create client*):

| Client | Type | Configuration |
|---|---|---|
| Finnit Web | Web application | Origins: `http://localhost:3001`, `https://app-test.<domain>`, `https://app.<domain>`. Redirect URIs: the same origins + `/api/auth/google/callback` |
| Finnit iOS | iOS | Bundle ID `com.karlhub.finnitapp` |
| Finnit Android | Android | Package `com.karlhub.finnitapp` + SHA-1 of the signing key: the debug one (`keytool -list -v -keystore ~/.android/debug.keystore -storepass android`) for development, and the release / Play App Signing one when publishing (one client per key) |

Vercel previews with a random URL can't use Google: only registered domains.

**3. Variables:**

| Where | Variable | Value |
|---|---|---|
| API (Dokploy, each environment) | `GOOGLE_CLIENT_IDS` | Web, iOS and Android Client IDs, comma-separated |
| Web (Vercel, each environment) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Finnit Web"'s Client ID and secret |
| Mobile (`apps/finnit-app/.env`) | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME` | Web Client ID, iOS Client ID and the iOS client's *iOS URL scheme* |

On mobile, Google sign-in needs a *development build* (`npx expo run:ios` / `run:android` or EAS); it doesn't work in Expo Go.

### Email (Resend)

The API sends the password reset and privacy PIN reset emails (`MailModule`, `src/modules/mail/`). `MAIL_TRANSPORT=resend` sends them through [Resend](https://resend.com)'s HTTP API; `console` (the default) only writes them to the log, for development. With `resend` and no `RESEND_API_KEY` or `MAIL_FROM`, the API refuses to start. The transport never logs the body (it carries single-use links).

1. In Resend → **Domains → Add domain** (`finnit.app`, or a subdomain such as `mail.finnit.app`), and add the DNS records it shows (SPF `TXT`/`MX` on `send.<domain>`, DKIM `TXT` `resend._domainkey`; a DMARC `TXT` on `_dmarc` is recommended). Wait until it says *Verified*.
2. **API Keys → Create API key** with *Sending access* restricted to that domain, one per environment.
3. In the environment's API app: `MAIL_TRANSPORT=resend`, `RESEND_API_KEY=<key>`, `MAIL_FROM=Finnit <no-reply@finnit.app>` (an address on the verified domain) and `WEB_APP_URL` = that environment's web (production `https://finnit.app`). Links are `${WEB_APP_URL}/reset-password?token=…` (15 minutes, single use, ends every session) and `${WEB_APP_URL}/settings/privacy/reset?token=…` (30 minutes). The phone opens them in the app when it is installed; see [Universal links](#universal-links-reset-emails-open-the-app).

`requestPasswordReset` answers `true` whether the email exists or not, also when sending fails (the error is logged without the link).

### 3. GitHub secrets

In the repo: *Settings → Environments → New environment*, with the environment's exact name (`production` or `testing`). In each, add these **Environment secrets**:

| Secret | Value |
|---|---|
| `DOKPLOY_URL` | `https://panel.<panel-domain>` (no trailing `/`). Same in both |
| `DOKPLOY_API_KEY` | Dokploy → *Profile → API/CLI → Generate token*. Can be the same in both |
| `DOKPLOY_APPLICATION_ID` | The `applicationId` of **that environment's** app |
| `DOKPLOY_OCR_APPLICATION_ID` | The `applicationId` of that environment's OCR app (see [OCR (internal service)](#ocr-internal-service)) |

Optional: in `production` turn on *Required reviewers* to approve each deployment by hand.

### 4. First deployment

Push to the environment's branch or use *Actions → Deploy API → Run workflow* picking the branch. Check `https://<environment domain>/health` → `{"status":"ok"}`.

## OCR (internal service)

The `ocr` service ([`apps/ocr`](../../apps/ocr/README.md)) reads receipt photos and scanned PDFs with RapidOCR (PP-OCRv5). It's a separate image so its CPU and memory use don't affect the API. **It has no domain**: only the API calls it, over Dokploy's internal network, with a shared token. Design and measurements: [`docs/architecture/document-ocr.md`](../architecture/document-ocr.md).

```
push a main o testing con cambios en apps/ocr ──► GitHub Actions (runner arm64)
   1. docker build --target test → pytest dentro de la imagen (imágenes sintéticas)
   2. docker build → smoke test: sin token no arranca, /health, 401, OCR de un ticket generado con QR
   3. push a ghcr.io/iamcharlizard/finnit-ocr:{sha-xxxxxxx, latest|testing}
   4. POST /api/application.deploy en Dokploy (DOKPLOY_OCR_APPLICATION_ID del ambiente)
```

(Push to `main` or `testing` with changes in `apps/ocr` → pytest inside the image with synthetic images → smoke test (doesn't start without a token, `/health`, 401, OCR of a generated receipt with a QR) → push to GHCR → deploy in Dokploy.)

Workflow: [`.github/workflows/deploy-ocr.yml`](../../.github/workflows/deploy-ocr.yml). It can also be run by hand (*Actions → Deploy OCR → Run workflow*).

| | production | testing |
|---|---|---|
| App (*App Name*) | `finnit-ocr` | `finnit-ocr-test` |
| Image | `ghcr.io/iamcharlizard/finnit-ocr:latest` | `ghcr.io/iamcharlizard/finnit-ocr:testing` |
| Domain | None | None |
| Memory (limit / reservation) | 1 GB / 256 MB | 768 MB / 128 MB |
| CPU (limit / reservation) | 1 / — | 0.5 / — |
| Extra variables | `OCR_THREADS=1` | `OCR_THREADS=1`, `OCR_PDF_DPI=150` |

Why those values (measured on arm64, see phase 0 in `docs/architecture/document-ocr.md`): ~160 MB idle, ~0.6 GB peak with photos and ~0.8 GB with PDF pages at 200 dpi (~0.57 GB at 150 dpi). With `OCR_MAX_CONCURRENCY=1` (the default) there's only one job at a time. `OCR_THREADS` must equal the CPU limit rounded up: ONNX Runtime doesn't see the CPU quota and with more threads it gets 3–4× slower. If photos take too long on the server and the machine has free CPU, raise production to CPU 2 with `OCR_THREADS=2`. If the server's memory isn't enough, stop `finnit-ocr-test` when you don't use it: testing's API answers with a typed error while it's down.

### Creating the app (per environment)

1. In the **Finnit** project: **Create Service → Application** with the table's *App Name*.
2. **Provider → Docker**: the table's image. The `finnit-ocr` GHCR package must be public (*GitHub → Packages → finnit-ocr → Package settings → Change visibility*), like `finnit-api`; if you leave it private, configure *Registry URL* `ghcr.io` with a token with `read:packages`.
3. **Environment**:
   ```
   OCR_SERVICE_TOKEN=<openssl rand -hex 32, distinto por ambiente>
   OCR_THREADS=1
   ```
   plus the table's extra variables (`OCR_SERVICE_TOKEN`: `openssl rand -hex 32`, different per environment). Optional (with their defaults): `OCR_MAX_CONCURRENCY=1`, `OCR_REQUEST_TIMEOUT_SECONDS=30`, `OCR_PDF_TIMEOUT_SECONDS=300`, `OCR_MAX_UPLOAD_MB=15`, `OCR_PDF_DPI=200`. Without `OCR_SERVICE_TOKEN` the container doesn't start.
4. **Domains**: none. **Advanced → Ports**: none published. The container listens on port `8090` inside Dokploy's network.
5. **Advanced → Resources**: limits per the table.
6. Deploy. **Logs** must show `models loaded (PP-OCRv5)`; the image's healthcheck queries `/health`.
7. Copy the `applicationId` and add it as the `DOKPLOY_OCR_APPLICATION_ID` secret in the environment's GitHub environment (see [GitHub secrets](#3-github-secrets)).

### Connecting the API

In the same environment's API app:
```
OCR_SERVICE_URL=http://<App Name de la app de OCR>:8090
OCR_SERVICE_TOKEN=<el mismo valor que en la app de OCR>
```
(`OCR_SERVICE_URL`: the OCR app's App Name; `OCR_SERVICE_TOKEN`: the same value as in the OCR app.) Use the exact name Dokploy shows for the OCR app (if it added a random suffix, include it), as with the database host. To check from the API's terminal: `node -e "fetch('http://<host>:8090/health').then(r=>r.text()).then(console.log)"` → `{"status":"ok","engine":"rapidocr","models":"PP-OCRv5"}`.

Timeouts for the API's client: a photo takes a few seconds (30 s max in the service, plus up to 30 s of waiting if another job is running); a PDF, ~7 s per page (max `OCR_PDF_TIMEOUT_SECONDS`). `503 busy` and `504 timeout` responses can be retried later.

### Measuring on the server

[`apps/ocr/scripts/benchmark.sh`](../../apps/ocr/scripts/benchmark.sh) starts the image with a memory limit, sends files (photos to `/v1/image`, PDFs to `/v1/pdf`) and shows latency, server timings and the number of lines and QRs (never the text read), plus idle memory, the peak (the cgroup's `memory.peak` and `docker stats`) and whether there was an OOM. It uses port `127.0.0.1:18090` and deletes the container when done. It needs `bash`, `curl` and `awk`.

1. Copy the script and some test photos to the server (they're personal data: delete them when done):
   ```
   ssh <servidor> mkdir -p ocr-bench
   scp apps/ocr/scripts/benchmark.sh tickets/*.jpg <servidor>:ocr-bench/
   ```
2. Image: after the first deployment the script pulls `ghcr.io/iamcharlizard/finnit-ocr:latest`. Before that, build it on the Mac (it's arm64, like the CAX11) and copy it:
   ```
   docker build -t finnit-ocr:local apps/ocr
   docker save finnit-ocr:local | gzip > /tmp/finnit-ocr.tar.gz
   scp /tmp/finnit-ocr.tar.gz <servidor>:ocr-bench/
   ```
3. On the server (Docker requires `sudo`):
   ```
   cd ocr-bench && chmod +x benchmark.sh
   # Con la configuración recomendada para producción (1 GB, 1 CPU):
   sudo ./benchmark.sh -m 1g -c 1 -n 3 *.jpg
   # Con 2 CPU, para comparar:
   sudo ./benchmark.sh -m 1g -c 2 -n 3 *.jpg
   # Con la imagen copiada en vez de la de GHCR:
   sudo ./benchmark.sh -l finnit-ocr.tar.gz -i finnit-ocr:local -m 1g -c 1 *.jpg
   # Un PDF (máximo 3 páginas) con la configuración de testing:
   sudo ./benchmark.sh -m 768m -c 0.5 -e OCR_PDF_DPI=150 -P 3 -n 1 estado.pdf
   ```
   (The runs: production's recommended configuration (1 GB, 1 CPU); 2 CPUs to compare; the copied image instead of GHCR's; one PDF, at most 3 pages, with testing's configuration.) Options: `-i` image, `-l` tar to load, `-m` memory, `-c` CPU, `-t` threads (by default, the CPU rounded up), `-n` runs per file, `-P` PDF pages, `-e VAR=value` extra variables, `-p` port.
4. Note in `docs/architecture/document-ocr.md` (phase 0) the latency per photo, the memory peak and whether there was an OOM, and adjust the table's limits if needed. Then delete the photos: `rm -rf ~/ocr-bench`.

### OCR rollback

Each deployment publishes `sha-<commit>`. In Dokploy change the image of `finnit-ocr` (or `finnit-ocr-test`) to `ghcr.io/iamcharlizard/finnit-ocr:sha-<previous commit>` and press *Deploy*; to go back to the automatic flow, return to `:latest` or `:testing`. The service keeps no state and has no migrations. If it has to be turned off, the API keeps working: receipts and scanned PDFs stay pending or move to the AI fallback, depending on its configuration.

## Web app

The web (`apps/web`) is deployed on **Vercel**. Meanwhile it's tested locally against testing's API:

1. In `apps/web/.env.local`: `FINNIT_API_URL=https://api-test.<domain>`
2. `pnpm web:dev` and open http://localhost:3001.

Only the Next server talks to the API: the browser calls the web's own `/api/graphql`, which adds the token from httpOnly cookies. That's why the API needs no CORS for the web. The web's variables:

- `FINNIT_API_URL`: the API of the same environment (testing → `api-test`, production → `api`).
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: the "Finnit Web" client (see [Sign in with Google](#sign-in-with-google)). Without them, the Google button says it's unavailable.
- `FINNIT_BFF_SECRET`: the same value as its environment's API (rate limiting per visitor, see [Application](#2-application)).
- `FINNIT_THEME`: the whole site's palette: `finnit` (default), `glass`, `suave` or `mono`. Users only pick light or dark; administrators can preview another palette in their browser from the profile menu → "Vista previa de tema" (cookie `finnit-theme-preview`, changes nothing for others).
- `FINNIT_SITE_URL`: the public domain (e.g. `https://finnit.app`) for the canonical link, the sitemap and link previews. On Vercel, without it the project's production domain is used.

- `APPLE_APP_IDS`, `ANDROID_APP_LINKS`: the apps that open this web's reset links, see [Universal links](#universal-links-reset-emails-open-the-app).

### Universal links (reset emails open the app)

The web serves `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` (route handlers in `apps/web/app/.well-known/`, public, `application/json`, no redirects). They say which apps may open `/reset-password*` and `/settings/privacy/reset*`; any other path stays in the browser. Each web deployment lists its own environment's apps:

- `APPLE_APP_IDS`: `TEAMID.bundleId`, comma-separated (team `DBLC2KXWY6`). List every app whose API sends links to this web (that API's `WEB_APP_URL`), i.e. whose `EXPO_PUBLIC_WEB_URL` is this web. Today Finnit and Finnit Beta (`.env.preview`) use production's API and Finnit Dev (`.env.development`) uses testing's, so production's web: `DBLC2KXWY6.com.karlhub.finnitapp,DBLC2KXWY6.com.karlhub.finnitapp.beta`; testing's web: `DBLC2KXWY6.com.karlhub.finnitapp.dev` (and `EXPO_PUBLIC_WEB_URL` in `.env.development` = testing's web host). Check each env file's `EXPO_PUBLIC_GRAPHQL_URL` if that changes. If two listed apps are installed on one phone, iOS opens the first one listed.
- `ANDROID_APP_LINKS`: `package:SHA256` pairs, comma-separated; a package may appear several times (upload key and Play's app signing key), e.g. `com.karlhub.finnitapp:AB:CD:…`. Get the fingerprint with `eas credentials -p android` (pick the build profile → *Keystore* → "SHA256 Fingerprint"); for Play-distributed builds also add *Play Console → Test and release → App integrity → App signing key certificate → SHA-256*. Local Debug builds use the debug keystore (`keytool -list -v -keystore android/app/debug.keystore -storepass android`).

Without them the files list no apps (and links always open the web). Check with `curl -i https://finnit.app/.well-known/apple-app-site-association` (200, `application/json`, no redirect) and Google's [Statement List tester](https://developers.google.com/digital-asset-links/tools/generator).

On the app side (`apps/finnit-app/app.config.ts`): `ios.associatedDomains: applinks:<host>` and Android `intentFilters` (`autoVerify`) for the host of `EXPO_PUBLIC_WEB_URL` (production `finnit.app`). The App ID needs the **Associated Domains** capability: EAS enables it on the next `eas build` (or turn it on in the Apple Developer portal → Identifiers → the bundle id → Associated Domains, for each of production, beta and dev). It needs a new native build (`pnpm prebuild` + install, or `eas build`), not an OTA update. Apple fetches the file through its CDN when the app is installed (and refreshes it now and then), so after changing `APPLE_APP_IDS` reinstall the app to test.

### Landing and Vercel Web Analytics

`/` is the public landing (what Finnit is and the waitlist); the app is still invitation-only. The list's emails are at `/admin/waitlist`.

To count visits:

1. In Vercel, the web's project → **Analytics** → **Enable**. It adds the `/_vercel/insights/*` routes on the next deploy (`proxy.ts` already lets them through).
2. Redeploy. The browser's *Network* tab must show a `…/view` request with 200, also without a session.
3. The data shows in the project's dashboard → **Analytics**: visitors, page views, referrers, countries, devices and browsers.

The component is in the root layout (`components/web-analytics/site-analytics.tsx`). Before sending, it strips the query string from URLs (it only keeps `utm_*`/`ref` on `/`) and doesn't count `/admin`. In development it sends nothing, it only logs to the console.

Plans: **Hobby** has 50,000 events a month and one month of history, without custom events or UTM, and it's only for non-commercial use. On **Pro** custom events count (the landing sends `waitlist_joined` with `placement`) and there are 12 months of history. **Web Analytics Plus** (+10 USD a month) adds UTM reports and 24 months.

## Copying a production or testing database to local

`pnpm db:pull <production|testing>` replaces the local database (`DATABASE_URL` from `packages/database/.env`, must be on `localhost`) with a copy of the environment. It backs up the local database first.

The databases publish no port, so the script goes over SSH to the server and runs `pg_dump` inside the environment's database container. The copy comes back over the same connection. `pg_restore` runs inside the local `finnit-postgres` container, so nothing needs installing on the Mac.

1. Copy `packages/database/.env.remote.example` to `packages/database/.env.remote` (ignored by git) and set `SERVER_SSH` (`user@server` or an alias from `~/.ssh/config`). The container is found by name alone: `finnit-db-<suffix>` for production and `finnit-db-test-<suffix>` for testing. If it doesn't match, set `<ENV>_DB_CONTAINER`. The database and user are read from the container (`POSTGRES_DB`, `POSTGRES_USER`). If the server's user needs `sudo` for Docker, set `REMOTE_DOCKER=sudo -n docker` and allow passwordless `sudo` only for Docker (`/etc/sudoers.d/`): the script can't type passwords.
2. Check the connection without copying anything: `pnpm db:pull testing --check`.
3. Copy the environment: `pnpm db:pull testing`. It asks you to type the environment's name to confirm; `--yes` skips it.

What it does:

- Turns off IPv6 on the Mac's network services while it talks to the server (asks for `sudo`) and turns it back on when done, also if something fails or you cancel with Ctrl-C. Also, `ssh` is forced to IPv4. `--keep-ipv6` leaves IPv6 as is.
- Backs up the local database to `packages/database/backups/local/<base>-<fecha>.dump` (ignored by git).
- If restoring fails, it puts the local database back as it was using that backup.
- Deletes the environment's copy when done, because it contains real data; `--keep-dump` keeps it. If restoring fails, the copy stays for inspection.
- If the repo has newer migrations than the environment, run `pnpm db:migrate:deploy` afterwards. Restart the local API, because its connections were closed.

To go back to a local backup: `pnpm db:pull --restore backups/local/<archivo>.dump`. Before replacing the database, it also backs up the current one.

## Copying testing to production

`pnpm db:promote` replaces production's database with a copy of testing's. It uses the same `packages/database/.env.remote` as `db:pull`.

1. Compare the two databases without copying anything: `pnpm db:promote --check`. It shows each one's size, users, movements and last migration, and the migrations only one of them has.
2. Copy: `pnpm db:promote`. It asks you to type `production` to confirm; there's no `--yes`.
3. Restart production's API in Dokploy.

What it does:

- If testing has migrations production doesn't, it stops: production's code would run on a newer schema. Ideally deploy `main` with those migrations first; `--allow-newer-schema` allows it anyway. Migrations only production has are applied when its API restarts.
- Backs up production on the Mac: `packages/database/backups/production/production-before-promote-<fecha>.dump` (ignored by git; it's real data).
- Restores testing into a new database inside production's container (`<base>_incoming_<fecha>`), with production running. If it fails, it drops it and production stays intact. If both databases are on the same SSH server, the copy goes container to container without passing through the Mac.
- Checks the copy (migrations and users equal to testing), gives it a new offline-sync database id (`SyncRetention.databaseId`, nothing else in it changes) and swaps it by name: production becomes `<base>_before_<fecha>`, which stays on the server, and the copy takes its name. Connections to production close for a moment.
- Turns off IPv6 while talking to the server, like `db:pull` (`--keep-ipv6` leaves it).

Production ends up with testing's users, passwords, bank connections and files. Files live in each environment's S3 bucket, so the copied rows may point to keys production's bucket doesn't have. If the JWT secrets differ, users sign in again.

To go back: `pnpm db:promote --list` shows the databases kept next to production and `pnpm db:promote --rollback <base>_before_<fecha>` brings one back. The production of that moment is kept as `<base>_rolledback_<fecha>`. Kept databases aren't deleted on their own: when they're no longer needed, `DROP DATABASE "<nombre>";` inside production's container.

Phones: with the new database id, every phone that syncs with production downloads everything again (its pending changes are kept and sent after). A phone still holding a cursor from before the database id existed (it hasn't synced since this API version) isn't reset by the id alone. The copied rows keep testing's transaction ids (`syncTxid`), so if testing's ids are ahead of production's, a few rows may reach phones only once production's counter passes them.

## Copying production to testing

`pnpm db:refresh-testing` replaces testing's database with a cleaned copy of production's, so the testing API (Finnit Dev / Beta) has the real data. The phone keeps one offline copy per API host, so testing's and production's copies never mix. It uses the same `packages/database/.env.remote` as `db:pull` and `db:promote` (they share `packages/database/scripts/lib/remote-db.sh`).

1. Compare without copying anything: `pnpm db:refresh-testing --check`.
2. Copy: `pnpm db:refresh-testing`. It asks you to type `testing` to confirm.
3. Restart testing's API in Dokploy (it applies testing's migrations to the copy), then sign in again in Finnit Dev / Beta.

What it does:

- If production has migrations testing doesn't, it stops: testing's code would run on a newer schema. Deploy them to testing first; `--allow-newer-schema` allows it anyway. Migrations only testing has are applied when its API restarts.
- Backs up testing on the Mac: `packages/database/backups/testing/testing-before-refresh-<fecha>.dump` (ignored by git).
- Restores production into `<base>_incoming_<fecha>` inside testing's container, with testing running; if anything fails, it drops it and testing stays intact.
- Checks the copy (migrations and users equal to production) and cleans it before it goes live (`packages/database/scripts/lib/refresh-testing-sanitize.sql`, one transaction, triggers off):
  - deletes every `PushDevice`: testing never pushes to real phones (they register again when they open Finnit Dev / Beta);
  - turns bank sync off (`GlobalSettings.bankSyncEnabled = false`): testing uses Syncfy's production key and the copy has production's credentials, so a sync would log in to the real banks. Keep it off;
  - deletes every `BankProviderUser`: deleting an account in testing purges its Syncfy user, which with the production key is production's. Without these rows testing knows none. Bank connections stay visible but can't sync, and connecting a new bank in testing won't work for users of the copy;
  - bumps every user's `tokenVersion`: every session ends;
  - offline sync: every row's and deletion's `syncTxid` goes to 0, `SyncRetention.tombstoneFloor` to the oldest transaction running in testing's Postgres, and a new `databaseId`. Every phone that syncs with testing gets `reset` (by the id, or by the floor for cursors without an id) and downloads everything again; its pending changes are kept and sent after, against production's data (some may be refused or turn into conflicts).
- Swaps it by name: testing becomes `<base>_before_<fecha>` (kept on the server) and the copy takes its name.

Files: each environment has its own S3 bucket, so attachments, statements, receipts and avatars of the copied rows point at keys testing's bucket doesn't have: they don't open in testing. New uploads in testing work.

To go back: `pnpm db:refresh-testing --list` and `pnpm db:refresh-testing --rollback <base>_before_<fecha>` (testing of that moment is kept as `<base>_rolledback_<fecha>`), then restart testing's API. Phones reset again (the old database has its own id). Kept databases hold real users' data: drop them when no longer needed, `DROP DATABASE "<nombre>";` inside testing's container.

### Feature flags stay per environment

Feature flags (`FeatureFlag`, `FeatureFlagUser`: which features each environment turns on, and for whom; admin panel → Configuración global → "Funciones") belong to the environment, not to the data. Both `db:promote` and `db:refresh-testing` keep the target's own flags: right after backing it up they save its flags as SQL (`packages/database/scripts/lib/feature-flags-dump.sql`) to `packages/database/backups/<environment>/<environment>-feature-flags-<fecha>.sql`, and before the swap they replace the copy's flags with them in one transaction (`save_feature_flags` / `restore_feature_flags` in `lib/remote-db.sh`). Flag users are put back only if the copy has that user (ids are the same in both environments), and a missing editor becomes null. A target without the table yet had none, so the copy's flags are cleared (everything off; the API recreates the catalog rows, off, on start). A copy whose schema predates the table can't take them: the script warns, and the saved file can be run by hand once that API has migrated.

## Developer API and online docs

Migration `20261210090000_sessions_api_keys_push_device_info` adds `UserSession`, `ApiKey` and columns to `PushDevice` (rollback in `packages/database/scripts/rollbacks/`). It's additive: old tokens (without a session id) keep working and get a session on their next refresh, so deploying it signs nobody out. Reference: [developer-api.md](../architecture/developer-api.md).

- **API: no new variables.** `FINNIT_BFF_SECRET` (already set on the API and the web) is also what lets the API trust the browser's user agent and IP the web forwards (`x-finnit-user-agent`, `x-finnit-client-ip`) for the session list.
- **Web: `NEXT_PUBLIC_API_DOCS_URL`** (Vercel, per environment): the API's public URL, used by Ajustes → "Desarrolladores" for its curl examples and the link to `/docs/client`. Without it the page uses `FINNIT_API_URL`; set it whenever `FINNIT_API_URL` is an internal address the browser can't reach.
- **Key prefix.** The API issues `fk_live_…` keys when `NODE_ENV=production` and `fk_test_…` otherwise. Testing also runs with `NODE_ENV=production`, so its keys are `fk_live_…` too; only local development issues `fk_test_…`. A key only works against the database it was created in.
- **Routes.** `/v1/*` (API key) and `/docs`, `/docs/client`, `/docs/internal`, `/docs/internal/graphql` (HTTP Basic with a user's email and password; `internal` only for admins) are served by the same container, behind Dokploy's proxy as `/graphql` and `/health`; nothing to configure. To check after a deploy: `https://<environment domain>/docs` asks for an email and password.
- **Rate limits** for `/v1` and `/docs` are in memory, per API instance (as the other limits).
- **Test pushes** use the same Expo access (`EXPO_ACCESS_TOKEN`, optional) as the dispatcher.

## Offline sync (mobile app)

The app keeps a copy of the user's data and syncs it with `syncChanges` (download) and `syncPush` (upload). What matters when operating the API:

- **Migrations `20261130090000_offline_sync` and `20261202090000_sync_maintenance`.** They add columns, indexes and triggers to about 37 tables in a single transaction. While they run, those tables are locked (`ACCESS EXCLUSIVE`): apply them at a low-traffic time. If the old container keeps serving during `migrate deploy`, its writes wait until the migration finishes. Both have rollbacks in `packages/database/scripts/rollbacks/` (`sync_maintenance`'s first).
- **Long transactions.** Each device's download advances up to the oldest transaction still open on the whole Postgres server (`pg_snapshot_xmin`). So a transaction open for minutes (a huge bank sync, a forgotten session with `BEGIN` in psql) stops every device's download while it lasts. Nothing is lost, but nothing new arrives. The API closes its own sessions that sit idle in a transaction (`idle_in_transaction_session_timeout` = 60 s in `PrismaService`); for yours, close the session or `ROLLBACK`. `pg_dump` and `pnpm db:pull` don't hold it back, because they only read.
- **Retention.** Every day at 4:15 (Mexico City), `SyncRetentionService` deletes deletions (`SyncTombstone`) and received changes (`SyncOperation`) older than 90 days, and stores how far it deleted in `SyncRetention.tombstoneFloor`. A device that didn't sync in that time gets `reset` and downloads everything again; its pending changes are kept.
- **Database id.** Sync cursors carry `SyncRetention.databaseId` (migration `20261209090000_sync_database_id`); a cursor with another id gets `reset`. Transaction ids only mean something in the database that gave them, so a copy restored in place (`db:refresh-testing`, `db:promote`) gets a new id. Cursors without an id (from before) are accepted. The API reads the id on every page (no cache), so a database swapped under a running API is noticed on the next page.
- **Old app versions.** They don't send versions, so their last change wins, as before.


## Rollback

- **Code:** each deployment publishes `sha-<commit>`. In Dokploy change the image to `ghcr.io/iamcharlizard/finnit-api:sha-<previous commit>` and press *Deploy*. To go back to the automatic flow, return the image to `:latest` (production) or `:testing` (testing).
- **Database:** Prisma doesn't revert migrations. Each migration must have its rollback script (see `packages/database/scripts/rollback.sql`), or Dokploy's daily backup is restored.
