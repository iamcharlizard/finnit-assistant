# Finnit — mobile app

Expo Router app (Expo SDK 58, React Native 0.88) for iOS and Android. It has no web version: Finnit's web is `apps/web`.

Run every command inside `apps/finnit-app`. The questions they ask can be skipped with flags; `--help` lists them all.

| Command | What it does |
|---|---|
| `pnpm app:install` | Builds the app and installs it on a simulator or a device. Asks the operating system, **Debug** or **Release**, where, and the environment. |
| `pnpm start` | Starts the development server for a **Debug** build already installed. |
| `pnpm prebuild` | Generates the native `ios/` and `android/` projects again (`expo prebuild --clean`), for Finnit Dev unless `APP_VARIANT=production`. |

## Variants

The app comes in two variants, chosen by `APP_VARIANT` in `app.config.ts` (everything that differs is decided there):

| | `production` (default) | `development` |
|---|---|---|
| Name on the phone | Finnit | Finnit Dev |
| Bundle id / Android package | `com.karlhub.finnitapp` | `com.karlhub.finnitapp.dev` |
| Widget extension | `com.karlhub.finnitapp.ExpoWidgetsTarget` | `com.karlhub.finnitapp.dev.ExpoWidgetsTarget` |
| App Group | `group.com.karlhub.finnitapp` | `group.com.karlhub.finnitapp.dev` |
| URL scheme | `finnitapp` | `finnitapp-dev` |
| Icon | the brand icon | the same with a "DEV" band |

- **TestFlight / App Store** (`eas build --profile production` or `--profile preview`) is `production`; the EAS `development` profile is `development`. Both are set in `eas.json`; `expo config` without the variable is production.
- **`pnpm app:install` (Debug and Release) and `pnpm start` are Finnit Dev**, so the builds from this Mac sit next to the TestFlight app on the iPhone, each with its own data, widget and deep links. For the rare local install of the real app: `--variant production` (and `pnpm start --variant production` to serve it).
- `ios/` and `android/` are generated for one variant. `pnpm app:install` reads the bundle id of the generated project and, if it belongs to the other variant (or is missing), runs `expo prebuild --clean` for the right one first (it asks when there's a terminal). Switching variants means a new prebuild and a new install.
- The app reads its variant through `lib/app-variant.ts` (`extra.appVariant`: scheme and App Group); never hardcode them. expo-widgets reads the App Group natively from Info.plist.
- The dev icons are committed in `assets/images/brand/dev/`, drawn from the brand icons by `node scripts/dev-icon.mjs` (no dependencies). Run it again if the brand icons change.
- Finnit Dev is another app for Apple and Google: Sign in with Apple, Google Sign-In and push need it registered separately (the "Finnit Dev" checklist in [`docs/operations/ios-release.md`](../../docs/operations/ios-release.md)). Xcode's automatic signing registers the dev bundle ids and App Group on the first device build.

## Environments

Each environment has its own file with its own `EXPO_PUBLIC_GRAPHQL_URL` (the API the app talks to):

- `local`: `.env.local`
- `testing`: `.env.testing`
- `production`: `.env.production`

To create one, copy `.env.example`.

- **Debug and `pnpm start` always use `.env.local`** (the script says so and doesn't ask for the environment). In development Expo bundles a module that reads the `.env` files directly, so `.env.local` would win over any other environment. To point Debug at another API, change `EXPO_PUBLIC_GRAPHQL_URL` in `.env.local` and start with `pnpm start --clear`.
- **Release asks for the environment.** The URL is baked into the app at build time: to change it, install the Release again.

## Resetting local data

At the end of its questions, `pnpm app:install` asks whether to reset the device's local data (`--reset-data` / `--keep-data`). If you say yes, the first time you open that install the app deletes its offline copies and queued files and signs out: you start from the login and everything downloads again. It happens only once per install. Changes that weren't uploaded are lost.

Use it when you switch environments or when the phone's data doesn't match the server. In Debug, open the app with the server `pnpm app:install` started: if you stop it first and run `pnpm start`, that server doesn't carry the mark and nothing is reset.

## When prebuild is needed

`ios/` and `android/` are not in git: they're generated from `app.json`, the plugins and the native libraries. Run prebuild before installing when:

- it's the first time on this machine (or `ios/` / `android/` were deleted);
- a library with native code was added, removed or updated (any change to the app's dependencies, when in doubt);
- `app.json` or something in `plugins/` changed.

```bash
LANG=en_US.UTF-8 pnpm prebuild   # pod install needs a UTF-8 LANG
```

A JavaScript- or TypeScript-only change doesn't need prebuild: with Debug, Metro reloading is enough.

## Debug: developing with the server

The Debug build doesn't carry the JavaScript inside. It asks the development server (`pnpm start`) for it, so it has live reload and developer tools.

1. If prebuild is due (see above), run it.
2. Install the Debug build (once; again only after a prebuild or if you installed a Release over it):

   ```bash
   pnpm app:install --os ios --debug --device      # or --simulator
   ```

3. Start the server:

   ```bash
   pnpm start --os ios --device                   # uses the API in .env.local
   ```

   Before starting it asks whether the Debug build is installed. If not, it tells you what to install.

4. Open the app:
   - **Simulator:** `pnpm start` opens it.
   - **iPhone:** on the same Wi-Fi as the Mac, open Finnit and pick the server on its development screen, or scan the QR **from that screen**. The iPhone's camera would open the link in Safari, not in the app.

After changing `metro.config.js` or the CSS imported from the packages, start with `pnpm start --clear`.

To test onboarding from scratch, install with `--onboarding` (`pnpm app:install --debug --onboarding`) or start with `pnpm start --onboarding`: on every launch the app forgets it was seen.

## Release: testing the app as the user will use it

The Release build carries the JavaScript inside: it works on its own, without `pnpm start`, and never opens the development server.

1. Run prebuild if it's the first time, if a library changed or if `app.json` changed (see above):

   ```bash
   LANG=en_US.UTF-8 pnpm prebuild
   ```

2. Install the Release build with the environment it should talk to:

   ```bash
   pnpm app:install --os ios --release --device --env production   # or --env testing
   ```

3. Open Finnit from its icon.

Debug and Release use the same identifier (Finnit Dev's), so one replaces the other on the device; the TestFlight app is left alone. To develop again after installing a Release, install the Debug again (Debug step 2).

## Publishing to TestFlight (EAS)

Full guide (prerequisites, testers, Apple review, what to do when a build fails): [`docs/operations/ios-release.md`](../../docs/operations/ios-release.md).

The TestFlight build is compiled in Expo's cloud (EAS Build) with the `production` profile in `eas.json` (the build for App Store review; `preview` is the same build on the `preview` update channel, for testers, see "Updates (OTA)"). It talks to the **production** API and takes its variables from EAS's `production` environment, not from the `.env` files (they aren't uploaded because they're in `.gitignore`). EAS keeps the build number and bumps it on its own.

Once:

```bash
npm i -g eas-cli
eas login                                    # your Expo account
cd apps/finnit-app
eas init                                     # links the project (writes projectId and owner in app.json)
eas env:push --environment production --path .env.production
```

Every build:

```bash
cd apps/finnit-app
eas build -p ios --profile production --auto-submit   # or --profile preview
```

The first time it asks for your Apple ID and creates the distribution certificate and the app's and widget's profiles, and for the upload an App Store Connect API key. Once done, the build takes 5 to 30 minutes to process in App Store Connect → TestFlight; internal testers get it automatically, external ones after Apple's review (first build of each version). To change the visible version, bump `version` in `app.json`. If you change a variable in `.env.production`, run `eas env:push` again.

The TestFlight build is the production variant (`com.karlhub.finnitapp`): it doesn't replace Finnit Dev, the local builds (see "Variants").

## Updates (OTA)

The store builds (production variant) receive over-the-air updates with EAS Update (`expo-updates`): JavaScript, styles and assets, without a new build. Finnit Dev (the local installs) has them turned off.

- **Behaviour:** on launch the app checks and downloads in the background; the update applies on the next cold start. If it finishes while the app is open, a banner offers "Reiniciar" (`components/shell/update-banner.tsx`). The app never reloads by itself.
- **Channels:** the `preview` profile builds on channel `preview` (testers in TestFlight), `production` on channel `production` (App Store).
- **Publishing:**

  ```bash
  pnpm update:preview --message "What changed"   # to the preview channel; testers check it
  pnpm update:promote                            # the same update, republished to production
  pnpm update:production --message "…"           # straight to production (urgent fixes only)
  ```

  They use `APP_VARIANT=production` and EAS's `production` environment, like the builds, and publish iOS only.
- **Native changes need a build.** The runtime version is the native **fingerprint**: when native code changes (a native library, `app.json`, `plugins/`, the SDK), the fingerprint changes and updates only reach builds made from that code. `expo-updates` itself needed a new build: builds without it never get updates.

Full workflow, rollback and debugging: [`docs/operations/ios-release.md`](../../docs/operations/ios-release.md) → "Over-the-air updates".

## More

How the app is built (screens, data, theme, offline mode, widget): the "Mobile App" section of `CLAUDE.md` at the repo root. What's done and what's missing per screen: `docs/product/features.md` → "Mobile app".
