# Finnit — mobile app

Expo Router app (Expo SDK 58, React Native 0.88) for iOS and Android. It has no web version: Finnit's web is `apps/web`.

Run every command inside `apps/finnit-app`. The questions they ask can be skipped with flags; `--help` lists them all.

| Command | What it does |
|---|---|
| `pnpm app:install` | Builds the app and installs it on a simulator or a device. Asks the operating system, **Debug** (Finnit Dev) or **Release** (Finnit Beta), where, and (Release) the API. |
| `pnpm start` | Starts the development server for the **Debug** build (Finnit Dev) already installed. |
| `pnpm prebuild` | Generates the native `ios/` and `android/` projects again (`expo prebuild --clean`), for Finnit Dev unless `--variant beta\|production` (or `APP_VARIANT`) says otherwise; `--os ios` for one platform. |

## Variants

The app comes in three variants, chosen by `APP_VARIANT` in `app.config.ts` (everything that differs is decided there). They are three different apps, so all three live on the same iPhone, each with its own data, widget and deep links:

| | `production` (default) | `beta` | `development` |
|---|---|---|---|
| Name on the phone | Finnit | Finnit Beta | Finnit Dev |
| Used for | TestFlight / App Store (EAS) | local **Release** builds | local **Debug** builds (Metro) |
| Bundle id / Android package | `com.karlhub.finnitapp` | `com.karlhub.finnitapp.beta` | `com.karlhub.finnitapp.dev` |
| Widget extension | `com.karlhub.finnitapp.ExpoWidgetsTarget` | `com.karlhub.finnitapp.beta.ExpoWidgetsTarget` | `com.karlhub.finnitapp.dev.ExpoWidgetsTarget` |
| App Group | `group.com.karlhub.finnitapp` | `group.com.karlhub.finnitapp.beta` | `group.com.karlhub.finnitapp.dev` |
| URL scheme | `finnitapp` | `finnitapp-beta` | `finnitapp-dev` |
| Icon | the brand icon | a pink "BETA" band | an amber "DEV" band |
| OTA updates | on | off | off |

- **TestFlight / App Store** (`eas build --profile production` or `--profile testflight`) is `production`, set in `eas.json`; `expo config` without the variable is production. `eas.json` also has a `development` and a `beta` profile (internal distribution, no submit, EAS environments `development` and `preview`): they exist so `eas credentials` can pick those bundle ids.
- **`pnpm app:install` → Debug and `pnpm start` are Finnit Dev; `pnpm app:install` → Release is Finnit Beta.** `--variant development|beta|production` overrides it (e.g. `--variant production` for the rare local build of the real app; `pnpm start --variant …` serves a Debug build of another variant).
- `ios/` and `android/` are generated for one variant. `pnpm app:install` reads the bundle id of the generated project and, if it belongs to another variant (or is missing), runs `expo prebuild --clean` for the right one first (it asks when there's a terminal). Since Debug and Release are now different apps, **switching between installing a Debug and a Release means a new prebuild** (the script does it); the app already on the phone stays.
- The app reads its variant through `lib/app-variant.ts` (`extra.appVariant`: scheme and App Group); never hardcode them. expo-widgets reads the App Group natively from Info.plist.
- The DEV and BETA icons are committed in `assets/images/brand/dev/` and `assets/images/brand/beta/`, drawn from the brand icons by `node scripts/dev-icon.mjs` (no dependencies). Run it again if the brand icons change.
- Finnit Beta and Finnit Dev are separate apps for Apple and Google: Sign in with Apple, Google Sign-In and push need each registered (the "Finnit Beta and Finnit Dev" checklist in [`docs/operations/ios-release.md`](../../docs/operations/ios-release.md)). Xcode's automatic signing registers their bundle ids, App Groups and capabilities on the first device build. Each app's Google iOS client goes in its own env file (below).

## Environments

Each app has its own env file, with the same variables in each (copy `.env.example`; the files are git-ignored):

| File | App | EAS environment |
|---|---|---|
| `.env.development` | Finnit Dev (Debug, `pnpm start`) | `development` |
| `.env.preview` | Finnit Beta (Release installs) | `preview` |
| `.env.production` | Finnit (TestFlight / App Store; `--variant production` locally) | `production` |

Each file has its own `EXPO_PUBLIC_GRAPHQL_URL` (the API that app talks to; Beta and Dev usually production), its app's Google iOS client (`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` / `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME`, an iOS client belongs to one bundle id) and the values common to all (web client, privacy and support URLs). Back each one up with `eas env:push --environment <name> --path .env.<name>`.

- `scripts/app.mjs` loads the build's file and turns off Expo's own `.env` loading (`EXPO_NO_DOTENV=1`), so a Finnit Beta build never picks up `.env.production` (which Expo would read for any Release) or another file. `pnpm prebuild` uses the variant's file too (Google's URL scheme goes into the native project).
- **Every build talks to its own file's `EXPO_PUBLIC_GRAPHQL_URL`**; there is no question or flag for the API. To use another one (e.g. testing), edit the URL in that app's file.
- **Debug and `pnpm start` always use `.env.development`** (the script says which API it points to). In development Metro's bundle reads `.env`, `.env.development`, `.env.local` and `.env.development.local` from disk over everything else, so the script refuses to run while `.env`, `.env.local` or `.env.development.local` exist. To point Debug at another API, change `EXPO_PUBLIC_GRAPHQL_URL` in `.env.development` and start with `pnpm start --clear`.
- **Release (Finnit Beta) uses `.env.preview`**, and fails if it has no `EXPO_PUBLIC_GRAPHQL_URL`. The URL is baked into the app at build time: after editing it, install the Release again.
- `.env.local` and `.env.testing` belong to the old scheme: nothing reads them (the script warns while they exist).

## Resetting local data

At the end of its questions, `pnpm app:install` asks whether to reset the device's local data (`--reset-data` / `--keep-data`). If you say yes, the first time you open that install the app deletes its offline copies and queued files and signs out: you start from the login and everything downloads again. It happens only once per install. Changes that weren't uploaded are lost.

Use it when you switch environments or when the phone's data doesn't match the server. In Debug, open the app with the server `pnpm app:install` started: if you stop it first and run `pnpm start`, that server doesn't carry the mark and nothing is reset.

## When prebuild is needed

`ios/` and `android/` are not in git: they're generated from `app.json`, the plugins and the native libraries. Run prebuild before installing when:

- it's the first time on this machine (or `ios/` / `android/` were deleted);
- a library with native code was added, removed or updated (any change to the app's dependencies, when in doubt);
- `app.json` or something in `plugins/` changed.

```bash
pnpm prebuild                         # Finnit Dev (sets a UTF-8 LANG for pod install itself)
pnpm prebuild --variant beta --os ios # Finnit Beta, iOS only
```

`pnpm app:install` runs it by itself when `ios/` belongs to another variant.

A JavaScript- or TypeScript-only change doesn't need prebuild: with Debug, Metro reloading is enough.

## Debug: developing with the server

The Debug build doesn't carry the JavaScript inside. It asks the development server (`pnpm start`) for it, so it has live reload and developer tools.

1. If prebuild is due (see above), run it.
2. Install the Debug build, **Finnit Dev** (once; again only after a native change. Installing a Release, Finnit Beta, doesn't touch it: `pnpm start` keeps working with the Finnit Dev already on the phone):

   ```bash
   pnpm app:install --os ios --debug --device      # or --simulator
   ```

3. Start the server:

   ```bash
   pnpm start --os ios --device                   # uses the API in .env.development
   ```

   Before starting it asks whether the Debug build is installed. If not, it tells you what to install.

4. Open the app:
   - **Simulator:** `pnpm start` opens it.
   - **iPhone:** on the same Wi-Fi as the Mac, open Finnit Dev and pick the server on its development screen, or scan the QR **from that screen**. The iPhone's camera would open the link in Safari, not in the app.

After changing `metro.config.js` or the CSS imported from the packages, start with `pnpm start --clear`.

To test onboarding from scratch, install with `--onboarding` (`pnpm app:install --debug --onboarding`) or start with `pnpm start --onboarding`: on every launch the app forgets it was seen.

## Release: testing the app as the user will use it

The Release build carries the JavaScript inside: it works on its own, without `pnpm start`, and never opens the development server.

1. Run prebuild if it's the first time, if a library changed or if `app.json` changed (see above):

   ```bash
   pnpm prebuild --variant beta --os ios
   ```

2. Install the Release build (it talks to the API in `.env.preview`):

   ```bash
   pnpm app:install --os ios --release --device
   ```

   It installs **Finnit Beta** (the pink BETA icon). If `ios/` was generated for Finnit Dev (your last install was a Debug), the script runs prebuild for Finnit Beta first.

3. Open Finnit Beta from its icon.

Finnit Beta, Finnit Dev and the TestFlight app are three different apps: installing one never replaces the others, and each has its own data, sign-in and widget. After installing a Release you can go on developing with `pnpm start`: Finnit Dev is still on the phone. Only a new Debug install (after a native change) makes the script regenerate `ios/` for Finnit Dev first.

## Publishing to TestFlight (EAS)

Full guide (prerequisites, testers, Apple review, what to do when a build fails): [`docs/operations/ios-release.md`](../../docs/operations/ios-release.md).
Android (Google Play testing tracks, FCM, signing): [`docs/operations/android-release.md`](../../docs/operations/android-release.md).

The TestFlight build is compiled in Expo's cloud (EAS Build) with the `production` profile in `eas.json` (the build for App Store review; `testflight` is the same build on the `testflight` update channel, for testers, see "Updates (OTA)"). It talks to the **production** API and takes its variables from EAS's `production` environment, not from the `.env` files (they aren't uploaded because they're in `.gitignore`). EAS keeps the build number and bumps it on its own.

Once:

```bash
npm i -g eas-cli
eas login                                    # your Expo account
cd apps/finnit-app
eas init                                     # links the project (writes projectId and owner in app.json)
eas env:push --environment production --path .env.production
```

Builds and updates normally come from GitHub Actions (only the build itself runs on EAS): every push to `main` that touches the app reaches the TestFlight testers (`.github/workflows/ios-testers.yml`: a new `testflight` build when native code changed, otherwise an OTA update on channel `testflight`, after the production API runs the same commit), and `.github/workflows/release-app.yml` (GitHub → Actions → "Release app to the App Store", by hand) publishes what they tested to the App Store (a `production` build, or the same update republished to `production`). Their helper scripts are in `scripts/ci/`. Details: `docs/operations/ios-release.md` → "Release pipeline".

A build by hand:

```bash
cd apps/finnit-app
eas build -p ios --profile production --auto-submit   # or --profile testflight
```

Or on this Mac, without Expo's build servers (no CI minutes, no build credits): `pnpm app:store` (asks TestFlight or App Store and whether to upload it; `.ipa` in `dist/`), which runs `eas build -p ios --profile testflight --local --output ./finnit-testflight.ipa`, then `eas submit -p ios --profile testflight --path ./finnit-testflight.ipa` (or Apple's Transporter app).

The first time it asks for your Apple ID and creates the distribution certificate and the app's and widget's profiles, and for the upload an App Store Connect API key. Once done, the build takes 5 to 30 minutes to process in App Store Connect → TestFlight; internal testers get it automatically, external ones after Apple's review (first build of each version). To change the visible version, bump `version` in `app.json`. If you change a variable in `.env.production`, run `eas env:push` again.

The TestFlight build is the production variant (`com.karlhub.finnitapp`): it doesn't replace Finnit Beta or Finnit Dev, the local builds (see "Variants").

## Updates (OTA)

The store builds (production variant) receive over-the-air updates with EAS Update (`expo-updates`): JavaScript, styles and assets, without a new build. Finnit Beta and Finnit Dev (the local installs) have them turned off.

- **Behaviour:** on launch the app checks and downloads in the background; the update applies on the next cold start. If it finishes while the app is open, a banner offers "Reiniciar" (`components/shell/update-banner.tsx`). The app never reloads by itself.
- **Channels:** the `testflight` profile builds on channel `testflight` (testers in TestFlight), `production` on channel `production` (App Store). `ios-testers.yml` publishes to `testflight` on every push to `main`; `release-app.yml` promotes to `production`.
- **Publishing by hand** (the workflows do it; these skip the wait for the production API):

  ```bash
  pnpm update:testflight --message "What changed"   # to the testflight channel; testers check it
  pnpm update:promote                               # the same update, republished to production
  pnpm update:production --message "…"              # straight to production (urgent fixes only)
  ```

  They use `APP_VARIANT=production` and EAS's `production` environment, like the builds, and publish iOS only.
- **Native changes need a build.** The runtime version is the native **fingerprint**: when native code changes (a native library, `app.json`, `plugins/`, the SDK), the fingerprint changes and updates only reach builds made from that code. `expo-updates` itself needed a new build: builds without it never get updates.

Full workflow, rollback and debugging: [`docs/operations/ios-release.md`](../../docs/operations/ios-release.md) → "Over-the-air updates".

## More

How the app is built (screens, data, theme, offline mode, widget): the "Mobile App" section of `CLAUDE.md` at the repo root. What's done and what's missing per screen: `docs/product/features.md` → "Mobile app".
