# Publishing the iOS app (TestFlight and App Store) with EAS

How to build Finnit for iOS in Expo's cloud (EAS Build), upload it to TestFlight (EAS Submit) and get it ready for App Store review. Run commands in `apps/finnit-app` unless stated otherwise.

## First release checklist (December 2026)

Mark each item when it's done. Steps marked _(Claude)_ are code work in the repo; the rest are done by hand in Expo, App Store Connect or the servers.

**EAS and the app's configuration**

- [x] Renew the Apple Developer membership (team `DBLC2KXWY6`).
- [x] Create the app in App Store Connect (Apple ID `6842092786`, in `eas.json` → `submit.testflight.ios.ascAppId`).
- [x] `eas login` with your own Expo account and `eas init` (owner `karlhub`).
- [x] `eas env:push --environment production --path .env.production` (with `EXPO_PUBLIC_PRIVACY_URL`).
- [ ] `eas env:push` again once `EXPO_PUBLIC_SUPPORT_URL` is in `.env.production`.
- [x] Privacy notice: address shown as "Jalisco, México".
- [ ] Optional: Expo access token with "Enhanced push security" → `EXPO_ACCESS_TOKEN` in the API's environment in Dokploy (testing and production).

**Code and deploy**

- [ ] _(Claude)_ Commit, push and open the PR for `feat/app-store-readiness`.
- [ ] Merge to `testing`, test, then to `main`.
- [ ] Deploy the API (the container applies the migrations: account deletion + Apple, push notifications, support requests).
- [ ] Deploy the web, so `https://finnit.app/privacy` and `https://finnit.app/support` exist.

**Build**

- [ ] `eas build -p ios --profile testflight --auto-submit`; answer **Yes** to "Push Notifications" and accept "Sign in with Apple".
- [ ] Send yourself a push from the app (e.g. a card reminder) and check it arrives on the TestFlight build.

**TestFlight**

- [x] TestFlight installed on your iPhone.
- [ ] Internal testers: each one added in Users and Access (role Customer Support, access only to Finnit), added to the internal group, with a Finnit account created in `/admin` with the same email.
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

- **Variables:** EAS doesn't upload the `.env`\* files because they're in `.gitignore`; the variables live in EAS's `production` environment. They are:
  - `EXPO_PUBLIC_GRAPHQL_URL`: the production API.
  - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME`: Google Sign-In. `app.config.ts` adds Google's plugin only when the URL scheme is set.
  - `EXPO_PUBLIC_PRIVACY_URL`: `https://<web domain>/privacy`. Without it, "Ajustes → Cuenta" doesn't show the privacy notice.
  - `EXPO_PUBLIC_SUPPORT_URL`: `https://<web domain>/support`. Without it, "Ajustes → Cuenta" doesn't show "Ayuda y soporte".

  If `.env.production` changes, run `eas env:push` again. They're all public: never put secrets in `EXPO_PUBLIC_*`.

- `eas.json` has two profiles:
  - `testflight`: `distribution: store`, `production` environment, `autoIncrement`.
  - `development`: dev client, internal distribution.

  With `cli.appVersionSource: "remote"`, EAS keeps the build number and bumps it on every build.

- `app.json` declares `ios.infoPlist.ITSAppUsesNonExemptEncryption: false`. The app only uses standard encryption (HTTPS and SQLCipher for the user's own data). Without that key, every build sits in "Missing Compliance".
- **Pending:** set `"ascAppId": "<numeric Apple ID>"` in `submit.testflight.ios` of `eas.json`. Until then, `eas submit` asks for it.

## 3. Build and upload

```bash
cd apps/finnit-app
eas build -p ios --profile testflight --auto-submit
```

The first time is interactive:

- It asks for the Apple ID and password with 2FA. Answer **Yes** to letting EAS manage the credentials.
- EAS creates the **distribution certificate** and the **provisioning profiles** for the app and the widget (`ExpoWidgetsTarget`, `com.karlhub.finnitapp.ExpoWidgetsTarget`).
- It syncs the App ID's capabilities: App Groups (`group.com.karlhub.finnitapp`) and Sign in with Apple.
- **When it asks whether to set up Push Notifications, answer Yes.** EAS then creates the APNs key in your Apple account. Without it, push notifications don't arrive.
- For the upload, EAS creates an App Store Connect API key.

When it finishes, the build shows in App Store Connect → TestFlight as "Processing" for 5 to 30 minutes. It can also be uploaded separately with `eas submit -p ios --profile testflight --latest`.

## 4. Before building a version that uses new API features

1. **Deploy the API first**: branch `testing`, then `main`. The container runs migrations on start, so they must be backwards-compatible. An app calling a mutation production doesn't have yet fails for testers.
2. **New API variables** (in Dokploy, see `docs/operations/deployment.md`):
   - `APPLE_CLIENT_IDS` (optional): accepted audiences for Sign in with Apple. Default `com.karlhub.finnitapp`.
   - `EXPO_ACCESS_TOKEN` (optional): Expo access token, if enhanced push security is turned on in the Expo account.

## 5. New native modules

Adding a library with native code (for example `expo-apple-authentication` or `expo-notifications`), or changing `app.json`/`plugins/`, **requires a new store build**; reloading JavaScript isn't enough.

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

The TestFlight build uses the same bundle id as Debug and Release: on an iPhone, installing one replaces the other.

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

- **Every change:** `eas build -p ios --profile testflight --auto-submit`. The build number goes up on its own.
- **New visible version** (for example `1.0.1`): bump `version` in `app.json`.
- **Variables:** if they changed, `eas env:push` before building.
