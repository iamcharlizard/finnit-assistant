# Publishing the iOS app (TestFlight and App Store) with EAS

How to build Finnit for iOS in Expo's cloud (EAS Build), upload it to TestFlight (EAS Submit) and get it ready for App Store review. Run commands in `apps/finnit-app` unless stated otherwise.

## First release checklist (December 2026)

Mark each item when it's done. Steps marked _(Claude)_ are code work in the repo; the rest are done by hand in Expo, App Store Connect or the servers.

**EAS and the app's configuration**

- [x] Renew the Apple Developer membership (team `DBLC2KXWY6`).
- [x] Create the app in App Store Connect (Apple ID `6842092786`, in `eas.json` → `submit.production.ios.ascAppId` and `submit.testflight.ios.ascAppId`).
- [x] `eas login` with your own Expo account and `eas init` (owner `karlhub`).
- [x] `eas env:push --environment production --path .env.production` (with `EXPO_PUBLIC_PRIVACY_URL`).
- [x] `eas env:push` again once `EXPO_PUBLIC_SUPPORT_URL` is in `.env.production`.
- [x] Privacy notice: address shown as "Jalisco, México".
- [x] Optional: Expo access token with "Enhanced push security" → `EXPO_ACCESS_TOKEN` in the API's environment in Dokploy (testing and production).

**Code and deploy**

- [x] _(Claude)_ Commit, push and open the PR for `feat/app-store-readiness`.
- [x] Merge to `testing`, test, then to `main`.
- [x] Deploy the API (the container applies the migrations: account deletion + Apple, push notifications, support requests).
- [x] Deploy the web, so `https://finnit.app/privacy` and `https://finnit.app/support` exist.

**Build**

- [ ] `eas build -p ios --profile production --auto-submit`; answer **Yes** to "Push Notifications" and accept "Sign in with Apple". It's the first build with `expo-updates` on the `production` channel: OTA updates only reach builds made after it (see "10. Over-the-air updates").
- [ ] Merge the release pipeline (`.github/workflows/ios-testers.yml`, `release-app.yml`, `apps/finnit-app/scripts/ci/`) to `main`: "iOS TestFlight testers" finds no `testflight` build for the fingerprint, so it makes the first one on the `testflight` channel and submits it to TestFlight (see "11. Release pipeline"). Testers move to it: from then on they get code only from `main`.
- [ ] Merge a JavaScript-only change to `main`: "iOS TestFlight testers" publishes it to the `testflight` channel. Check it arrives on the testflight build (up to two cold starts, or the "Reiniciar" banner), then run "Release app to the App Store" (or `pnpm update:promote`) and check the production build.
- [ ] Send yourself a push from the app (e.g. a card reminder) and check it arrives on the TestFlight build.
- [ ] Version bump after store releases ("11. Release pipeline" → "Versioning"): check that Actions can push to `testing` and merge `.github/workflows/bump-app-version.yml` to `main` (dispatched workflows only run once they are on the default branch).

**TestFlight**

- [x] TestFlight installed on your iPhone.
- [ ] Internal testers: each one added in Users and Access (role Marketing — internal testers must be Admin, App Manager, Developer or Marketing — access only to Finnit), added to the internal group, with a Finnit account created in `/admin` with the same email.
- [ ] TestFlight → Test Information: beta description, feedback email, marketing URL `https://finnit.app`, privacy policy URL `https://finnit.app/privacy`, sign-in information, contact information, review notes.
- [ ] Demo account for Apple's review in production `/admin` (email + password, no 2FA, sample data).
- [ ] "What to Test" on each build.
- [ ] External group (needs Beta App Review of the first build of each version).

**App Store Connect (store listing)**

- [x] App Privacy questionnaire: Contact Info (Name, Email), Financial Info (Other Financial Info), User Content (Photos or Videos, Other User Content), Identifiers (User ID); each for App Functionality, linked to the user, not used for tracking.
- [x] Privacy Policy URL `https://finnit.app/privacy`; User Privacy Choices URL `https://finnit.app/privacy#delete`.
- [x] Age rating questionnaire (2026 version).
- [x] App Information: primary category Finance, secondary Productivity (optional), subtitle.
- [ ] Support URL `https://finnit.app/support`.
- [ ] Screenshots and description for the store (before App Store review).
- [ ] Request **Unlisted App Distribution** (Apple's form, before submitting to App Store review): access is by invitation, so the app must not be offered publicly in search; it installs only from its direct link. Revisit when sign-up opens to everyone.

**Finnit Beta and Finnit Dev setup (local builds next to the App Store app)**

Finnit Beta (`com.karlhub.finnitapp.beta`, local Release builds) and Finnit Dev (`com.karlhub.finnitapp.dev`, local Debug builds) are separate apps for Apple, Google and Expo. Steps outside the repo:

- [ ] Dokploy, **every** API environment (testing and production): `APPLE_CLIENT_IDS=com.karlhub.finnitapp,com.karlhub.finnitapp.dev,com.karlhub.finnitapp.beta`, so Sign in with Apple works in all three apps (the identity token's audience is the bundle id). Redeploy the API. A local API reads it from `apps/api/.env`.
- [ ] Google Cloud → Credentials: one **iOS** OAuth client for bundle id `com.karlhub.finnitapp.dev` and another for `com.karlhub.finnitapp.beta` (an iOS client belongs to one bundle id). Put each client id and its reversed id (`com.googleusercontent.apps.…`) as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` / `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME` in that app's env file: `apps/finnit-app/.env.development` (Finnit Dev) and `apps/finnit-app/.env.preview` (Finnit Beta), each a full copy of `.env.example` with that app's values (`.env.local` and `.env.testing` are no longer read). The API's `GOOGLE_CLIENT_IDS` needs no change: the app asks Google for a token whose audience is the **web** client. Then prebuild and install again.
- [ ] Back up both files to EAS: `eas env:push --environment development --path .env.development` and `eas env:push --environment preview --path .env.preview`. EAS's **`preview` environment is Finnit Beta's** (the `beta` build profile uses it); no build profile is called `preview` anymore (Finnit's TestFlight builds use the `testflight` profile, with the `production` environment).
- [ ] Push for each local app: `APP_VARIANT=development eas credentials -p ios` and `APP_VARIANT=beta eas credentials -p ios` (pick the `development` / `beta` build profile when asked; both exist in `eas.json` for this) → Push Notifications → use the existing APNs key (one key serves every bundle id of the team) for that bundle id. Xcode's automatic signing on a local build already enables the Push capability on the App ID and signs with `aps-environment` (development), so the phone gets a token; but Expo's push service can only deliver to a bundle id that has an APNs key in EAS, so this step is still needed for pushes to arrive.
- [ ] Apple identifiers and App Groups: nothing to do by hand. `pnpm app:install --device` builds with `-allowProvisioningUpdates` and Xcode's automatic signing registers `com.karlhub.finnitapp.beta`, its widget `com.karlhub.finnitapp.beta.ExpoWidgetsTarget`, the App Group `group.com.karlhub.finnitapp.beta` and the Sign in with Apple / Push capabilities on the first device build (as it did for Finnit Dev). If signing fails on an App Group, create it in the Apple Developer portal → Identifiers → App Groups and build again.

**Later**

- [ ] Paid plans with In-App Purchase, and crash reporting: see "General pending items" in [screens.md](../product/screens.md).

## 1. Prerequisites

- **Apple Developer membership**: individual, team `DBLC2KXWY6` (the `appleTeamId` in `app.json`). It must be active.
  - An Apple ID can be the Account Holder of only one membership. If enrolling shows "Your Apple Account is already associated with the Account Holder of a membership", that Apple ID already has one: renew it instead of enrolling again.
  - After paying, activation can take up to 48 hours. Don't pay again meanwhile; if 48 hours pass, write to developer.apple.com/contact with the order number.
  - While the membership is expired, Xcode shows the team as "Personal Team". That team can't upload to TestFlight.
- **The app created in App Store Connect**, with bundle id `com.karlhub.finnitapp`. Note its **numeric Apple ID** (App Information → Apple ID).
- **Your own Expo account.** The project belongs to `karlhub`; `extra.eas.projectId` and `owner` are already in `app.json`.

## 2. One-time setup

```bash
npm i -g eas-cli
eas login            # the Expo account that owns the project; check with `eas whoami`
cd apps/finnit-app
eas init             # only if app.json has no projectId/owner yet
eas env:push --environment production --path .env.production
```

- **Variables:** EAS doesn't upload the `.env` files because they're in `.gitignore`; the variables live in EAS's `production` environment. They are:
  - `EXPO_PUBLIC_GRAPHQL_URL`: the production API.
  - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME`: Google Sign-In. `app.config.ts` adds Google's plugin only when the URL scheme is set.
  - `EXPO_PUBLIC_PRIVACY_URL`: `https://<web domain>/privacy`. Without it, "Ajustes → Cuenta" doesn't show the privacy notice.
  - `EXPO_PUBLIC_SUPPORT_URL`: `https://<web domain>/support`. Without it, "Ajustes → Cuenta" doesn't show "Ayuda y soporte".

  If `.env.production` changes, run `eas env:push` again. They're all public: never put secrets in `EXPO_PUBLIC_*`. Each app has its own file and EAS environment with the same variable names: `.env.development` → `development` (Finnit Dev), `.env.preview` → `preview` (Finnit Beta), `.env.production` → `production` (Finnit). Locally, `scripts/app.mjs` loads the build's file itself (`apps/finnit-app/README.md` → "Environments"); each file holds its app's API (Beta and Dev usually production), switched by editing `EXPO_PUBLIC_GRAPHQL_URL` there.

- `eas.json` has four profiles:
  - `production`: `distribution: store`, `production` environment, `APP_VARIANT=production`, `autoIncrement`, update channel `production`. The build that goes to App Store review.
  - `testflight`: extends `production` with update channel `testflight`. A store build too (same App Store Connect app), for TestFlight testers: they get every change from `main` before the store does. Built and submitted by the "iOS TestFlight testers" GitHub workflow.
  - `development`: dev client, internal distribution, `development` environment, `APP_VARIANT=development` (Finnit Dev).
  - `beta`: internal distribution, `preview` environment, `APP_VARIANT=beta` (Finnit Beta).

  `development` and `beta` exist so `eas credentials` can pick those bundle ids. Mind the names: the `preview` **environment** is Finnit Beta's; no build profile is called `preview` (it was renamed `testflight`).

  With `cli.appVersionSource: "remote"`, EAS keeps the build number and bumps it on every build.

- `app.json` declares `ios.infoPlist.ITSAppUsesNonExemptEncryption: false`. The app only uses standard encryption (HTTPS and SQLCipher for the user's own data). Without that key, every build sits in "Missing Compliance".
- **Pending:** set `"ascAppId": "<numeric Apple ID>"` in `submit.production.ios` and `submit.testflight.ios` of `eas.json`. Until then, `eas submit` asks for it.

## 3. Build and upload

```bash
cd apps/finnit-app
eas build -p ios --profile production --auto-submit   # or --profile testflight (channel testflight)
```

Normally the GitHub workflows in "11. Release pipeline" start these builds; by hand is for the first setup or when the workflows can't. To build without Expo's build servers, see "11. Release pipeline" → "Local build".

The first time is interactive:

- It asks for the Apple ID and password with 2FA. Answer **Yes** to letting EAS manage the credentials.
- EAS creates the **distribution certificate** and the **provisioning profiles** for the app and the widget (`ExpoWidgetsTarget`, `com.karlhub.finnitapp.ExpoWidgetsTarget`).
- It syncs the App ID's capabilities: App Groups (`group.com.karlhub.finnitapp`) and Sign in with Apple.
- **When it asks whether to set up Push Notifications, answer Yes.** EAS then creates the APNs key in your Apple account. Without it, push notifications don't arrive.
- For the upload, EAS creates an App Store Connect API key.

When it finishes, the build shows in App Store Connect → TestFlight as "Processing" for 5 to 30 minutes. It can also be uploaded separately with `eas submit -p ios --profile production --latest`.

## 4. Before building a version that uses new API features

1. **Deploy the API first**: branch `testing`, then `main`. The container runs migrations on start, so they must be backwards-compatible. An app calling a mutation production doesn't have yet fails for testers.
2. **New API variables** (in Dokploy, see `docs/operations/deployment.md`):
   - `APPLE_CLIENT_IDS` (optional): accepted audiences for Sign in with Apple. Default `com.karlhub.finnitapp`.
   - `EXPO_ACCESS_TOKEN` (optional): Expo access token, if enhanced push security is turned on in the Expo account.

## 5. New native modules

Adding a library with native code (for example `expo-apple-authentication` or `expo-notifications`), or changing `app.json`/`plugins/`, **requires a new store build**; reloading JavaScript isn't enough, and neither is an OTA update: the native fingerprint changes, so updates published afterwards only reach the new builds (see "10. Over-the-air updates").

- **EAS** generates the native projects on every build.
- **Local builds:** run `LANG=en_US.UTF-8 pnpm prebuild` first and install the app again (see `apps/finnit-app/README.md`).

## 6. TestFlight

**Internal testers** (no Apple review):

1. App Store Connect → Users and Access: invite each tester with the Developer or Marketing role. They need an Apple ID.
2. TestFlight → Internal Testing: create a group, add them and turn on automatic build distribution.
3. Testers install the **TestFlight** app and accept the invitation.

**External testers** (require Beta App Review; the first build of each version takes about a day). Fill in Test Information:

- Beta description and what to test.
- Email address for testers' feedback.
- **Privacy policy URL**: the web page `/privacy`.
- **Demo account for reviewers** ("Sign-in information"): access is invitation-only, so create a reviewer user in production's `/admin` panel, with sample data and no 2FA.

Then create the external group, add the build and invite by email or with a **public link**.

The TestFlight build is the **production** variant (`APP_VARIANT=production` in `eas.json`, bundle id `com.karlhub.finnitapp`). Local installs are two other apps, so all three live on the same iPhone:

| App | Variant | Built by | Env file / EAS environment | Bundle id | App Group | Scheme | Icon |
|---|---|---|---|---|---|---|---|
| Finnit | `production` | EAS (`production` / `testflight` profiles) | `.env.production` / `production` | `com.karlhub.finnitapp` | `group.com.karlhub.finnitapp` | `finnitapp` | brand |
| Finnit Beta | `beta` | `pnpm app:install` → Release | `.env.preview` / `preview` | `com.karlhub.finnitapp.beta` | `group.com.karlhub.finnitapp.beta` | `finnitapp-beta` | pink BETA band |
| Finnit Dev | `development` | `pnpm app:install` → Debug, `pnpm start` | `.env.development` / `development` | `com.karlhub.finnitapp.dev` | `group.com.karlhub.finnitapp.dev` | `finnitapp-dev` | amber DEV band |

Finnit Beta and Finnit Dev need their own Sign in with Apple audience, Google iOS client and push credentials ("Finnit Beta and Finnit Dev setup" above). Variants: `apps/finnit-app/README.md` → "Variants".

## 7. Ready for App Store review

**Requirements the app already meets:**

- **Deleting the account in the app** (guideline 5.1.1(v)): "Ajustes → Cuenta → Eliminar mi cuenta". Sessions end and everything is erased after 30 days, unless the user signs in again.
- **Sign in with Apple** (guideline 4.8): required because the app offers Google. A user who hides their email links their Apple ID from "Ajustes → Cuenta".
- **Privacy notice**, public on the web (`/privacy`) and linked from the app through `EXPO_PUBLIC_PRIVACY_URL`.
- **Support page**, public on the web (`/support`: FAQ and a contact form that admins follow in `/admin/support`), linked from the app through `EXPO_PUBLIC_SUPPORT_URL`; it is the App Store's Support URL.

**What to fill in App Store Connect:**

- **Privacy labels** that match what `PrivacyInfo.xcprivacy` declares and what the app does.
- **The 2026 age rating questionnaire.**

**Automatic check with [app-store-compliance](https://github.com/mjmirza/app-store-compliance).** It only reads the project, it doesn't change it:

```bash
git clone --depth 1 https://github.com/mjmirza/app-store-compliance /tmp/asc
bash /tmp/asc/agent-os/hooks/app-store-compliance-guard.sh apps/finnit-app
```

It answers `BLOCKED.`, `CLEAR.` or `NOT CHECKED.` and lists findings by severity. Handle every `[CRITICAL]` line. It can't check what only lives in App Store Connect: demo account, privacy labels and screenshots.

## 8. When a build fails

**Reading the logs.** Besides the build's page on expo.dev:

```bash
eas build:list --platform ios --limit 3
eas build:view <build-id> --json      # the logFiles field has the log URLs
```

The logs are brotli-compressed: JSON lines with `phase` and `msg`. To read them:

```bash
curl -s "<logFiles url>" -o build.log.br
node -e "process.stdout.write(require('zlib').brotliDecompressSync(require('fs').readFileSync('build.log.br')))" \
  | node -e "require('readline').createInterface({input:process.stdin}).on('line',l=>{const j=JSON.parse(l);if(/error|fail/i.test(j.msg))console.log(j.phase,j.msg)})"
```

**First failure: "Unknown error. See logs of the Bundle JavaScript build phase".**

- _Cause:_ Metro couldn't find `@finnit/bank-connect`. Its `package.json` pointed to `dist/index.js`, which is in `.gitignore` and never built on EAS. It worked on the Mac because `dist/` existed there.
- _Fix:_ add `"react-native": "./src/index.ts"` to its `package.json`, at the top level and as a condition in `exports["."]`. It's the same pattern as `@finnit/rules`.
- **Rule:** every workspace package the app uses must resolve to its source for React Native.
- _How to check without spending a build:_ move the package's `dist/` aside and run `npx expo export --platform ios --output-dir <temp folder>`.

`expo doctor`**.** EAS runs it on every build; its failures don't stop the build, but they're worth fixing:

- **Versions that don't match the SDK:** `npx expo install --check` lists them and `npx expo install --fix` aligns them.
- **Duplicate native modules:** they usually come from another workspace (for example `packages/ui-native`) asking for another version of the same Expo package. Match the versions and run `pnpm install`.
- Check with `npx expo-doctor apps/finnit-app` from the repo root.

## 9. Later builds

- **Native change** (a library with native code, `app.json`, `plugins/`, the SDK): merging it to `main` makes a new `testflight` build (`ios-testers.yml`); running "Release app to the App Store" afterwards makes the `production` one. Two builds per native change. By hand: `eas build -p ios --profile testflight --auto-submit` and `--profile production`. The build number goes up on its own.
- **JavaScript, styles or assets only:** no build; publish an OTA update (next section).
- **New visible version:** automatic after each store binary (`release-app.yml` starts `bump-app-version.yml`, see "11. Release pipeline" → "Versioning"); by hand, GitHub → Actions → **Bump app version**.
- **Variables:** if they changed, `eas env:push` before building.

## 10. Over-the-air updates (EAS Update)

The production variant ships with `expo-updates` (`app.config.ts` → `updates`, `runtimeVersion`). Finnit Beta (`APP_VARIANT=beta`, local Release installs) and Finnit Dev (`APP_VARIANT=development`, local Debug installs) have updates turned off: Beta runs its embedded bundle, Dev runs from Metro.

**How it behaves.** On launch the app checks for an update and downloads it in the background (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`, so launching never waits for the network). The update applies on the next cold start. If it finishes downloading while the app is open, a banner offers "Actualización lista · Reiniciar" (`components/shell/update-banner.tsx`); the app never reloads by itself.

**What an update can carry.** JavaScript, styles and bundled assets. Anything native needs a new build. The runtime version uses the **fingerprint** policy: a hash of the native side (native dependencies, `app.json`/`app.config.ts`, `plugins/`). An update only reaches builds with the same fingerprint, so after a native change, updates published from the new code only reach the new builds, and older builds keep the last update made for them. `expo-updates` itself is native: builds made before it was added never receive updates.

**Channels.** Each store build carries its channel, fixed at build time: the `testflight` profile → channel `testflight`, `production` → channel `production`. Each channel points to the EAS branch of the same name.

**Testers on the testflight build.** Both profiles upload to the same App Store Connect app, so TestFlight shows both builds. Keep internal testers on testflight builds (add builds to their group by hand instead of automatic distribution, or install the testflight build number) and choose the production build for App Store review. Build both from the same native code, so they share the fingerprint and an update promoted from testflight fits production (`release-app.yml` builds `main`: run it before a later native change lands there).

**Publishing.** Normally `ios-testers.yml` publishes every change merged to `main` to the `testflight` channel and `release-app.yml` promotes it ("11. Release pipeline"). By hand (in `apps/finnit-app`; the scripts set `APP_VARIANT=production` and `--environment production` so the bundle gets the same variables and fingerprint as the store builds; iOS only for now):

```bash
pnpm update:testflight --message "Fix the payments calendar"   # 1. publish to the testflight branch
# 2. testers fully close and reopen the app (up to two cold starts) or tap "Reiniciar", and check
pnpm update:promote                                            # 3. republish that same update to production
```

`update:promote` runs `eas update:republish --channel testflight --destination-channel production`: it asks which update of the testflight branch to promote and republishes that same bundle (no new export), so production gets exactly what testers checked. `pnpm update:production --message "…"` publishes straight to production (an urgent fix); prefer the testflight route. Without `--message`, EAS asks for one. Publishing by hand skips the wait for the API: only do it when the production API already has what the update needs.

**Rolling back:** `eas update:republish --branch production` and pick the previous good update (or publish a fix). Updates and their adoption show in the Expo dashboard → Updates.

**Debugging an update that doesn't arrive:** check that the update and the build share the platform and runtime version (Expo dashboard → the build and the update show the fingerprint), that the build has the expected channel (`eas build:list`), the channel→branch mapping (`eas channel:view production`), and close the app completely twice.

## 11. Release pipeline (GitHub Actions)

Four apps, one flow. Testers get code only from `main`, after the production API deployed it; pushes to `testing` start nothing for the app.

| App | Variant | Build profile | Built | OTA channel | EAS environment | API |
|---|---|---|---|---|---|---|
| Finnit (App Store) | `production` | `production` | EAS, released by hand (`release-app.yml`) | `production` | `production` | production |
| Finnit (TestFlight testers, "staging") | `production` | `testflight` | EAS, automatic from `main` (`ios-testers.yml`) | `testflight` | `production` | production |
| Finnit Beta | `beta` | `beta` | local Release (`pnpm app:install`) | — | `preview` | production by default |
| Finnit Dev | `development` | `development` | local Debug + Metro | — | `development` | `.env.development` |

GitHub Actions orchestrates everything; only the build itself runs on EAS (it spends build credits, not Expo's CI/CD minutes, whose free 60 minutes the old EAS Workflows used up), and OTA updates are exported on the GitHub runner. The workflows are `.github/workflows/ios-testers.yml` and `.github/workflows/release-app.yml`, with their helper scripts in `apps/finnit-app/scripts/ci/`. Both need the GitHub secret `EXPO_TOKEN` in the `production` environment: in expo.dev → karlhub → Access tokens → Robot users, create one (e.g. `github-actions`, role **Developer**) and its token; keep it apart from the API's push `EXPO_ACCESS_TOKEN`, so revoking one never breaks the other. The repository's GitHub integration in expo.dev is no longer needed for this (there is no `.eas/workflows/`); disconnecting it is optional.

**`ios-testers.yml`** ("iOS TestFlight testers") runs on every push to `main` that touches `apps/finnit-app/`, `packages/core/`, `packages/ui-native/`, `packages/rules/`, `packages/bank-connect/` or `pnpm-lock.yaml`:

1. Waits for the production API (`scripts/ci/wait-for-api.sh`, run through `eas env:exec production` for `EXPO_PUBLIC_GRAPHQL_URL`): finds the last commit up to the pushed one that touched the API (the paths `.github/workflows/deploy-api.yml` deploys on) and polls the production API's `GET /health` every 30 s until its `commit` is that one (or a later one that contains it). `/health` reports the image's `GIT_SHA`, which `deploy-api.yml` passes as a build argument. It fails after 30 minutes: check the Deploy API run, then re-run this one.
2. Computes the iOS fingerprint and looks for a `testflight` build with it (`scripts/ci/find-build.sh testflight`: `eas fingerprint:generate` + `eas build:list --fingerprint-hash`).
3. None (native code changed): `eas build -p ios --profile testflight --auto-submit --no-wait` (EAS builds it and submits it to TestFlight; the run links the build in its summary). Otherwise: `eas update --channel testflight --environment production`.

It also runs by hand: **Actions → iOS TestFlight testers → Run workflow**. Unchecked it behaves like a push; **"Force a native build"** makes a new `testflight` build and its submission even when an OTA update would do (e.g. to give testers a fresh binary).

**`release-app.yml`** ("Release app to the App Store") publishes what the testers approved. It only runs by hand: **Actions → Release app to the App Store → Run workflow** (pick the version bump). It checks out `main`, computes the fingerprint and looks for a `production` build with it (`scripts/ci/find-build.sh production`):

- None (native code changed since the last store build): `eas build -p ios --profile production --auto-submit --wait` (submitted to App Store Connect; send it to review there by hand, "7. Ready for App Store review"), then it starts `bump-app-version.yml` ("Versioning"). Run it while `main` still has the testers' native code, so the store build matches theirs.
- One exists: it republishes the latest `testflight` update for that runtime to channel `production` (`scripts/ci/promote-update.sh`: `eas update:republish --group <id> --destination-channel production`): the same bundle testers have, no new export. With no `testflight` update for that runtime, there is nothing to promote and it ends. `pnpm update:promote` does the same by hand and lets you pick the update.

To ship a new store binary even when the native code didn't change, check **"Force a native build"**: it builds and submits instead of promoting the update, then bumps the version like any new binary.

So a native change costs two builds (testflight, then production), and an OTA update goes to testers first and reaches the store unchanged.

**First run.** The first merge to `main` with this pipeline finds no `testflight` build (the profile is new), so it builds one and submits it: testers move to the `testflight` channel by installing that build. Updates published to the old `preview` channel no longer reach anyone new; the `preview` channel and branch can be deleted in the Expo dashboard once no tester uses an old preview build. Until the API redeploys with `GIT_SHA`, `/health` reports no `commit` and the wait keeps waiting.

**Names.** EAS's `preview` **environment** is Finnit Beta's (its local Release builds and the `beta` profile); no build profile or channel is called `preview` anymore.

### Local build

To build a store binary on the Mac instead of Expo's build servers (no CI minutes and no build credits; needs Xcode, CocoaPods, `eas login` and the credentials EAS manages, which it downloads):

```bash
cd apps/finnit-app
pnpm app:store                                   # asks TestFlight or App Store, and whether to upload it
pnpm app:store --profile testflight --submit     # the same without questions
```

`scripts/store-build.mjs` runs `eas build --local` with the variables of EAS's `production` environment (never local `.env` files), leaves the `.ipa` in `dist/` and, if asked, uploads it with `eas submit`. By hand:

```bash
eas build -p ios --profile testflight --local --output ./finnit-testflight.ipa   # or --profile production
eas submit -p ios --profile testflight --path ./finnit-testflight.ipa           # or upload it with Apple's Transporter app
```

The build number still comes from EAS (`appVersionSource: remote`) and the binary carries its profile's update channel like a cloud build. A local build isn't listed in EAS, so the workflows don't see it: the next run with that native code still starts a cloud build, and a local `production` binary doesn't bump the version (run **Bump app version** by hand).

### Versioning

iOS has two numbers: the **version** (`expo.version` in `apps/finnit-app/app.json`, what the App Store shows, e.g. `1.1.0`) and the **build number** (EAS keeps it remotely and bumps it on every build: `cli.appVersionSource: "remote"`). Once a version is released, App Store Connect rejects new builds with it, TestFlight builds included. So the version moves on right after each store binary:

- **Who bumps, when:** `release-app.yml`, only when it took the native path (new `production` build submitted to the App Store). Its last step starts `.github/workflows/bump-app-version.yml` with `gh workflow run` (inputs `bump`, `version_released`; the job's `GITHUB_TOKEN` has `actions: write`), which bumps `app.json` on **`testing`** and pushes `chore(mobile): bump app version to X.Y.Z` there. Promoting an OTA update bumps nothing (no new binary).
- **Why `testing`:** `main` is reset to testing's commit on every release, so a commit made only on `main` would be lost. The bump reaches `main` with the next release merge.
- **Which part:** minor by default (`1.0.0` → `1.1.0`). For another one, pick `patch` or `major` in the "Release app to the App Store" form. It's only used when a new binary is submitted.
- **Twice for one release:** when `app.json` is already past the released version, the GitHub workflow does nothing. When it is behind it, it bumps from the released version.
- **The released version** is `app.json`'s version at the commit `release-app.yml` built.
- **The version is not part of the runtime fingerprint.** `@expo/fingerprint`'s default (`balanced`) preset leaves `version`, `ios.buildNumber` and `android.versionCode` out, and a check with only `version` changed gives the same hash. So the next push to `main` after a bump still sends an **OTA update** to the testers' existing build (which keeps showing the old version in Ajustes), and `release-app.yml` promotes it to the store without a new binary. The new version appears on the next native change: its `testflight` build and the next `production` build carry it. A store binary with only a new version (no native change) needs "Force a native build" in `release-app.yml`, or build it by hand (`eas build -p ios --profile production --auto-submit`).
- **If the review rejects a binary** and a new one is needed, it is built with the already-bumped version: change the version of the App Store Connect version record to match before submitting it for review.
- **Where to see it:** the app's Ajustes footer shows the binary's version and build (`1.1.0 (12)`) and the bundle it runs: "Actualización 3f2a1c · 5 dic" (a downloaded update, plus its channel when it isn't `production`), "Actualización incluida en la app" (the build's own bundle), or the local build / development for Finnit Beta and Finnit Dev.

**Setup (once):**

No token to create: `release-app.yml` starts the bump with its own `GITHUB_TOKEN` (`actions: write`). The EAS secret `GITHUB_DISPATCH_TOKEN` the old EAS workflow used is no longer needed; delete it from EAS's `production` environment (`eas env:delete`) and revoke the fine-grained token.

1. Let the workflow push to `testing`: Settings → Actions → General → Workflow permissions can stay read-only (the workflow asks for `contents: write` itself), but if `testing` has a branch protection rule or ruleset that blocks direct pushes, add **GitHub Actions** (the `github-actions[bot]` app) to its bypass list.
2. Merge `.github/workflows/bump-app-version.yml` to `main`: GitHub only lists dispatched workflows that are on the default branch.

**If the bump fails:** the store submission already happened; only the "Bump the app version on testing" step (or the Bump app version run) fails. Bump by hand: GitHub → Actions → **Bump app version** → Run workflow, choose the part and type the released version (optional; with it, a bump that already happened isn't repeated). The same script runs locally: `node .github/scripts/bump-app-version.mjs minor 1.0.0` (`APP_JSON=<path>` for another file).

